import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  GitBranch,
  GitCommit,
  Plus,
  Loader2,
  AlertCircle,
  ArrowRight,
  Lock,
  Globe,
  Trash2,
  FolderGit2,
  Mic,
  Search,
} from "lucide-react";
import { api } from "../lib/api.js";
import { useAuthStore } from "../store/authStore.js";
import { InterviewSetupModal } from "../components/InterviewSetupModal.jsx";

export function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const refreshUser = useAuthStore((s) => s.refreshUser);

  const [repos, setRepos] = useState([]);
  const [loadingRepos, setLoadingRepos] = useState(true);
  const [repoUrl, setRepoUrl] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [errorHasSettingsLink, setErrorHasSettingsLink] = useState(false);

  // Optional GitHub PAT repository picker
  const [pickerOpen, setPickerOpen] = useState(false);
  const [githubList, setGithubList] = useState([]);
  const [loadingGithubList, setLoadingGithubList] = useState(false);
  const [pickerFilter, setPickerFilter] = useState("");

  // Interview setup modal target repository
  const [selectedInterviewRepo, setSelectedInterviewRepo] = useState(null);

  const loadSyncedRepos = async () => {
    setLoadingRepos(true);
    try {
      const data = await api.get("/api/repos");
      setRepos(data.repos || []);
    } catch (err) {
      setError(err.message || "Failed to load repositories.");
    } finally {
      setLoadingRepos(false);
    }
  };

  useEffect(() => {
    loadSyncedRepos();
  }, []);

  const analyzeRepository = async (targetUrl) => {
    setError("");
    setNotice("");
    setErrorHasSettingsLink(false);
    const trimmed = targetUrl.trim();
    if (!trimmed) {
      setError("Please enter a GitHub repository URL.");
      return;
    }

    setAnalyzing(true);
    try {
      const data = await api.post("/api/repos/analyze", { repoUrl: trimmed });
      setRepos((prev) => {
        const filtered = prev.filter((r) => r._id !== data.repo._id);
        return [data.repo, ...filtered];
      });
      if (data.cached) {
        setNotice(
          `${data.repo.fullName} is already synced—loaded cached digest without consuming GitHub/Gemini quota. Open Inspect Digest to force a re-sync.`
        );
      }
      setRepoUrl("");
      setPickerOpen(false);
      refreshUser();
    } catch (err) {
      setError(err.message || "Repository analysis failed.");
      if (
        err?.status === 429 ||
        err?.status === 403 ||
        err?.code === "QUOTA_EXHAUSTED" ||
        err?.code === "RATE_LIMITED"
      ) {
        setErrorHasSettingsLink(true);
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAnalyzeSubmit = (e) => {
    e.preventDefault();
    analyzeRepository(repoUrl);
  };

  const handleOpenPicker = async () => {
    setPickerOpen((prev) => !prev);
    if (!pickerOpen && githubList.length === 0) {
      setLoadingGithubList(true);
      setError("");
      try {
        const data = await api.get("/api/repos/github-list");
        setGithubList(data.repos || []);
      } catch (err) {
        setError(err.message || "Could not load your GitHub repositories.");
        setPickerOpen(false);
      } finally {
        setLoadingGithubList(false);
      }
    }
  };

  const handleDeleteRepo = async (repo) => {
    const confirmed = window.confirm(
      `Remove ${repo.fullName}? This will also permanently delete its past mock interviews and performance reports.`
    );
    if (!confirmed) return;

    setError("");
    setNotice("");
    try {
      await api.del(`/api/repos/${repo._id}`);
      setRepos((prev) => prev.filter((r) => r._id !== repo._id));
    } catch (err) {
      setError(err.message || "Failed to delete repository.");
    }
  };

  const filteredGithubList = githubList.filter((item) =>
    item.fullName.toLowerCase().includes(pickerFilter.toLowerCase())
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Your Repositories
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Sync any GitHub project to generate an architecture digest and recent commit profile.
          </p>
          <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-slate-500">
            <span className="rounded-full bg-white border border-slate-200 px-2.5 py-0.5">
              Saved: {repos.length} / {user?.usage?.limits?.maxSavedRepos ?? 5}
            </span>
            {!user?.hasCustomGeminiKey && (
              <span className="rounded-full bg-white border border-slate-200 px-2.5 py-0.5">
                Daily analyses: {user?.usage?.repoAnalysesToday ?? 0} /{" "}
                {user?.usage?.limits?.maxReposPerDay ?? 3}
              </span>
            )}
          </div>
        </div>

        {user?.hasGithubPat ? (
          <button
            type="button"
            onClick={handleOpenPicker}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors self-start"
          >
            <FolderGit2 className="h-4 w-4 text-teal-600" />
            <span>{pickerOpen ? "Hide GitHub Picker" : "Pick from GitHub"}</span>
          </button>
        ) : (
          <Link
            to="/settings"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 hover:border-teal-300 hover:text-teal-700 transition-colors self-start"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>Connect GitHub PAT for private repos</span>
          </Link>
        )}
      </div>

      {/* Repo Submission Form */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm">
        <form onSubmit={handleAnalyzeSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <GitBranch className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="url"
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
              placeholder="https://github.com/owner/repository"
              disabled={analyzing}
              className="w-full rounded-lg border border-slate-300 bg-white pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 disabled:bg-slate-50"
            />
          </div>
          <button
            type="submit"
            disabled={analyzing}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60 transition-colors shrink-0"
          >
            {analyzing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Ingesting & Digesting...</span>
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                <span>Analyze Repository</span>
              </>
            )}
          </button>
        </form>

        {notice && (
          <div className="mt-4 p-3.5 rounded-lg bg-teal-50 border border-teal-200 text-sm text-teal-800">
            {notice}
          </div>
        )}

        {error && (
          <div className="mt-4 p-3.5 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <span>{error}</span>
              {errorHasSettingsLink && (
                <Link
                  to="/settings"
                  className="ml-2 font-semibold underline hover:text-red-900"
                >
                  Open Settings
                </Link>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Optional PAT Repo Drawer */}
      {pickerOpen && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Connected GitHub Repositories
              </h2>
              <p className="text-xs text-slate-500">
                Select a public or private repository to ingest into GitViva.
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={pickerFilter}
                onChange={(e) => setPickerFilter(e.target.value)}
                placeholder="Filter repositories..."
                className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-xs focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          {loadingGithubList ? (
            <div className="py-8 flex justify-center text-slate-500 text-sm items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
              <span>Fetching repositories from GitHub...</span>
            </div>
          ) : filteredGithubList.length === 0 ? (
            <p className="text-sm text-slate-500 py-4 text-center">
              No matching repositories found.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 max-h-80 overflow-y-auto pr-1">
              {filteredGithubList.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-xl border border-slate-200 hover:border-teal-300 transition-colors flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-900 truncate">
                        {item.fullName}
                      </span>
                      <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 capitalize">
                        {item.visibility}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {item.description || item.language || "No description"}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={analyzing}
                    onClick={() => analyzeRepository(item.repoUrl)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-teal-700 disabled:opacity-50 shrink-0 transition-colors"
                  >
                    Sync
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Synced Repos List */}
      {loadingRepos ? (
        <div className="py-16 flex items-center justify-center gap-2.5 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
          <span>Loading your synced repositories...</span>
        </div>
      ) : repos.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-12 text-center">
          <FolderGit2 className="h-10 w-10 text-slate-400 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-slate-900">
            No repositories synced yet
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto mt-1">
            Paste any public GitHub URL above (e.g., an Express API or React app) to inspect its architecture and commit diffs.
          </p>
        </div>
      ) : (
        <div className="grid gap-4">
          {repos.map((repo) => (
            <article
              key={repo._id}
              className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm hover:border-slate-300 transition-all"
            >
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div className="space-y-2.5 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Link
                      to={`/repos/${repo._id}`}
                      className="text-lg font-semibold text-slate-900 hover:text-teal-700 transition-colors truncate"
                    >
                      {repo.fullName}
                    </Link>
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 capitalize">
                      {repo.visibility === "private" ? (
                        <Lock className="h-3 w-3 text-amber-600" />
                      ) : (
                        <Globe className="h-3 w-3 text-slate-500" />
                      )}
                      {repo.visibility}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-700">
                      <GitCommit className="h-3 w-3" />
                      {repo.recentCommits?.length || 0} commits synced
                    </span>
                  </div>

                  <p className="text-sm text-slate-600 leading-relaxed line-clamp-2">
                    {repo.repoDigest?.architectureSummary || repo.description}
                  </p>

                  {repo.techStack?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {repo.techStack.slice(0, 8).map((tech) => (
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

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Link
                    to={`/repos/${repo._id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <span>Inspect Digest</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>

                  <button
                    type="button"
                    onClick={() => setSelectedInterviewRepo(repo)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-700 transition-colors"
                  >
                    <Mic className="h-3.5 w-3.5" />
                    <span>Start Mock Interview</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDeleteRepo(repo)}
                    className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                    aria-label={`Remove ${repo.fullName}`}
                    title="Remove repository"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <InterviewSetupModal
        repo={selectedInterviewRepo}
        onClose={() => setSelectedInterviewRepo(null)}
      />
    </div>
  );
}
