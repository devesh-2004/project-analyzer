import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileCode2,
  GitBranch,
  GitCommit,
  Layers,
  Loader2,
  RefreshCw,
  AlertCircle,
  Sparkles,
  Mic,
} from "lucide-react";
import { api } from "../lib/api.js";
import { useAuthStore } from "../store/authStore.js";
import { InterviewSetupModal } from "../components/InterviewSetupModal.jsx";

export function RepoDetailPage() {
  const { id } = useParams();
  const refreshUser = useAuthStore((s) => s.refreshUser);
  const [repo, setRepo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
  const [expandedShas, setExpandedShas] = useState({});
  const [setupOpen, setSetupOpen] = useState(false);

  useEffect(() => {
    let active = true;
    async function fetchRepo() {
      setLoading(true);
      setError("");
      try {
        const data = await api.get(`/api/repos/${id}`);
        if (active) setRepo(data.repo);
      } catch (err) {
        if (active) setError(err.message || "Repository could not be loaded.");
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchRepo();
    return () => {
      active = false;
    };
  }, [id]);

  const handleResync = async () => {
    if (!repo?.repoUrl) return;
    setSyncing(true);
    setError("");
    try {
      const data = await api.post("/api/repos/analyze", {
        repoUrl: repo.repoUrl,
        force: true,
      });
      setRepo(data.repo);
      refreshUser();
    } catch (err) {
      setError(err.message || "Failed to re-sync repository.");
    } finally {
      setSyncing(false);
    }
  };

  const toggleCommit = (sha) => {
    setExpandedShas((prev) => ({ ...prev, [sha]: !prev[sha] }));
  };

  if (loading) {
    return (
      <div className="py-20 flex items-center justify-center gap-2.5 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
        <span>Loading repository digest...</span>
      </div>
    );
  }

  if (error && !repo) {
    return (
      <div className="space-y-4">
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Dashboard
        </Link>
        <div className="p-5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      </div>
    );
  }

  const digest = repo.repoDigest || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Dashboard
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              {repo.fullName}
            </h1>
            <a
              href={repo.repoUrl}
              target="_blank"
              rel="noreferrer"
              className="text-slate-400 hover:text-teal-700"
              title="Open on GitHub"
            >
              <ExternalLink className="h-4 w-4" />
            </a>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-mono text-slate-700">
              <GitBranch className="h-3 w-3" />
              {repo.defaultBranch}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            onClick={handleResync}
            disabled={syncing}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            <span>{syncing ? "Re-syncing..." : "Re-sync Repo"}</span>
          </button>
          <button
            type="button"
            onClick={() => setSetupOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 transition-colors"
          >
            <Mic className="h-3.5 w-3.5" />
            <span>Start Mock Interview</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Architecture & README Summary */}
      <div className="grid gap-6 md:grid-cols-2">
        <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Layers className="h-4 w-4 text-teal-600" />
            Architecture Summary
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            {digest.architectureSummary || "No architecture summary available."}
          </p>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-teal-600" />
            README & Purpose
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            {digest.readmeSummary || repo.description || "No README summary available."}
          </p>
        </section>
      </div>

      {/* Tech Stack, Entry Points, Focus Topics */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm grid gap-6 md:grid-cols-3">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
            Tech Stack
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {(repo.techStack || []).map((tech) => (
              <span
                key={tech}
                className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-mono text-slate-700"
              >
                {tech}
              </span>
            ))}
          </div>
        </div>

        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
            Entry Points
          </h3>
          <ul className="space-y-1.5">
            {(digest.entryPoints || []).map((ep) => (
              <li key={ep} className="text-xs font-mono text-slate-700 bg-slate-50 px-2.5 py-1 rounded border border-slate-200/70">
                {ep}
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
            Viva Focus Topics
          </h3>
          <ul className="space-y-1.5">
            {(digest.interviewFocusTopics || []).map((topic) => (
              <li key={topic} className="text-xs text-slate-700 flex items-start gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-teal-600 mt-1.5 shrink-0" />
                <span>{topic}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Key Modules */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
        <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
          <FileCode2 className="h-4 w-4 text-teal-600" />
          Key Modules ({digest.keyModules?.length || 0})
        </h2>
        <div className="divide-y divide-slate-100">
          {(digest.keyModules || []).map((mod) => (
            <div key={mod.path} className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-baseline gap-2 sm:gap-4">
              <span className="font-mono text-xs font-medium text-teal-700 bg-teal-50 px-2 py-0.5 rounded shrink-0">
                {mod.path}
              </span>
              <span className="text-sm text-slate-600">{mod.purpose}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Recent Commits */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
        <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
          <GitCommit className="h-4 w-4 text-teal-600" />
          Recent Commits ({repo.recentCommits?.length || 0})
        </h2>

        {!repo.recentCommits || repo.recentCommits.length === 0 ? (
          <p className="text-sm text-slate-500">No commits found on default branch.</p>
        ) : (
          <div className="space-y-2.5">
            {repo.recentCommits.map((commit) => {
              const isOpen = Boolean(expandedShas[commit.sha]);
              return (
                <div
                  key={commit.sha}
                  className="border border-slate-200 rounded-xl overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => toggleCommit(commit.sha)}
                    className="w-full px-4 py-3 text-left flex items-start justify-between gap-4 hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4 text-slate-400 mt-0.5 shrink-0" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-slate-400 mt-0.5 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 break-words">
                          {commit.message}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {commit.author}
                          {commit.date
                            ? ` • ${new Date(commit.date).toLocaleDateString()}`
                            : ""}
                          {commit.filesChanged?.length
                            ? ` • ${commit.filesChanged.length} file(s)`
                            : ""}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded shrink-0">
                      {commit.sha.slice(0, 7)}
                    </span>
                  </button>

                  {isOpen && (
                    <div className="px-4 pb-4 pt-2 border-t border-slate-100 bg-slate-50 space-y-3">
                      {commit.filesChanged?.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {commit.filesChanged.map((f) => (
                            <span
                              key={f}
                              className="text-[11px] font-mono bg-white border border-slate-200 px-2 py-0.5 rounded text-slate-700"
                            >
                              {f}
                            </span>
                          ))}
                        </div>
                      )}
                      {commit.patchSummary ? (
                        <pre className="text-xs font-mono bg-slate-900 text-slate-100 p-3.5 rounded-lg overflow-x-auto leading-relaxed">
                          {commit.patchSummary}
                        </pre>
                      ) : (
                        <p className="text-xs text-slate-500">
                          No patch diff available for this commit.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
      <InterviewSetupModal
        repo={setupOpen ? repo : null}
        onClose={() => setSetupOpen(false)}
      />
    </div>
  );
}
