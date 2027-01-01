import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Mic, MessageSquare, X, Loader2, AlertCircle, Sparkles } from "lucide-react";
import { api } from "../lib/api.js";
import { useAuthStore } from "../store/authStore.js";

const FOCUS_OPTIONS = [
  "Architecture",
  "Commit Justification",
  "Security",
  "Scalability",
  "Code Quality",
];

const DIFFICULTY_OPTIONS = [
  { value: "junior", label: "Junior", desc: "7 questions • Core logic & flow" },
  { value: "mid", label: "Mid-Level", desc: "8 questions • Design & trade-offs" },
  { value: "senior", label: "Senior", desc: "9 questions • Scale, security & commits" },
];

export function InterviewSetupModal({ repo, onClose }) {
  const navigate = useNavigate();
  const refreshUser = useAuthStore((s) => s.refreshUser);
  const [mode, setMode] = useState("voice");
  const [difficulty, setDifficulty] = useState("mid");
  const [focusAreas, setFocusAreas] = useState(["Architecture", "Commit Justification"]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [isQuotaError, setIsQuotaError] = useState(false);

  if (!repo) return null;

  const toggleFocus = (area) => {
    setFocusAreas((prev) => {
      if (prev.includes(area)) {
        return prev.length > 1 ? prev.filter((item) => item !== area) : prev;
      }
      return [...prev, area];
    });
  };

  const handleStart = async (e) => {
    e.preventDefault();
    setError("");
    setIsQuotaError(false);
    setSubmitting(true);
    try {
      const data = await api.post("/api/interviews/start", {
        repoId: repo._id,
        mode,
        difficulty,
        focusAreas,
      });
      refreshUser();
      onClose();
      navigate(`/interview/${data.interview._id}`);
    } catch (err) {
      setError(err.message || "Could not start interview session.");
      if (err?.status === 429 || err?.code === "QUOTA_EXHAUSTED") {
        setIsQuotaError(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 shadow-xl space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-teal-700">
              <Sparkles className="h-3.5 w-3.5" />
              Configure Viva Session
            </span>
            <h2 className="text-lg font-bold text-slate-900 mt-1">
              {repo.fullName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <span>{error}</span>
              {isQuotaError && (
                <Link
                  to="/settings"
                  onClick={onClose}
                  className="ml-2 font-semibold underline hover:text-red-900"
                >
                  Configure Free Key
                </Link>
              )}
            </div>
          </div>
        )}

        <form onSubmit={handleStart} className="space-y-5">
          {/* Mode */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Interview Mode
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setMode("voice")}
                className={`p-3 rounded-xl border text-left transition-all flex items-start gap-2.5 ${
                  mode === "voice"
                    ? "border-teal-600 bg-teal-50/70 text-teal-900"
                    : "border-slate-200 hover:border-slate-300 text-slate-700"
                }`}
              >
                <Mic className="h-4 w-4 mt-0.5 text-teal-600 shrink-0" />
                <div>
                  <span className="text-sm font-semibold block">Voice + Text</span>
                  <span className="text-[11px] text-slate-500">Speak or type replies</span>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setMode("text")}
                className={`p-3 rounded-xl border text-left transition-all flex items-start gap-2.5 ${
                  mode === "text"
                    ? "border-teal-600 bg-teal-50/70 text-teal-900"
                    : "border-slate-200 hover:border-slate-300 text-slate-700"
                }`}
              >
                <MessageSquare className="h-4 w-4 mt-0.5 text-teal-600 shrink-0" />
                <div>
                  <span className="text-sm font-semibold block">Text Only</span>
                  <span className="text-[11px] text-slate-500">Silent chat viva</span>
                </div>
              </button>
            </div>
          </div>

          {/* Difficulty */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Difficulty
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              {DIFFICULTY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDifficulty(opt.value)}
                  className={`p-2.5 rounded-xl border text-left transition-all ${
                    difficulty === opt.value
                      ? "border-teal-600 bg-teal-50/70 text-teal-900"
                      : "border-slate-200 hover:border-slate-300 text-slate-700"
                  }`}
                >
                  <span className="text-sm font-semibold block">{opt.label}</span>
                  <span className="text-[11px] text-slate-500 leading-tight block mt-0.5">
                    {opt.desc}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Focus Areas */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Focus Areas
            </label>
            <div className="flex flex-wrap gap-2">
              {FOCUS_OPTIONS.map((area) => {
                const active = focusAreas.includes(area);
                return (
                  <button
                    key={area}
                    type="button"
                    onClick={() => toggleFocus(area)}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium border transition-colors ${
                      active
                        ? "bg-teal-600 text-white border-teal-600"
                        : "bg-white text-slate-600 border-slate-300 hover:border-slate-400"
                    }`}
                  >
                    {area}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-60 transition-colors"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{submitting ? "Preparing Opening Question..." : "Begin Interview"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
