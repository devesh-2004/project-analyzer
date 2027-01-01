import mongoose from "mongoose";

const keyModuleSchema = new mongoose.Schema(
  {
    path: { type: String, required: true },
    purpose: { type: String, required: true },
  },
  { _id: false }
);

const commitSummarySchema = new mongoose.Schema(
  {
    sha: { type: String, required: true },
    message: { type: String, default: "" },
    author: { type: String, default: "" },
    date: { type: Date },
    filesChanged: [{ type: String }],
    patchSummary: { type: String, default: "" },
  },
  { _id: false }
);

const repoSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true,
  },
  fullName: {
    type: String,
    required: true,
    trim: true,
  },
  repoUrl: {
    type: String,
    required: true,
    trim: true,
  },
  defaultBranch: {
    type: String,
    required: true,
    default: "main",
  },
  visibility: {
    type: String,
    enum: ["public", "private"],
    default: "public",
  },
  description: {
    type: String,
    default: "",
  },
  techStack: [{ type: String }],
  repoDigest: {
    architectureSummary: { type: String, default: "" },
    entryPoints: [{ type: String }],
    keyModules: [keyModuleSchema],
    readmeSummary: { type: String, default: "" },
    interviewFocusTopics: [{ type: String }],
  },
  recentCommits: [commitSummarySchema],
  lastSyncedAt: {
    type: Date,
    default: Date.now,
  },
});

repoSchema.index({ userId: 1, fullName: 1 }, { unique: true });

export const Repo = mongoose.models.Repo || mongoose.model("Repo", repoSchema);
