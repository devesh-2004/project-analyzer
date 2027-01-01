import mongoose from "mongoose";

const recommendedFixSchema = new mongoose.Schema(
  {
    filePath: { type: String, required: true },
    issue: { type: String, required: true },
    action: { type: String, required: true },
  },
  { _id: false }
);

const interviewReportSchema = new mongoose.Schema({
  interviewId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "InterviewSession",
    required: true,
    unique: true,
    index: true,
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true,
  },
  repoId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Repo",
    required: true,
  },
  overallScore: {
    type: Number,
    min: 0,
    max: 100,
    required: true,
  },
  readinessBadge: {
    type: String,
    enum: ["Strong Ready", "Ready", "Almost Ready", "Needs Practice"],
    required: true,
  },
  executiveSummary: {
    type: String,
    default: "",
  },
  categoryScores: {
    architecture: { type: Number, min: 0, max: 100, required: true },
    codebaseKnowledge: { type: Number, min: 0, max: 100, required: true },
    securityEdgeCases: { type: Number, min: 0, max: 100, required: true },
    scalability: { type: Number, min: 0, max: 100, required: true },
    commitJustification: { type: Number, min: 0, max: 100, required: true },
    communication: { type: Number, min: 0, max: 100, required: true },
  },
  strengths: [{ type: String }],
  weaknesses: [{ type: String }],
  recommendedFixes: [recommendedFixSchema],
  commitReview: {
    score: { type: Number, min: 0, max: 100, default: 0 },
    summary: { type: String, default: "" },
    highlightedCommits: [{ type: String }],
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

interviewReportSchema.index({ userId: 1, repoId: 1, createdAt: -1 });

export const InterviewReport =
  mongoose.models.InterviewReport ||
  mongoose.model("InterviewReport", interviewReportSchema);
