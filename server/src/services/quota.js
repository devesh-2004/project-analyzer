import { env } from "../config/env.js";
import { User, getCurrentQuotaDate } from "../models/User.js";
import { decrypt } from "../utils/crypto.js";
import { AppError } from "../utils/errors.js";

const QUOTA_CONFIG = {
  repoAnalysis: {
    field: "repoAnalysesToday",
    getLimit: () => env.freeMaxReposPerDay,
    label: "repository analyses",
  },
  interview: {
    field: "interviewsToday",
    getLimit: () => env.freeMaxInterviewsPerDay,
    label: "mock interviews",
  },
  aiTurn: {
    field: "aiTurnsToday",
    getLimit: () => env.freeMaxAiTurnsPerDay,
    label: "AI interview turns",
  },
};

export function hasCustomGeminiKey(userDoc) {
  return Boolean(userDoc?.encryptedGeminiApiKey?.ciphertext);
}

export function resolveUserGeminiKey(userDoc) {
  if (hasCustomGeminiKey(userDoc)) {
    return {
      apiKey: decrypt(userDoc.encryptedGeminiApiKey),
      isCustomKey: true,
    };
  }
  return {
    apiKey: env.geminiApiKey || "",
    isCustomKey: false,
  };
}

export async function normalizeUserUsageDay(userId) {
  const today = getCurrentQuotaDate();
  await User.updateOne(
    { _id: userId, usageDate: { $ne: today } },
    {
      $set: {
        usageDate: today,
        repoAnalysesToday: 0,
        interviewsToday: 0,
        aiTurnsToday: 0,
      },
    }
  );
  return User.findById(userId).select("-passwordHash");
}

export async function assertQuotaAvailable(userId, kind) {
  const config = QUOTA_CONFIG[kind];
  if (!config) {
    throw new AppError(500, "Invalid quota type", { expose: false });
  }

  const userDoc = await normalizeUserUsageDay(userId);
  if (!userDoc) {
    throw new AppError(401, "User account not found");
  }

  const { apiKey, isCustomKey } = resolveUserGeminiKey(userDoc);
  if (!apiKey) {
    throw new AppError(
      503,
      "No Gemini API key is configured. Add your own free Google AI Studio key in Settings.",
      { code: "QUOTA_EXHAUSTED" }
    );
  }

  if (isCustomKey) {
    return { userDoc, apiKey, isCustomKey: true };
  }

  const limit = config.getLimit();
  const used = Number(userDoc[config.field] || 0);
  if (used >= limit) {
    throw new AppError(
      429,
      `Free shared daily limit reached (${limit} ${config.label}/day). Try again tomorrow or add your own free Google AI Studio API key in Settings.`,
      { code: "QUOTA_EXHAUSTED" }
    );
  }

  return { userDoc, apiKey, isCustomKey: false };
}

export async function recordQuotaUsage(userId, kind, isCustomKey = false) {
  if (isCustomKey) return;
  const config = QUOTA_CONFIG[kind];
  if (!config) return;

  const today = getCurrentQuotaDate();
  await User.updateOne(
    { _id: userId },
    [
      {
        $set: {
          usageDate: today,
          repoAnalysesToday: {
            $cond: [{ $eq: ["$usageDate", today] }, "$repoAnalysesToday", 0],
          },
          interviewsToday: {
            $cond: [{ $eq: ["$usageDate", today] }, "$interviewsToday", 0],
          },
          aiTurnsToday: {
            $cond: [{ $eq: ["$usageDate", today] }, "$aiTurnsToday", 0],
          },
        },
      },
      {
        $set: {
          [config.field]: { $add: [`$${config.field}`, 1] },
        },
      },
    ]
  );
}
