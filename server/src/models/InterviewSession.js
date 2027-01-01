import mongoose from "mongoose";

const transcriptTurnSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ["interviewer", "user", "candidate"],
      required: true,
    },
    text: { type: String, required: true },
    codeRef: { type: String, default: null },
    codeExcerpt: { type: String, default: null },
    topic: { type: String, default: null },
    score: { type: Number, min: 1, max: 10, default: null },
    feedback: { type: String, default: null },
    strengths: [{ type: String }],
    missingPoints: [{ type: String }],
    durationSec: { type: Number, default: null },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const interviewSessionSchema = new mongoose.Schema({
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
    index: true,
  },
  mode: {
    type: String,
    enum: ["voice", "text"],
    default: "text",
  },
  difficulty: {
    type: String,
    enum: ["junior", "mid", "senior"],
    default: "mid",
  },
  focusAreas: [{ type: String }],
  status: {
    type: String,
    enum: ["in_progress", "completed"],
    default: "in_progress",
  },
  currentQuestionIndex: {
    type: Number,
    default: 1,
  },
  targetQuestionCount: {
    type: Number,
    default: 8,
  },
  askedCommitShas: [{ type: String }],
  askedFiles: [{ type: String }],
  latestEvaluation: {
    type: mongoose.Schema.Types.Mixed,
    default: null,
  },
  transcript: [transcriptTurnSchema],
  audioUploadsEnabled: {
    type: Boolean,
    default: false,
  },
  audioUrls: [{ type: String }],
  startedAt: {
    type: Date,
    default: Date.now,
  },
  completedAt: {
    type: Date,
    default: null,
  },
});

export const InterviewSession =
  mongoose.models.InterviewSession ||
  mongoose.model("InterviewSession", interviewSessionSchema);
