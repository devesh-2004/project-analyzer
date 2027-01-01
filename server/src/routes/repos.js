import express from "express";
import { z } from "zod";
import { Repo } from "../models/Repo.js";
import { InterviewSession } from "../models/InterviewSession.js";
import { InterviewReport } from "../models/InterviewReport.js";
import { env } from "../config/env.js";
import { requireAuth } from "../middleware/auth.js";
import { repoSyncLimiter } from "../middleware/rateLimit.js";
import { AppError, asyncHandler } from "../utils/errors.js";
import { decrypt } from "../utils/crypto.js";
import {
  fetchGitHubRepoData,
  listUserGitHubRepos,
  parseGitHubUrl,
} from "../services/github.js";
import { generateRepoDigest } from "../services/gemini.js";
import { assertQuotaAvailable, recordQuotaUsage } from "../services/quota.js";

const router = express.Router();
const RESYNC_COOLDOWN_MS = 60 * 1000;

const analyzeSchema = z.object({
  repoUrl: z.string().trim().min(1, "Repository URL is required"),
  force: z.boolean().optional().default(false),
});

function getOptionalUserPat(authUser) {
  if (!authUser?.encryptedGithubPat?.ciphertext) {
    return null;
  }
  return decrypt(authUser.encryptedGithubPat);
}

router.use(requireAuth);

router.get(
  "/github-list",
  asyncHandler(async (req, res) => {
    const pat = getOptionalUserPat(req.authUser);
    if (!pat) {
      throw new AppError(
        400,
        "No GitHub Personal Access Token connected. Add one in Settings to browse your repositories."
      );
    }

    const repos = await listUserGitHubRepos(pat);
    res.json({ repos });
  })
);

router.post(
  "/analyze",
  repoSyncLimiter,
  asyncHandler(async (req, res) => {
    const { repoUrl, force } = analyzeSchema.parse(req.body);
    const { fullName } = parseGitHubUrl(repoUrl);

    const existingRepo = await Repo.findOne({ userId: req.user.id, fullName });

    if (existingRepo && !force) {
      return res.status(200).json({ repo: existingRepo, cached: true });
    }

    if (!existingRepo) {
      const savedCount = await Repo.countDocuments({ userId: req.user.id });
      if (savedCount >= env.freeMaxSavedRepos) {
        throw new AppError(
          403,
          `Free tier storage limit reached (${env.freeMaxSavedRepos} saved repositories). Delete an existing repository on your Dashboard before syncing a new one.`,
          { code: "SAVED_REPO_LIMIT" }
        );
      }
    } else if (
      existingRepo.lastSyncedAt &&
      Date.now() - new Date(existingRepo.lastSyncedAt).getTime() < RESYNC_COOLDOWN_MS
    ) {
      throw new AppError(
        429,
        "This repository was just synced. Wait 60 seconds before re-syncing to preserve free GitHub and Gemini quotas.",
        { code: "RATE_LIMITED" }
      );
    }

    const { apiKey, isCustomKey } = await assertQuotaAvailable(
      req.user.id,
      "repoAnalysis"
    );

    const pat = getOptionalUserPat(req.authUser);
    const { repoMeta, files, recentCommits, treeSample } = await fetchGitHubRepoData({
      repoUrl,
      pat,
    });

    const repoDigest = await generateRepoDigest({
      repoMeta,
      files,
      recentCommits,
      treeSample,
      apiKey,
      isCustomKey,
    });

    await recordQuotaUsage(req.user.id, "repoAnalysis", isCustomKey);

    const savedRepo = await Repo.findOneAndUpdate(
      { userId: req.user.id, fullName: repoMeta.fullName },
      {
        userId: req.user.id,
        fullName: repoMeta.fullName,
        repoUrl: repoMeta.repoUrl,
        defaultBranch: repoMeta.defaultBranch,
        visibility: repoMeta.visibility,
        description: repoMeta.description,
        techStack: repoDigest.techStack,
        repoDigest: {
          architectureSummary: repoDigest.architectureSummary,
          entryPoints: repoDigest.entryPoints,
          keyModules: repoDigest.keyModules,
          readmeSummary: repoDigest.readmeSummary,
          interviewFocusTopics: repoDigest.interviewFocusTopics,
        },
        recentCommits: recentCommits.slice(0, 12),
        lastSyncedAt: new Date(),
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    res.status(201).json({ repo: savedRepo });
  })
);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const repos = await Repo.find({ userId: req.user.id })
      .sort({ lastSyncedAt: -1 })
      .lean();
    res.json({ repos });
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const repo = await Repo.findOne({ _id: req.params.id, userId: req.user.id }).lean();
    if (!repo) {
      throw new AppError(404, "Repository not found");
    }
    res.json({ repo });
  })
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const deleted = await Repo.findOneAndDelete({
      _id: req.params.id,
      userId: req.user.id,
    });
    if (!deleted) {
      throw new AppError(404, "Repository not found");
    }

    const [interviewsResult, reportsResult] = await Promise.all([
      InterviewSession.deleteMany({ userId: req.user.id, repoId: deleted._id }),
      InterviewReport.deleteMany({ userId: req.user.id, repoId: deleted._id }),
    ]);

    res.json({
      ok: true,
      deletedInterviewsCount: interviewsResult.deletedCount || 0,
      deletedReportsCount: reportsResult.deletedCount || 0,
    });
  })
);

export default router;
