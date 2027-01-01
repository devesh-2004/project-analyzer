import { WebSocketServer } from "ws";
import { z } from "zod";
import { env, getAllowedOrigins } from "../config/env.js";
import { connectDB } from "../config/db.js";
import { User } from "../models/User.js";
import { Repo } from "../models/Repo.js";
import { InterviewSession } from "../models/InterviewSession.js";
import { verifyAccessToken, verifyWsTicket } from "../utils/jwt.js";
import {
  evaluateAndRespond,
  generateNextQuestionAfterSkip,
  pickNextCommitTarget,
  shouldScheduleCommitQuestion,
  trackAskedReference,
} from "../services/interviewer.js";
import { assertQuotaAvailable, recordQuotaUsage } from "../services/quota.js";

const MAX_TRANSCRIPT_MESSAGES = 24; // Hard cap: 12 turns/session for MongoDB M0 protection

const answerMessageSchema = z.object({
  type: z.literal("answer"),
  text: z.string().trim().min(1, "Answer cannot be empty").max(8000),
  durationSec: z.number().min(0).max(3600).optional(),
});

const controlMessageSchema = z.discriminatedUnion("type", [
  answerMessageSchema,
  z.object({ type: z.literal("skip") }),
  z.object({ type: z.literal("end_session") }),
]);

const activeTurnLocks = new Set();

