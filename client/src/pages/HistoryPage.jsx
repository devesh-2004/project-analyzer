import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  FileBarChart2,
  Filter,
  GitBranch,
  History,
  Loader2,
  Mic,
  MessageSquare,
  Play,
  TrendingUp,
} from "lucide-react";
import { api } from "../lib/api.js";

function formatDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function getScoreBadgeClasses(score) {
  if (score >= 80) return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (score >= 65) return "bg-teal-50 text-teal-700 border-teal-200";
  if (score >= 50) return "bg-amber-50 text-amber-700 border-amber-200";
  return "bg-rose-50 text-rose-700 border-rose-200";
}

function ScoreTrendCard({ repoName, attempts }) {
  const ordered = [...attempts].sort(
    (a, b) =>
      new Date(a.completedAt || a.startedAt).getTime() -
      new Date(b.completedAt || b.startedAt).getTime()
  );

  const firstScore = ordered[0].overallScore;
  const lastScore = ordered[ordered.length - 1].overallScore;
  const delta = lastScore - firstScore;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-teal-600" />
            <span>{repoName}</span>
          </h3>
          <p className="text-xs text-slate-500">
            {ordered.length} scored mock interviews
          </p>
        </div>
        <span
          className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
            delta > 0
              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
              : delta < 0
              ? "bg-rose-50 text-rose-700 border-rose-200"
              : "bg-slate-100 text-slate-700 border-slate-200"
          }`}
        >
          {delta > 0 ? `+${delta}` : delta} pts overall
        </span>
      </div>

      <div className="flex items-end gap-3 h-28 pt-2">
        {ordered.map((item, idx) => {
          const score = Math.max(0, Math.min(100, Number(item.overallScore) || 0));
          return (
            <Link
              key={item._id}
              to={`/reports/${item._id}`}
              className="flex-1 flex flex-col items-center gap-1.5 group min-w-0"
              title={`Attempt #${idx + 1}: ${score}/100 (${item.readinessBadge || ""})`}
            >
              <span className="text-xs font-bold text-slate-800 group-hover:text-teal-700">
                {score}
              </span>
              <div className="w-full max-w-[44px] h-16 bg-slate-100 rounded-lg flex items-end overflow-hidden border border-slate-200/70">
                <div
                  className="w-full bg-teal-600 group-hover:bg-teal-700 transition-colors rounded-t"
                  style={{ height: `${Math.max(8, score)}%` }}
                />
              </div>
              <span className="text-[11px] text-slate-500 truncate">
                #{idx + 1}
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function HistoryPage() {
  const [interviews, setInterviews] = useState([]);
  const [repos, setRepos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [repoFilter, setRepoFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  useEffect(() => {
    let active = true;
    async function loadHistory() {
      setLoading(true);
      setError("");
      try {
        const [interviewsRes, reposRes] = await Promise.all([
          api.get("/api/interviews"),
          api.get("/api/repos"),
        ]);
        if (!active) return;
        setInterviews(interviewsRes.interviews || []);
        setRepos(reposRes.repos || []);
      } catch (err) {
        if (active) setError(err.message || "Failed to load interview history.");
      } finally {
        if (active) setLoading(false);
      }
    }
    loadHistory();
    return () => {
      active = false;
    };
  }, []);

  const repoOptions = useMemo(() => {
    const map = new Map();
    for (const r of repos) {
      map.set(String(r._id), r.fullName);
    }
    for (const item of interviews) {
      if (item.repoId && item.repo?.fullName) {
        map.set(String(item.repoId), item.repo.fullName);
      }
    }
    return [...map.entries()].map(([id, fullName]) => ({ id, fullName }));
  }, [repos, interviews]);

  const filteredInterviews = useMemo(() => {
    return interviews.filter((item) => {
      if (repoFilter !== "all" && String(item.repoId) !== repoFilter) {
        return false;
      }
      if (statusFilter !== "all" && item.status !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [interviews, repoFilter, statusFilter]);

  const trendGroups = useMemo(() => {
    const grouped = new Map();
    for (const item of interviews) {
      if (
        item.status !== "completed" ||
        typeof item.overallScore !== "number" ||
        !item.repoId
      ) {
        continue;
      }
      const id = String(item.repoId);
      if (repoFilter !== "all" && id !== repoFilter) {
        continue;
      }
      const existing = grouped.get(id) || {
        repoId: id,
        repoName: item.repo?.fullName || "Repository",
        attempts: [],
      };
      existing.attempts.push(item);
      grouped.set(id, existing);
    }

    return [...grouped.values()].filter((g) => g.attempts.length >= 2);
  }, [interviews, repoFilter]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Interview History
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Review past mock interviews, resume unfinished sessions, and track score trends per repository.
          </p>
        </div>

        <Link
          to="/dashboard"
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 transition-colors self-start"
        >
          <GitBranch className="h-4 w-4" />
          <span>New Mock Interview</span>
        </Link>
      </div>

      {/* Filters */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
          <Filter className="h-3.5 w-3.5 text-teal-600" />
          <span>Filter</span>
        </div>

        <select
          value={repoFilter}
          onChange={(e) => setRepoFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-teal-600 focus:outline-none"
          aria-label="Filter by repository"
        >
          <option value="all">All Repositories</option>
          {repoOptions.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.fullName}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-teal-600 focus:outline-none"
          aria-label="Filter by status"
        >
          <option value="all">All Statuses</option>
          <option value="completed">Completed</option>
          <option value="in_progress">In Progress</option>
        </select>
      </section>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Visual Score Trends for repos with 2+ scored attempts */}
      {!loading && trendGroups.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
            Score Trends
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            {trendGroups.map((group) => (
              <ScoreTrendCard
                key={group.repoId}
                repoName={group.repoName}
                attempts={group.attempts}
              />
            ))}
          </div>
        </section>
      )}

      {/* Interviews List */}
      {loading ? (
        <div className="py-16 flex items-center justify-center gap-2.5 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
          <span>Loading interview history...</span>
        </div>
      ) : filteredInterviews.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-12 text-center space-y-3">
          <History className="h-10 w-10 text-slate-400 mx-auto" />
          <h2 className="text-base font-semibold text-slate-900">
            {interviews.length === 0
              ? "No mock interviews yet"
              : "No interviews match your filter"}
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            {interviews.length === 0
              ? "Sync a GitHub repository from the Dashboard and launch your first AI codebase viva."
              : "Try clearing the repository or status filter above."}
          </p>
          {interviews.length === 0 && (
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
            >
              Go to Dashboard
              <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-5">Repository</th>
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4">Setup</th>
                  <th className="py-3.5 px-4">Score / Status</th>
                  <th className="py-3.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredInterviews.map((item) => {
                  const hasScore = typeof item.overallScore === "number";
                  const repoName = item.repo?.fullName || "Deleted Repository";
                  return (
                    <tr key={item._id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-4 px-5">
                        {item.repo?._id ? (
                          <Link
                            to={`/repos/${item.repo._id}`}
                            className="font-semibold text-slate-900 hover:text-teal-700"
                          >
                            {repoName}
                          </Link>
                        ) : (
                          <span className="font-semibold text-slate-500">{repoName}</span>
                        )}
                        <span className="block text-xs text-slate-500 mt-0.5">
                          {item.candidateTurnCount || 0} answers recorded
                        </span>
                      </td>

                      <td className="py-4 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {formatDate(item.startedAt)}
                      </td>

                      <td className="py-4 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 capitalize">
                            {item.mode === "voice" ? (
                              <Mic className="h-3 w-3 text-teal-600" />
                            ) : (
                              <MessageSquare className="h-3 w-3 text-slate-500" />
                            )}
                            {item.mode}
                          </span>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 capitalize">
                            {item.difficulty}
                          </span>
                        </div>
                      </td>

                      <td className="py-4 px-4">
                        {hasScore ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${getScoreBadgeClasses(
                                item.overallScore
                              )}`}
                            >
                              {item.overallScore} / 100
                            </span>
                            {item.readinessBadge && (
                              <span className="text-xs text-slate-600">
                                {item.readinessBadge}
                              </span>
                            )}
                          </div>
                        ) : item.status === "completed" ? (
                          <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                            Completed • Report pending
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-medium text-amber-700">
                            In Progress (Q{item.currentQuestionIndex || 1}/
                            {item.targetQuestionCount || 8})
                          </span>
                        )}
                      </td>

                      <td className="py-4 px-5 text-right whitespace-nowrap">
                        {item.status === "in_progress" ? (
                          <Link
                            to={`/interview/${item._id}`}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 transition-colors"
                          >
                            <Play className="h-3 w-3" />
                            <span>Resume</span>
                          </Link>
                        ) : (
                          <Link
                            to={`/reports/${item._id}`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                          >
                            <FileBarChart2 className="h-3.5 w-3.5 text-teal-600" />
                            <span>View Report</span>
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
