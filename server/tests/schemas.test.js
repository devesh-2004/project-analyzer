import { describe, expect, it } from "vitest";
import {
  EvaluationResponseSchema,
  OpeningQuestionSchema,
} from "../src/services/interviewer.js";
import { InterviewReportSchema } from "../src/services/reporter.js";

describe("Zod validation schemas for Gemini interviewer and report responses", () => {
  it("validates a well-formed opening question and rejects invalid topic or short question", () => {
    const valid = {
      topic: "architecture",
      codeRef: "server/src/app.js",
      codeExcerpt: "app.use('/api/interviews', interviewRoutes);",
      questionText:
        "Why did you mount the rate limiter globally on /api before the individual route handlers?",
    };
    expect(OpeningQuestionSchema.safeParse(valid).success).toBe(true);

    expect(
      OpeningQuestionSchema.safeParse({ ...valid, topic: "unknown_topic" }).success
    ).toBe(false);
    expect(
      OpeningQuestionSchema.safeParse({ ...valid, questionText: "Too short" }).success
    ).toBe(false);
    expect(
      OpeningQuestionSchema.safeParse({ ...valid, codeRef: "   " }).success
    ).toBe(false);
  });

  it("validates evaluation turn responses and rejects out-of-range scores or invalid nextAction", () => {
    const validTurn = {
      evaluationScore: 8,
      strengths: ["Explained middleware ordering clearly"],
      missingPoints: ["Did not mention Redis vs in-memory rate limit tradeoffs"],
      feedback: "Good explanation of route middleware placement.",
      nextAction: "next_topic",
      topic: "commit_justification",
      codeRef: "a1b2c3d4e5f6",
      codeExcerpt: "+  app.set('trust proxy', 1);",
      spokenResponse:
        "Nice point. Let's look at commit a1b2c3d where you enabled trust proxy — why was that needed?",
    };

    expect(EvaluationResponseSchema.safeParse(validTurn).success).toBe(true);

    expect(
      EvaluationResponseSchema.safeParse({ ...validTurn, evaluationScore: 0 }).success
    ).toBe(false);
    expect(
      EvaluationResponseSchema.safeParse({ ...validTurn, evaluationScore: 11 }).success
    ).toBe(false);
    expect(
      EvaluationResponseSchema.safeParse({ ...validTurn, evaluationScore: 7.5 }).success
    ).toBe(false);
    expect(
      EvaluationResponseSchema.safeParse({ ...validTurn, nextAction: "pause" }).success
    ).toBe(false);
  });

  it("validates performance report responses and rejects malformed category scores or badges", () => {
    const validReport = {
      overallScore: 82,
      readinessBadge: "Ready",
      executiveSummary:
        "Candidate demonstrated solid command of the MERN backend and articulated auth cookie choices well.",
      categoryScores: {
        architecture: 85,
        codebaseKnowledge: 84,
        securityEdgeCases: 80,
        scalability: 76,
        commitJustification: 82,
        communication: 86,
      },
      strengths: ["Clear reasoning around JWT cookie rotation and ownership checks"],
      weaknesses: ["Could elaborate more on horizontal WebSocket state"],
      recommendedFixes: [
        {
          filePath: "server/src/middleware/rateLimit.js",
          issue: "In-memory limiter resets across serverless cold starts",
          action: "Document per-instance behavior or back with shared store if scaling out",
        },
      ],
      commitReview: {
        score: 82,
        summary: "Accurately justified recent trust proxy and error-handling commits.",
        highlightedCommits: ["42178ff — Configure Vercel Services unified deployment"],
      },
    };

    expect(InterviewReportSchema.safeParse(validReport).success).toBe(true);

    expect(
      InterviewReportSchema.safeParse({ ...validReport, overallScore: 105 }).success
    ).toBe(false);
    expect(
      InterviewReportSchema.safeParse({
        ...validReport,
        readinessBadge: "Hire Immediately",
      }).success
    ).toBe(false);
    expect(
      InterviewReportSchema.safeParse({
        ...validReport,
        categoryScores: { ...validReport.categoryScores, scalability: -5 },
      }).success
    ).toBe(false);
    expect(
      InterviewReportSchema.safeParse({
        ...validReport,
        strengths: [],
      }).success
    ).toBe(false);
  });
});
