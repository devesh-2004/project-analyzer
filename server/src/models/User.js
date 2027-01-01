import mongoose from "mongoose";
import { env } from "../config/env.js";

export function getCurrentQuotaDate() {
  // Gemini RPD resets at midnight Pacific Time
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
  }).format(new Date());
}

const encryptedSecretSchema = new mongoose.Schema(
  {
    iv: { type: String, required: true },
    tag: { type: String, required: true },
    ciphertext: { type: String, required: true },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 80,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  passwordHash: {
    type: String,
    required: true,
  },
  tokenVersion: {
    type: Number,
    default: 0,
  },
  githubUsername: {
    type: String,
    default: null,
    trim: true,
  },
  encryptedGithubPat: {
    type: encryptedSecretSchema,
    default: null,
  },
  encryptedGeminiApiKey: {
    type: encryptedSecretSchema,
    default: null,
  },
  usageDate: {
    type: String,
    default: () => getCurrentQuotaDate(),
  },
  repoAnalysesToday: {
    type: Number,
    default: 0,
  },
  interviewsToday: {
    type: Number,
    default: 0,
  },
  aiTurnsToday: {
    type: Number,
    default: 0,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

export function formatSafeUser(user) {
  const today = getCurrentQuotaDate();
  const isSameDay = user.usageDate === today;

  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    githubUsername: user.githubUsername || null,
    hasGithubPat: Boolean(user.encryptedGithubPat && user.encryptedGithubPat.ciphertext),
    hasCustomGeminiKey: Boolean(
      user.encryptedGeminiApiKey && user.encryptedGeminiApiKey.ciphertext
    ),
    usage: {
      date: today,
      repoAnalysesToday: isSameDay ? Number(user.repoAnalysesToday || 0) : 0,
      interviewsToday: isSameDay ? Number(user.interviewsToday || 0) : 0,
      aiTurnsToday: isSameDay ? Number(user.aiTurnsToday || 0) : 0,
      limits: {
        maxReposPerDay: env.freeMaxReposPerDay,
        maxInterviewsPerDay: env.freeMaxInterviewsPerDay,
        maxAiTurnsPerDay: env.freeMaxAiTurnsPerDay,
        maxSavedRepos: env.freeMaxSavedRepos,
      },
    },
    createdAt: user.createdAt,
  };
}

export const User = mongoose.models.User || mongoose.model("User", userSchema);
