import { useEffect, useState } from "react";
import {
  KeyRound,
  User,
  Lock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  Sparkles,
  ShieldCheck,
  ExternalLink,
  Gauge,
} from "lucide-react";
import { api } from "../lib/api.js";
import { useAuthStore } from "../store/authStore.js";

export function SettingsPage() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const refreshUser = useAuthStore((s) => s.refreshUser);

  // GitHub PAT form state
  const [pat, setPat] = useState("");
  const [patSaving, setPatSaving] = useState(false);
  const [patMessage, setPatMessage] = useState("");
  const [patError, setPatError] = useState("");

  // Optional BYO Gemini API key form state
  const [geminiKey, setGeminiKey] = useState("");
  const [geminiSaving, setGeminiSaving] = useState(false);
  const [geminiMessage, setGeminiMessage] = useState("");
  const [geminiError, setGeminiError] = useState("");

  // Password change state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMessage, setPwMessage] = useState("");
  const [pwError, setPwError] = useState("");

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const handleSavePat = async (e) => {
    e.preventDefault();
    setPatError("");
    setPatMessage("");

    if (pat.trim().length < 10) {
      setPatError("Please enter a valid GitHub Personal Access Token.");
      return;
    }

    setPatSaving(true);
    try {
      const data = await api.patch("/api/auth/github-token", { pat: pat.trim() });
      setUser(data.user);
      setPat("");
      setPatMessage("GitHub Personal Access Token encrypted and saved.");
    } catch (err) {
      setPatError(err.message || "Failed to save GitHub PAT.");
    } finally {
      setPatSaving(false);
    }
  };

  const handleDisconnectPat = async () => {
    setPatError("");
    setPatMessage("");
    setPatSaving(true);
    try {
      const data = await api.del("/api/auth/github-token");
      setUser(data.user);
      setPatMessage("GitHub Personal Access Token removed.");
    } catch (err) {
      setPatError(err.message || "Failed to remove GitHub PAT.");
    } finally {
      setPatSaving(false);
    }
  };

  const handleSaveGeminiKey = async (e) => {
    e.preventDefault();
    setGeminiError("");
    setGeminiMessage("");

    if (geminiKey.trim().length < 20) {
      setGeminiError("Please enter a valid Google AI Studio API key.");
      return;
    }

    setGeminiSaving(true);
    try {
      const data = await api.patch("/api/auth/gemini-key", {
        apiKey: geminiKey.trim(),
      });
      setUser(data.user);
      setGeminiKey("");
      setGeminiMessage(
        "Your free Google AI Studio key is encrypted and saved. Shared daily caps are now bypassed."
      );
    } catch (err) {
      setGeminiError(err.message || "Failed to save Gemini API key.");
    } finally {
      setGeminiSaving(false);
    }
  };

  const handleDisconnectGeminiKey = async () => {
    setGeminiError("");
    setGeminiMessage("");
    setGeminiSaving(true);
    try {
      const data = await api.del("/api/auth/gemini-key");
      setUser(data.user);
      setGeminiMessage("Personal Gemini API key removed. Switched back to shared free tier.");
    } catch (err) {
      setGeminiError(err.message || "Failed to remove Gemini API key.");
    } finally {
      setGeminiSaving(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPwError("");
    setPwMessage("");

    if (!currentPassword) {
      setPwError("Current password is required.");
      return;
    }
    if (newPassword.length < 8) {
      setPwError("New password must be at least 8 characters.");
      return;
    }

    setPwSaving(true);
    try {
      const data = await api.patch("/api/auth/password", {
        currentPassword,
        newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setPwMessage(data.message || "Password updated.");
    } catch (err) {
      setPwError(err.message || "Failed to update password.");
    } finally {
      setPwSaving(false);
    }
  };

  const usage = user?.usage || {};
  const limits = usage.limits || {
    maxReposPerDay: 3,
    maxInterviewsPerDay: 3,
    maxAiTurnsPerDay: 30,
    maxSavedRepos: 5,
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Settings</h1>
        <p className="text-sm text-slate-600 mt-1">
          Manage your profile, free-tier quotas, optional personal API keys, and password.
        </p>
      </div>

      {/* Profile Info */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
          <User className="h-4 w-4 text-teal-600" />
          Profile
        </h2>
        <div className="grid sm:grid-cols-2 gap-4 text-sm">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
            <span className="text-xs text-slate-500 block">Name</span>
            <span className="font-medium text-slate-900">{user?.name}</span>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
            <span className="text-xs text-slate-500 block">Email</span>
            <span className="font-medium text-slate-900">{user?.email}</span>
          </div>
        </div>
      </section>

      {/* Free Tier & Privacy Section */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Gauge className="h-4 w-4 text-teal-600" />
              Free Tier &amp; Privacy
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              GitViva runs 100% on free-tier infrastructure ($0/month) with automatic daily shared-quota protection.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium self-start ${
              user?.hasCustomGeminiKey
                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                : "bg-teal-50 text-teal-700 border border-teal-200"
            }`}
          >
            {user?.hasCustomGeminiKey ? "Custom Key Connected" : "Shared Free Tier"}
          </span>
        </div>

        {/* Daily Shared Usage Counters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
            <span className="text-xs text-slate-500 block">Repos Synced Today</span>
            <span className="text-lg font-bold text-slate-900">
              {usage.repoAnalysesToday ?? 0}
              <span className="text-xs font-normal text-slate-500">
                {user?.hasCustomGeminiKey ? " (uncapped)" : ` / ${limits.maxReposPerDay}`}
              </span>
            </span>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
            <span className="text-xs text-slate-500 block">Interviews Started Today</span>
            <span className="text-lg font-bold text-slate-900">
              {usage.interviewsToday ?? 0}
              <span className="text-xs font-normal text-slate-500">
                {user?.hasCustomGeminiKey
                  ? " (uncapped)"
                  : ` / ${limits.maxInterviewsPerDay}`}
              </span>
            </span>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
            <span className="text-xs text-slate-500 block">AI Turns Left Today</span>
            <span className="text-lg font-bold text-teal-700">
              {user?.hasCustomGeminiKey
                ? "Unlimited"
                : Math.max(0, limits.maxAiTurnsPerDay - (usage.aiTurnsToday ?? 0))}
              {!user?.hasCustomGeminiKey && (
                <span className="text-xs font-normal text-slate-500">
                  {` / ${limits.maxAiTurnsPerDay}`}
                </span>
              )}
            </span>
          </div>
        </div>

        {/* Optional BYO Free Gemini Key */}
        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-teal-600" />
                Your Free Google AI Studio API Key (Optional)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Encrypted with AES-256-GCM at rest, never logged, and bypasses shared daily caps.
              </p>
            </div>
            <a
              href="https://aistudio.google.com/app/apikey"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
            >
              <span>Get a free AI Studio key</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          {geminiMessage && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-sm text-emerald-700">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{geminiMessage}</span>
            </div>
          )}
          {geminiError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-center gap-2 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{geminiError}</span>
            </div>
          )}

          <form onSubmit={handleSaveGeminiKey} className="flex flex-col sm:flex-row gap-3">
            <input
              type="password"
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
              placeholder={
                user?.hasCustomGeminiKey
                  ? "Enter a new AI Studio key to replace your saved key"
                  : "AIza..."
              }
              className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
            />
            <button
              type="submit"
              disabled={geminiSaving}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60 transition-colors"
            >
              {geminiSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{user?.hasCustomGeminiKey ? "Update Key" : "Save Free Key"}</span>
            </button>
            {user?.hasCustomGeminiKey && (
              <button
                type="button"
                disabled={geminiSaving}
                onClick={handleDisconnectGeminiKey}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-sm font-medium text-red-700 hover:bg-red-100 disabled:opacity-60 transition-colors"
              >
                <Trash2 className="h-4 w-4" />
                <span>Remove</span>
              </button>
            )}
          </form>
        </div>

        {/* Privacy Notice */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start gap-2.5 text-xs text-slate-600 leading-relaxed">
          <ShieldCheck className="h-4 w-4 text-teal-600 shrink-0 mt-0.5" />
          <p>
            <strong>Privacy Notice:</strong> Under the Google Gemini API Free Tier, prompts and repository excerpts may be used by Google to improve its products. Avoid submitting secrets, credentials, or sensitive proprietary code. GitViva automatically strips common API keys, tokens, and <code className="font-mono">.env</code> files before sending snippets to Gemini.
          </p>
        </div>
      </section>

      {/* Optional GitHub PAT */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-teal-600" />
              GitHub Personal Access Token (Optional)
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Encrypted with AES-256-GCM. Unlocks private repositories and raises your GitHub REST limit from 60 req/hr to 5,000 req/hr free.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium self-start ${
              user?.hasGithubPat
                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            {user?.hasGithubPat
              ? `Connected${user.githubUsername ? ` (@${user.githubUsername})` : ""}`
              : "Not Connected"}
          </span>
        </div>

        {patMessage && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-sm text-emerald-700">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{patMessage}</span>
          </div>
        )}
        {patError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-center gap-2 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{patError}</span>
          </div>
        )}

        <form onSubmit={handleSavePat} className="flex flex-col sm:flex-row gap-3">
          <input
            type="password"
            value={pat}
            onChange={(e) => setPat(e.target.value)}
            placeholder={
              user?.hasGithubPat
                ? "Enter new PAT to replace existing token"
                : "ghp_... or github_pat_..."
            }
            className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
          />
          <button
            type="submit"
            disabled={patSaving}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60 transition-colors"
          >
            {patSaving && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{user?.hasGithubPat ? "Update PAT" : "Save PAT"}</span>
          </button>
          {user?.hasGithubPat && (
            <button
              type="button"
              disabled={patSaving}
              onClick={handleDisconnectPat}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-sm font-medium text-red-700 hover:bg-red-100 disabled:opacity-60 transition-colors"
            >
              <Trash2 className="h-4 w-4" />
              <span>Disconnect</span>
            </button>
          )}
        </form>
      </section>

      {/* Change Password */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
          <Lock className="h-4 w-4 text-teal-600" />
          Change Password
        </h2>

        {pwMessage && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-sm text-emerald-700">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{pwMessage}</span>
          </div>
        )}
        {pwError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-center gap-2 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{pwError}</span>
          </div>
        )}

        <form onSubmit={handlePasswordChange} className="space-y-4 max-w-md">
          <div>
            <label
              htmlFor="current-password"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Current password
            </label>
            <input
              id="current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
            />
          </div>

          <div>
            <label
              htmlFor="new-password"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              New password
            </label>
            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
            />
          </div>

          <button
            type="submit"
            disabled={pwSaving}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors"
          >
            {pwSaving && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{pwSaving ? "Updating..." : "Update Password"}</span>
          </button>
        </form>
      </section>
    </div>
  );
}
