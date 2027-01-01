import express from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { v2 as cloudinary } from "cloudinary";
import { Repo } from "../models/Repo.js";
import { InterviewSession } from "../models/InterviewSession.js";
import { InterviewReport } from "../models/InterviewReport.js";
import { requireAuth } from "../middleware/auth.js";
import { env, isCloudinaryConfigured } from "../config/env.js";
import { AppError, asyncHandler } from "../utils/errors.js";
import { signWsTicket } from "../utils/jwt.js";
import {
  generateOpeningQuestion,
  getTargetQuestionCount,
  trackAskedReference,
} from "../services/interviewer.js";
import { generateInterviewReport } from "../services/reporter.js";
import { assertQuotaAvailable, recordQuotaUsage } from "../services/quota.js";

const router = express.Router();
const inFlightReportPromises = new Map();

const startInterviewSchema = z.object({
  repoId: z.string().trim().min(1, "Repository ID is required"),
  mode: z.enum(["voice", "text"]).default("text"),
  difficulty: z.enum(["junior", "mid", "senior"]).default("mid"),
  focusAreas: z
    .array(z.string().trim().min(1))
    .min(1, "Select at least one focus area")
    .max(6)
    .default(["Architecture", "Commit Justification"]),
});

const audioUploadSchema = z.object({
  audioBase64: z.string().trim().min(20).max(8 * 1024 * 1024),
});

router.use(requireAuth);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const filter = { userId: req.user.id };
    if (req.query.repoId) {
      const repoId = String(req.query.repoId).trim();
      if (!mongoose.isValidObjectId(repoId)) {
        throw new AppError(400, "Invalid repository filter");
      }
      filter.repoId = repoId;
    }

    const sessions = await InterviewSession.find(filter)
      .sort({ startedAt: -1 })
      .limit(100)
      .populate("repoId", "fullName repoUrl defaultBranch visibility techStack")
      .lean();

    const sessionIds = sessions.map((s) => s._id);
    const reports = await InterviewReport.find({
      userId: req.user.id,
      interviewId: { $in: sessionIds },
    })
      .select("_id interviewId overallScore readinessBadge createdAt")
      .lean();

    const reportByInterview = new Map(
      reports.map((r) => [String(r.interviewId), r])
    );

    const interviews = sessions.map((session) => {
      const report = reportByInterview.get(String(session._id));
      const candidateTurns = (session.transcript || []).filter(
        (t) => t.role === "user" || t.role === "candidate"
      );

      return {
        _id: session._id,
        repoId: session.repoId?._id || session.repoId,
        repo: session.repoId && typeof session.repoId === "object"
          ? {
              _id: session.repoId._id,
              fullName: session.repoId.fullName,
              repoUrl: session.repoId.repoUrl,
              defaultBranch: session.repoId.defaultBranch,
              visibility: session.repoId.visibility,
              techStack: session.repoId.techStack || [],
            }
          : null,
        mode: session.mode,
        difficulty: session.difficulty,
        focusAreas: session.focusAreas || [],
        status: session.status,
        currentQuestionIndex: session.currentQuestionIndex,
        targetQuestionCount: session.targetQuestionCount,
        candidateTurnCount: candidateTurns.length,
        startedAt: session.startedAt,
        completedAt: session.completedAt,
        overallScore: report ? report.overallScore : null,
        readinessBadge: report ? report.readinessBadge : null,
        reportId: report ? report._id : null,
      };
    });

    res.json({ interviews });
  })
);

router.post(
  "/start",
  asyncHandler(async (req, res) => {
    const { repoId, mode, difficulty, focusAreas } = startInterviewSchema.parse(req.body);

    const repo = await Repo.findOne({ _id: repoId, userId: req.user.id });
    if (!repo) {
      throw new AppError(404, "Repository not found");
    }

    const { apiKey, isCustomKey } = await assertQuotaAvailable(req.user.id, "interview");

    const opening = await generateOpeningQuestion({
      repo,
      difficulty,
      focusAreas,
      mode,
      apiKey,
      isCustomKey,
    });

    await recordQuotaUsage(req.user.id, "interview", isCustomKey);

    const targetQuestionCount = Math.min(12, getTargetQuestionCount(difficulty));
    const session = new InterviewSession({
      userId: req.user.id,
      repoId: repo._id,
      mode,
      difficulty,
      focusAreas,
      status: "in_progress",
      currentQuestionIndex: 1,
      targetQuestionCount,
      askedCommitShas: [],
      askedFiles: [],
      latestEvaluation: null,
      audioUploadsEnabled: isCloudinaryConfigured(),
      transcript: [
        {
          role: "interviewer",
          text: opening.questionText,
          codeRef: opening.codeRef,
          codeExcerpt: opening.codeExcerpt,
          topic: opening.topic,
          timestamp: new Date(),
        },
      ],
    });

    trackAskedReference(repo, session, opening.codeRef);
    await session.save();

    const populated = await InterviewSession.findById(session._id)
      .populate("repoId", "fullName repoUrl defaultBranch visibility techStack repoDigest recentCommits")
      .lean();

    res.status(201).json({ interview: populated });
  })
);