function parseCookieHeader(cookieHeader = "") {
  const result = {};
  if (!cookieHeader) return result;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

function isOriginAllowed(originHeader, reqHost) {
  const allowedOrigins = getAllowedOrigins();

  if (!originHeader) {
    return !env.isProd;
  }

  try {
    const parsed = new URL(originHeader);
    if (allowedOrigins.has(parsed.origin)) return true;
    if (reqHost && parsed.host === reqHost) return true;
    return false;
  } catch {
    return false;
  }
}

function rejectUpgrade(socket, statusCode, message) {
  socket.write(
    `HTTP/1.1 ${statusCode} ${message}\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\n${message}`
  );
  socket.destroy();
}

function safeSend(ws, payload) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function getLatestInterviewerQuestion(transcript = []) {
  for (let i = transcript.length - 1; i >= 0; i -= 1) {
    if (transcript[i]?.role === "interviewer") {
      return transcript[i];
    }
  }
  return null;
}

async function authenticateUpgrade(req, interviewId, ticket) {
  await connectDB();

  let userId = null;
  let tokenVersion = null;

  if (ticket) {
    const decoded = verifyWsTicket(ticket);
    if (String(decoded.interviewId) !== String(interviewId)) {
      throw new Error("Ticket does not match interview");
    }
    userId = decoded.sub;
  } else {
    const cookies = parseCookieHeader(req.headers.cookie);
    const accessToken = cookies.accessToken;
    if (!accessToken) {
      throw new Error("Missing credentials");
    }
    const decoded = verifyAccessToken(accessToken);
    userId = decoded.sub;
    tokenVersion = decoded.tokenVersion;
  }

  const user = await User.findById(userId).select("_id tokenVersion");
  if (!user) {
    throw new Error("User not found");
  }
  if (tokenVersion !== null && Number(user.tokenVersion) !== Number(tokenVersion)) {
    throw new Error("Revoked token");
  }

  const session = await InterviewSession.findOne({
    _id: interviewId,
    userId: user._id,
  }).select("_id userId repoId");

  if (!session) {
    throw new Error("Interview session not found");
  }

  return { userId: String(user._id), sessionId: String(session._id) };
}

export function attachInterviewSocket(httpServer) {
  const wss = new WebSocketServer({ noServer: true });

  const heartbeatInterval = setInterval(() => {
    for (const client of wss.clients) {
      if (client.isAlive === false) {
        client.terminate();
        continue;
      }
      client.isAlive = false;
      client.ping();
    }
  }, 30000);
  heartbeatInterval.unref?.();

  wss.on("close", () => {
    clearInterval(heartbeatInterval);
  });

  httpServer.on("upgrade", async (req, socket, head) => {
    let url;
    try {
      url = new URL(req.url || "/", "http://localhost");
    } catch {
      rejectUpgrade(socket, 400, "Bad Request");
      return;
    }

    const match = url.pathname.match(/^\/ws\/interviews\/([a-fA-F0-9]{24})$/);
    if (!match) {
      rejectUpgrade(socket, 404, "Not Found");
      return;
    }

    const reqHost = String(req.headers["x-forwarded-host"] || req.headers.host || "")
      .split(",")[0]
      .trim();
    if (!isOriginAllowed(req.headers.origin, reqHost)) {
      rejectUpgrade(socket, 403, "Forbidden Origin");
      return;
    }

    const interviewId = match[1];
    const ticket = url.searchParams.get("ticket");

    let authContext;
    try {
      authContext = await authenticateUpgrade(req, interviewId, ticket);
    } catch {
      rejectUpgrade(socket, 401, "Unauthorized");
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, authContext);
    });
  });

  wss.on("connection", async (ws, authContext) => {
    ws.isAlive = true;
    ws.on("pong", () => {
      ws.isAlive = true;
    });

    const { sessionId, userId } = authContext;

    try {
      const session = await InterviewSession.findOne({ _id: sessionId, userId }).lean();
      if (!session) {
        safeSend(ws, {
          type: "error",
          code: "NOT_FOUND",
          message: "Interview session not found.",
          retryable: false,
        });
        ws.close(1008, "Session not found");
        return;
      }

      safeSend(ws, {
        type: "session_state",
        status: session.status,
        questionIndex: session.currentQuestionIndex || 1,
        totalTarget: session.targetQuestionCount || 8,
        currentQuestion: getLatestInterviewerQuestion(session.transcript),
        latestEvaluation: session.latestEvaluation || null,
        transcript: session.transcript || [],
      });
    } catch {
      safeSend(ws, {
        type: "error",
        code: "INIT_FAILED",
        message: "Failed to load interview session state.",
        retryable: true,
      });
      return;
    }

    ws.on("message", async (rawData) => {
      let messageObj;
      try {
        messageObj = JSON.parse(rawData.toString("utf8"));
      } catch {
        safeSend(ws, {
          type: "error",
          code: "INVALID_JSON",
          message: "Invalid WebSocket message format.",
          retryable: false,
        });
        return;
      }

      const parsed = controlMessageSchema.safeParse(messageObj);
      if (!parsed.success) {
        safeSend(ws, {
          type: "error",
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message || "Invalid message payload.",
          retryable: false,
        });
        return;
      }

      const payload = parsed.data;

      if (activeTurnLocks.has(sessionId)) {
        safeSend(ws, {
          type: "error",
          code: "TURN_IN_PROGRESS",
          message: "Please wait for the current response to finish processing.",
          retryable: false,
        });
        return;
      }

      activeTurnLocks.add(sessionId);
      try {
        const session = await InterviewSession.findOne({ _id: sessionId, userId });
        if (!session) {
          safeSend(ws, {
            type: "error",
            code: "NOT_FOUND",
            message: "Interview session not found.",
            retryable: false,
          });
          return;
        }

        if (payload.type === "end_session") {
          if (session.status !== "completed") {
            session.status = "completed";
            session.completedAt = new Date();
            await session.save();
          }
          safeSend(ws, {
            type: "session_ended",
            status: "completed",
            completedAt: session.completedAt,
          });
          return;
        }

        if (session.status !== "in_progress") {
          safeSend(ws, {
            type: "error",
            code: "SESSION_COMPLETED",
            message: "This interview session is already completed.",
            retryable: false,
          });
          return;
        }

        const repo = await Repo.findOne({ _id: session.repoId, userId });
        if (!repo) {
          safeSend(ws, {
            type: "error",
            code: "REPO_NOT_FOUND",
            message: "Associated repository was not found.",
            retryable: false,
          });
          return;
        }

        const activeQuestion = getLatestInterviewerQuestion(session.transcript);
        safeSend(ws, { type: "evaluating" });

        if (payload.type === "skip") {
          const skipTurn = {
            role: "user",
            text: "[Skipped question]",
            codeRef: activeQuestion?.codeRef || null,
            topic: activeQuestion?.topic || null,
            score: null,
            feedback: "Question skipped by candidate.",
            missingPoints: [],
            durationSec: null,
            timestamp: new Date(),
          };

          const currentIdx = Number(session.currentQuestionIndex || 1);
          const targetCount = Number(session.targetQuestionCount || 8);

          if (
            currentIdx >= targetCount ||
            session.transcript.length + 1 >= MAX_TRANSCRIPT_MESSAGES
          ) {
            session.transcript.push(skipTurn);
            session.status = "completed";
            session.completedAt = new Date();
            session.latestEvaluation = null;
            await session.save();

            safeSend(ws, {
              type: "turn_result",
              evaluation: null,
              nextQuestion: null,
              status: "completed",
              questionIndex: currentIdx,
              totalTarget: targetCount,
              transcript: session.transcript,
            });
            return;
          }

          const { apiKey, isCustomKey } = await assertQuotaAvailable(userId, "aiTurn");

          const targetCommit = shouldScheduleCommitQuestion(repo, session)
            ? pickNextCommitTarget(repo, session)
            : null;

          // Persist skipped user turn, roll back cleanly if Gemini fails
          session.transcript.push(skipTurn);
          await session.save();

          let nextQ;
          try {
            nextQ = await generateNextQuestionAfterSkip({
              repo,
              session,
              targetCommit,
              apiKey,
              isCustomKey,
            });
          } catch (aiErr) {
            session.transcript.pop();
            await session.save();
            throw aiErr;
          }

          await recordQuotaUsage(userId, "aiTurn", isCustomKey);

          const nextTurn = {
            role: "interviewer",
            text: nextQ.questionText,
            codeRef: nextQ.codeRef,
            codeExcerpt: nextQ.codeExcerpt,
            topic: nextQ.topic,
            timestamp: new Date(),
          };

          session.currentQuestionIndex = currentIdx + 1;
          session.latestEvaluation = null;
          session.transcript.push(nextTurn);
          trackAskedReference(repo, session, nextQ.codeRef);
          await session.save();

          safeSend(ws, {
            type: "turn_result",
            evaluation: null,
            nextQuestion: nextTurn,
            status: session.status,
            questionIndex: session.currentQuestionIndex,
            totalTarget: session.targetQuestionCount,
            transcript: session.transcript,
          });
          return;
        }

        const { apiKey, isCustomKey } = await assertQuotaAvailable(userId, "aiTurn");

        // payload.type === "answer"
        const userTurn = {
          role: "user",
          text: payload.text,
          codeRef: activeQuestion?.codeRef || null,
          topic: activeQuestion?.topic || null,
          score: null,
          feedback: null,
          missingPoints: [],
          durationSec: typeof payload.durationSec === "number" ? payload.durationSec : null,
          timestamp: new Date(),
        };

        const targetCommit = shouldScheduleCommitQuestion(repo, session)
          ? pickNextCommitTarget(repo, session)
          : null;

        // Persist user turn before Gemini call; roll back cleanly on failure so retries never duplicate
        session.transcript.push(userTurn);
        await session.save();

        let aiResult;
        try {
          aiResult = await evaluateAndRespond({
            repo,
            session,
            userAnswer: payload.text,
            targetCommit,
            apiKey,
            isCustomKey,
          });
        } catch (aiErr) {
          session.transcript.pop();
          await session.save();
          throw aiErr;
        }

        await recordQuotaUsage(userId, "aiTurn", isCustomKey);

        const lastIdx = session.transcript.length - 1;
        session.transcript[lastIdx].score = aiResult.evaluationScore;
        session.transcript[lastIdx].feedback = aiResult.feedback;
        session.transcript[lastIdx].strengths = aiResult.strengths;
        session.transcript[lastIdx].missingPoints = aiResult.missingPoints;

        const evaluationSummary = {
          evaluationScore: aiResult.evaluationScore,
          strengths: aiResult.strengths,
          missingPoints: aiResult.missingPoints,
          feedback: aiResult.feedback,
          nextAction: aiResult.nextAction,
        };
        session.latestEvaluation = evaluationSummary;

        const nextTurn = {
          role: "interviewer",
          text: aiResult.spokenResponse,
          codeRef: aiResult.codeRef,
          codeExcerpt: aiResult.codeExcerpt,
          topic: aiResult.topic,
          timestamp: new Date(),
        };
        session.transcript.push(nextTurn);

        if (
          aiResult.nextAction === "end" ||
          session.transcript.length >= MAX_TRANSCRIPT_MESSAGES
        ) {
          session.status = "completed";
          session.completedAt = new Date();
        } else {
          session.currentQuestionIndex = Number(session.currentQuestionIndex || 1) + 1;
          trackAskedReference(repo, session, aiResult.codeRef);
        }

        await session.save();

        safeSend(ws, {
          type: "turn_result",
          evaluation: evaluationSummary,
          nextQuestion: session.status === "completed" ? null : nextTurn,
          closingMessage: session.status === "completed" ? nextTurn : null,
          status: session.status,
          questionIndex: session.currentQuestionIndex,
          totalTarget: session.targetQuestionCount,
          transcript: session.transcript,
        });
      } catch (err) {
        console.error("WebSocket interview turn error:", err?.message || err);
        const errorCode =
          err?.code || (err?.statusCode === 503 ? "AI_UNAVAILABLE" : "TURN_FAILED");
        const isFatalQuota =
          errorCode === "QUOTA_EXHAUSTED" || errorCode === "INVALID_API_KEY";
        safeSend(ws, {
          type: "error",
          code: errorCode,
          message: err?.expose
            ? err.message
            : "Failed to evaluate your answer. Please try again.",
          retryable: !isFatalQuota,
        });
      } finally {
        activeTurnLocks.delete(sessionId);
      }
    });
  });

  return wss;
}
