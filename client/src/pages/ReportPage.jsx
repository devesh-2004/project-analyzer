import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileCode2,
  GitCommit,
  History,
  Loader2,
  MessageSquare,
  Mic,
  Printer,
  RefreshCw,
  Sparkles,
  Wrench,
} from "lucide-react";
import { api } from "../lib/api.js";
import { useAuthStore } from "../store/authStore.js";

const CATEGORY_LABELS = [
  { key: "architecture", label: "Architecture & Design" },
  { key: "codebaseKnowledge", label: "Codebase Knowledge" },
  { key: "securityEdgeCases", label: "Security & Edge Cases" },
  { key: "scalability", label: "Scalability & Reliability" },
  { key: "commitJustification", label: "Commit Justification" },
  { key: "communication", label: "Technical Communication" },
];

function getBadgeStyle(badge) {
  switch (badge) {
    case "Strong Ready":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Ready":
      return "bg-teal-50 text-teal-700 border-teal-200";
    case "Almost Ready":
      return "bg-amber-50 text-amber-700 border-amber-200";
    default:
      return "bg-rose-50 text-rose-700 border-rose-200";
  }
}

function getBarColor(score) {
  if (score >= 80) return "bg-emerald-600";
  if (score >= 65) return "bg-teal-600";
  if (score >= 50) return "bg-amber-500";
  return "bg-rose-500";
}

function getScoreStroke(score) {
  if (score >= 80) return "#059669";
  if (score >= 65) return "#0d9488";
  if (score >= 50) return "#d97706";
  return "#e11d48";
}