router.post(
  "/:id/ws-ticket",
  asyncHandler(async (req, res) => {
    const session = await InterviewSession.findOne({
      _id: req.params.id,
      userId: req.user.id,
    }).select("_id userId status");

    if (!session) {
      throw new AppError(404, "Interview session not found");
    }

    const ticket = signWsTicket({
      userId: req.user.id,
      interviewId: session._id,
    });

    res.json({ ticket, expiresInSeconds: 60 });
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const session = await InterviewSession.findOne({
      _id: req.params.id,
      userId: req.user.id,
    })
      .populate("repoId", "fullName repoUrl defaultBranch visibility techStack repoDigest recentCommits")
      .lean();

    if (!session) {
      throw new AppError(404, "Interview session not found");
    }

    res.json({ interview: session });
  })
);

router.post(
  "/:id/complete",
  asyncHandler(async (req, res) => {
    const interviewId = req.params.id;
    const session = await InterviewSession.findOne({
      _id: interviewId,
      userId: req.user.id,
    });

    if (!session) {
      throw new AppError(404, "Interview session not found");
    }

    const existingReport = await InterviewReport.findOne({
      interviewId: session._id,
      userId: req.user.id,
    }).lean();

    if (existingReport) {
      if (session.status !== "completed") {
        session.status = "completed";
        session.completedAt = session.completedAt || new Date();
        await session.save();
      }
      const populatedSession = await InterviewSession.findById(session._id)
        .populate("repoId", "fullName repoUrl defaultBranch visibility techStack")
        .lean();
      return res.json({ report: existingReport, interview: populatedSession, cached: true });
    }

    const lockKey = String(session._id);
    if (inFlightReportPromises.has(lockKey)) {
      const result = await inFlightReportPromises.get(lockKey);
      return res.json(result);
    }

    const taskPromise = (async () => {
      const repo = await Repo.findOne({
        _id: session.repoId,
        userId: req.user.id,
      }).lean();

      const { apiKey, isCustomKey } = await assertQuotaAvailable(
        req.user.id,
        "aiTurn"
      );

      const reportData = await generateInterviewReport({
        repo: repo || { fullName: "Repository", techStack: [], recentCommits: [] },
        session: session.toObject(),
        apiKey,
        isCustomKey,
      });

      await recordQuotaUsage(req.user.id, "aiTurn", isCustomKey);

      let savedReport;
      try {
        savedReport = await InterviewReport.create({
          interviewId: session._id,
          userId: req.user.id,
          repoId: session.repoId,
          ...reportData,
        });
      } catch (err) {
        if (err?.code === 11000) {
          savedReport = await InterviewReport.findOne({
            interviewId: session._id,
            userId: req.user.id,
          }).lean();
        } else {
          throw err;
        }
      }

      if (session.status !== "completed") {
        session.status = "completed";
      }
      if (!session.completedAt) {
        session.completedAt = new Date();
      }
      await session.save();

      const populatedSession = await InterviewSession.findById(session._id)
        .populate("repoId", "fullName repoUrl defaultBranch visibility techStack")
        .lean();

      return {
        report: typeof savedReport?.toObject === "function" ? savedReport.toObject() : savedReport,
        interview: populatedSession,
      };
    })();

    inFlightReportPromises.set(lockKey, taskPromise);
    try {
      const payload = await taskPromise;
      res.status(201).json(payload);
    } finally {
      inFlightReportPromises.delete(lockKey);
    }
  })
);

router.get(
  "/:id/report",
  asyncHandler(async (req, res) => {
    const interview = await InterviewSession.findOne({
      _id: req.params.id,
      userId: req.user.id,
    }).lean();

    if (!interview) {
      throw new AppError(404, "Interview session not found");
    }

    const [repo, report] = await Promise.all([
      Repo.findOne({ _id: interview.repoId, userId: req.user.id })
        .select("fullName repoUrl defaultBranch visibility techStack repoDigest recentCommits")
        .lean(),
      InterviewReport.findOne({
        interviewId: interview._id,
        userId: req.user.id,
      }).lean(),
    ]);

    res.json({
      interview,
      repo: repo || null,
      report: report || null,
    });
  })
);

router.post(
  "/:id/end",
  asyncHandler(async (req, res) => {
    const session = await InterviewSession.findOne({
      _id: req.params.id,
      userId: req.user.id,
    });

    if (!session) {
      throw new AppError(404, "Interview session not found");
    }

    if (session.status !== "completed") {
      session.status = "completed";
      session.completedAt = new Date();
      await session.save();
    }

    res.json({ interview: session });
  })
);

router.post(
  "/:id/audio",
  asyncHandler(async (req, res) => {
    if (!isCloudinaryConfigured()) {
      throw new AppError(
        501,
        "Audio upload is disabled because Cloudinary credentials are not configured"
      );
    }

    const session = await InterviewSession.findOne({
      _id: req.params.id,
      userId: req.user.id,
    });
    if (!session) {
      throw new AppError(404, "Interview session not found");
    }

    const { audioBase64 } = audioUploadSchema.parse(req.body);
    const dataUri = audioBase64.startsWith("data:")
      ? audioBase64
      : `data:audio/webm;base64,${audioBase64}`;

    cloudinary.config({
      cloud_name: env.cloudinaryCloudName,
      api_key: env.cloudinaryApiKey,
      api_secret: env.cloudinaryApiSecret,
    });

    let uploadResult;
    try {
      uploadResult = await cloudinary.uploader.upload(dataUri, {
        folder: `gitviva/${req.user.id}/${session._id}`,
        resource_type: "auto",
      });
    } catch (err) {
      console.error("Cloudinary audio upload failed:", err?.message || err);
      throw new AppError(502, "Failed to upload audio recording");
    }

    session.audioUrls.push(uploadResult.secure_url);
    await session.save();

    res.status(201).json({ audioUrl: uploadResult.secure_url });
  })
);

export default router;