function formatDate(iso) {
  if (!iso) return "N/A";
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function pairTranscriptTurns(transcript = []) {
  const pairs = [];
  let pendingQuestion = null;

  for (const turn of transcript) {
    if (turn.role === "interviewer") {
      if (pendingQuestion) {
        pairs.push({ question: pendingQuestion, answer: null });
      }
      pendingQuestion = turn;
    } else if (turn.role === "user" || turn.role === "candidate") {
      pairs.push({ question: pendingQuestion, answer: turn });
      pendingQuestion = null;
    }
  }

  return pairs;
}

function ScoreGauge({ score }) {
  const safeScore = Math.max(0, Math.min(100, Math.round(Number(score) || 0)));
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (safeScore / 100) * circumference;
  const stroke = getScoreStroke(safeScore);

  return (
    <div className="relative h-28 w-28 shrink-0 flex items-center justify-center">
      <svg className="h-28 w-28 -rotate-90" viewBox="0 0 100 100">
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth="9"
        />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke={stroke}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-bold text-slate-900 leading-none">
          {safeScore}
        </span>
        <span className="text-[11px] font-medium text-slate-500 mt-1">/ 100</span>
      </div>
    </div>
  );
}

export function ReportPage() {
  const { id } = useParams();
  const refreshUser = useAuthStore((s) => s.refreshUser);

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [errorHasSettingsLink, setErrorHasSettingsLink] = useState(false);
  const [interview, setInterview] = useState(null);
  const [repo, setRepo] = useState(null);
  const [report, setReport] = useState(null);

  const autoTriggeredRef = useRef(false);

  const generateReport = useCallback(async () => {
    setGenerating(true);
    setError("");
    setErrorHasSettingsLink(false);
    try {
      const data = await api.post(`/api/interviews/${id}/complete`);
      setReport(data.report);
      if (data.interview) {
        setInterview(data.interview);
      }
      refreshUser();
    } catch (err) {
      setError(err.message || "Failed to generate performance report.");
      if (
        err?.status === 429 ||
        err?.status === 403 ||
        err?.code === "QUOTA_EXHAUSTED" ||
        err?.code === "RATE_LIMITED" ||
        err?.code === "INVALID_API_KEY"
      ) {
        setErrorHasSettingsLink(true);
      }
    } finally {
      setGenerating(false);
    }
  }, [id, refreshUser]);

  useEffect(() => {
    let active = true;
    autoTriggeredRef.current = false;

    async function load() {
      setLoading(true);
      setError("");
      setErrorHasSettingsLink(false);

      try {
        const data = await api.get(`/api/interviews/${id}/report`);
        if (!active) return;

        setInterview(data.interview);
        setRepo(data.repo);
        setReport(data.report);

        if (!data.report && data.interview?.status === "completed" && !autoTriggeredRef.current) {
          autoTriggeredRef.current = true;
          generateReport();
        }
      } catch (err) {
        if (active) {
          setError(err.message || "Could not load interview report.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [id, generateReport]);

  const turnPairs = useMemo(
    () => pairTranscriptTurns(interview?.transcript || []),
    [interview?.transcript]
  );

  if (loading) {
    return (
      <div className="py-24 flex items-center justify-center gap-2.5 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-teal-600" />
        <span>Loading interview report...</span>
      </div>
    );
  }

  if (!interview && error) {
    return (
      <div className="space-y-4">
        <Link
          to="/history"
          className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to History
        </Link>
        <div className="p-5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      </div>
    );
  }

  const repoName = repo?.fullName || interview?.repoId?.fullName || "GitHub Repository";
  const repoId = repo?._id || interview?.repoId?._id || interview?.repoId;

  return (
    <div className="space-y-6">
      {/* Top Action Bar (hidden when printing PDF) */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/history"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <History className="h-3.5 w-3.5" />
            All Interviews
          </Link>
          {repo?._id && (
            <Link
              to={`/repos/${repo._id}`}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-800"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              Inspect Repo Digest
            </Link>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {interview?.status === "in_progress" && (
            <Link
              to={`/interview/${id}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Mic className="h-3.5 w-3.5 text-teal-600" />
              <span>Resume Interview</span>
            </Link>
          )}
          {report && (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Download / Print PDF</span>
            </button>
          )}
        </div>
      </div>

      {/* In-progress guard when user navigates to /reports/:id before ending */}
      {interview?.status === "in_progress" && !report && !generating && (
        <section className="no-print bg-white border border-amber-200 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                Interview Session Still In Progress
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Continue answering remaining questions in the live room, or end the interview now to score the recorded turns.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to={`/interview/${id}`}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
            >
              <Mic className="h-4 w-4" />
              <span>Resume Live Interview</span>
            </Link>
            <button
              type="button"
              onClick={generateReport}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Sparkles className="h-4 w-4 text-teal-600" />
              <span>Complete &amp; Generate Report</span>
            </button>
          </div>
        </section>
      )}

      {/* Generating State */}
      {generating && (
        <section className="bg-white border border-slate-200 rounded-2xl p-10 text-center shadow-sm space-y-3">
          <Loader2 className="h-8 w-8 animate-spin text-teal-600 mx-auto" />
          <h2 className="text-base font-semibold text-slate-900">
            Generating Performance Report...
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Evaluating your architectural explanations, commit justifications, and file-level takeaways against {repoName}.
          </p>
        </section>
      )}

      {/* Generation Error + Retry */}
      {error && !generating && !report && (
        <section className="p-5 rounded-2xl bg-red-50 border border-red-200 space-y-3">
          <div className="flex items-start gap-2.5 text-sm text-red-800">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5 text-red-600" />
            <div>
              <p className="font-semibold">Could not generate performance report</p>
              <p className="mt-0.5">{error}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5 pl-7">
            <button
              type="button"
              onClick={generateReport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry Generate Report</span>
            </button>
            {errorHasSettingsLink && (
              <Link
                to="/settings"
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                Open Settings (BYO Free Gemini Key)
              </Link>
            )}
          </div>
        </section>
      )}

      {/* Generated Report View */}
      {report && (
        <>
          {/* Header Summary + Score Gauge */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm print-avoid-break">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-3 flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-teal-700">
                    GitViva Performance Report
                  </span>
                  <span className="text-slate-300">•</span>
                  <span className="text-xs text-slate-500 capitalize">
                    {interview?.mode || "text"} mode • {interview?.difficulty || "mid"} level
                  </span>
                  <span className="text-slate-300">•</span>
                  <span className="text-xs text-slate-500">
                    {formatDate(interview?.completedAt || report.createdAt)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                    {repoName}
                  </h1>
                  <span
                    className={`inline-flex items-center rounded-full border px-3 py-0.5 text-xs font-semibold ${getBadgeStyle(
                      report.readinessBadge
                    )}`}
                  >
                    {report.readinessBadge}
                  </span>
                </div>

                {report.executiveSummary && (
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {report.executiveSummary}
                  </p>
                )}

                {repoId && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(repo?.techStack || interview?.repoId?.techStack || [])
                      .slice(0, 8)
                      .map((tech) => (
                        <span
                          key={tech}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-mono text-slate-700"
                        >
                          {tech}
                        </span>
                      ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-4 bg-slate-50 border border-slate-200/80 rounded-2xl p-4 self-start md:self-center">
                <ScoreGauge score={report.overallScore} />
                <div>
                  <span className="text-xs font-medium text-slate-500 block">
                    Overall Score
                  </span>
                  <span className="text-sm font-semibold text-slate-900 block mt-0.5">
                    {report.readinessBadge}
                  </span>
                  <span className="text-xs text-slate-500 block mt-1">
                    {turnPairs.filter((p) => p.answer).length} questions answered
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* 6-Category Breakdown */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4 print-avoid-break">
            <h2 className="text-base font-bold text-slate-900">
              Category Score Breakdown
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {CATEGORY_LABELS.map(({ key, label }) => {
                const value = Math.max(
                  0,
                  Math.min(100, Math.round(Number(report.categoryScores?.[key]) || 0))
                );
                return (
                  <div key={key} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-slate-700">{label}</span>
                      <span className="font-bold text-slate-900">{value}%</span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${getBarColor(value)}`}
                        style={{ width: `${value}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Commit Justification Review */}
          {report.commitReview && (
            <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-3 print-avoid-break">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <GitCommit className="h-4 w-4 text-teal-600" />
                  <span>Commit Justification Review</span>
                </h2>
                <span className="rounded-full bg-slate-100 px-3 py-0.5 text-xs font-bold text-slate-800">
                  Score: {Math.round(Number(report.commitReview.score) || 0)} / 100
                </span>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                {report.commitReview.summary}
              </p>
              {report.commitReview.highlightedCommits?.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {report.commitReview.highlightedCommits.map((commitRef, idx) => (
                    <span
                      key={`${commitRef}-${idx}`}
                      className="inline-flex items-center rounded-md bg-slate-100 border border-slate-200 px-2.5 py-1 text-xs font-mono text-slate-700"
                    >
                      {commitRef}
                    </span>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Strengths & Weaknesses */}
          <div className="grid gap-6 md:grid-cols-2">
            <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-3 print-avoid-break">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span>Key Strengths</span>
              </h2>
              <ul className="space-y-2">
                {(report.strengths || []).map((item, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2 text-sm text-slate-700"
                  >
                    <span className="text-emerald-600 font-bold mt-0.5">+</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-3 print-avoid-break">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                <span>Areas to Strengthen</span>
              </h2>
              <ul className="space-y-2">
                {(report.weaknesses || []).map((item, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2 text-sm text-slate-700"
                  >
                    <span className="text-amber-600 font-bold mt-0.5">-</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          {/* Recommended Fixes Referencing Real Repo Paths */}
          {report.recommendedFixes?.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Wrench className="h-4 w-4 text-teal-600" />
                <span>Recommended Codebase Fixes</span>
              </h2>
              <div className="grid gap-3">
                {report.recommendedFixes.map((fix, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-1.5 print-avoid-break"
                  >
                    <span className="inline-block rounded bg-slate-900 px-2 py-0.5 text-xs font-mono text-white">
                      {fix.filePath}
                    </span>
                    <p className="text-sm font-semibold text-slate-900">{fix.issue}</p>
                    <p className="text-sm text-slate-600">
                      {fix.action || fix.recommendation}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Per-Question Transcript Breakdown */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-teal-600" />
              <span>Question-by-Question Transcript &amp; Feedback</span>
            </h2>

            {turnPairs.length === 0 ? (
              <p className="text-sm text-slate-500">No transcript turns recorded.</p>
            ) : (
              <div className="space-y-4">
                {turnPairs.map(({ question, answer }, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 p-4 space-y-3 print-avoid-break"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                          Question {idx + 1}
                        </span>
                        {question?.topic && (
                          <span className="rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-xs font-medium text-teal-700 capitalize">
                            {String(question.topic).replace(/_/g, " ")}
                          </span>
                        )}
                        {question?.codeRef && (
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-mono text-slate-700">
                            {question.codeRef}
                          </span>
                        )}
                      </div>
                      {typeof answer?.score === "number" && (
                        <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-bold text-white">
                          {answer.score} / 10
                        </span>
                      )}
                    </div>

                    {question?.text && (
                      <div>
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Interviewer
                        </span>
                        <p className="text-sm text-slate-900 mt-0.5">
                          {question.text}
                        </p>
                      </div>
                    )}

                    {answer ? (
                      <>
                        <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Your Answer
                          </span>
                          <p className="text-sm text-slate-800 whitespace-pre-wrap mt-0.5">
                            {answer.text}
                          </p>
                        </div>

                        {(answer.feedback ||
                          answer.strengths?.length > 0 ||
                          answer.missingPoints?.length > 0) && (
                          <div className="text-xs space-y-1.5 pt-1">
                            {answer.feedback && (
                              <p className="text-slate-700">
                                <span className="font-semibold text-slate-900">
                                  Feedback:{" "}
                                </span>
                                {answer.feedback}
                              </p>
                            )}
                            {answer.strengths?.length > 0 && (
                              <p className="text-emerald-700">
                                <span className="font-semibold">Strengths: </span>
                                {answer.strengths.join("; ")}
                              </p>
                            )}
                            {answer.missingPoints?.length > 0 && (
                              <p className="text-amber-700">
                                <span className="font-semibold">Missed Points: </span>
                                {answer.missingPoints.join("; ")}
                              </p>
                            )}
                          </div>
                        )}
                      </>
                    ) : (
                      <p className="text-xs italic text-slate-400">
                        Not answered before session ended.
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
