import { useState } from "react";
import { FileCode2, GitCommit, ExternalLink, Layers } from "lucide-react";

function findMatchingCommit(commits = [], codeRef = "") {
  if (!codeRef || !Array.isArray(commits)) return null;
  const normalized = String(codeRef).trim().toLowerCase();
  if (normalized.length < 6) return null;
  return (
    commits.find((c) => {
      const sha = String(c.sha || "").toLowerCase();
      return (
        sha === normalized ||
        sha.startsWith(normalized) ||
        normalized.includes(sha.slice(0, 7))
      );
    }) || null
  );
}

function renderStyledCode(text) {
  const lines = String(text || "").split("\n");
  return (
    <pre className="text-xs font-mono bg-slate-950 text-slate-100 rounded-xl p-4 overflow-x-auto leading-relaxed">
      {lines.map((line, idx) => {
        let lineClass = "text-slate-200";
        if (line.startsWith("+") && !line.startsWith("+++")) {
          lineClass = "text-emerald-300 bg-emerald-950/50 block -mx-4 px-4";
        } else if (line.startsWith("-") && !line.startsWith("---")) {
          lineClass = "text-rose-300 bg-rose-950/50 block -mx-4 px-4";
        } else if (line.startsWith("@@") || line.startsWith("--- ")) {
          lineClass = "text-teal-300 block";
        }
        return (
          <span key={idx} className={lineClass}>
            {line}
            {"\n"}
          </span>
        );
      })}
    </pre>
  );
}

export function CodeContextPanel({ repo, currentQuestion }) {
  const [view, setView] = useState("active");
  const commits = repo?.recentCommits || [];
  const codeRef = currentQuestion?.codeRef || "";
  const codeExcerpt = currentQuestion?.codeExcerpt || "";
  const matchedCommit = findMatchingCommit(commits, codeRef);

  return (
    <aside className="bg-white border border-slate-200 rounded-2xl shadow-sm flex flex-col h-full min-h-[420px] lg:max-h-[calc(100vh-8rem)] overflow-hidden">
      {/* Header tabs */}
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/70">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setView("active")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              view === "active"
                ? "bg-white text-slate-900 shadow-sm border border-slate-200"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Active Reference
          </button>
          <button
            type="button"
            onClick={() => setView("commits")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              view === "commits"
                ? "bg-white text-slate-900 shadow-sm border border-slate-200"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Commits ({commits.length})
          </button>
        </div>

        {repo?.repoUrl && (
          <a
            href={repo.repoUrl}
            target="_blank"
            rel="noreferrer"
            className="text-xs text-slate-500 hover:text-teal-700 inline-flex items-center gap-1"
          >
            <span className="hidden sm:inline">GitHub</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
        {view === "active" ? (
          <>
            {matchedCommit ? (
              <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200/80 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                    <GitCommit className="h-3.5 w-3.5" />
                    Commit Justification Target
                  </span>
                  <span className="font-mono text-xs bg-white border border-amber-200 px-2 py-0.5 rounded text-amber-900">
                    {matchedCommit.sha.slice(0, 7)}
                  </span>
                </div>
                <p className="text-sm font-medium text-slate-900">
                  {matchedCommit.message}
                </p>
                <p className="text-xs text-slate-600">
                  {matchedCommit.author}
                  {matchedCommit.date
                    ? ` • ${new Date(matchedCommit.date).toLocaleDateString()}`
                    : ""}
                </p>
                {matchedCommit.filesChanged?.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {matchedCommit.filesChanged.map((file) => (
                      <span
                        key={file}
                        className="font-mono text-[11px] bg-white border border-amber-200/70 px-1.5 py-0.5 rounded text-slate-700"
                      >
                        {file}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ) : codeRef ? (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2">
                <FileCode2 className="h-4 w-4 text-teal-600 shrink-0" />
                <span className="font-mono text-xs text-slate-800 break-all">
                  {codeRef}
                </span>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2 text-xs text-slate-500">
                <Layers className="h-4 w-4 text-slate-400" />
                <span>Architecture context for {repo?.fullName}</span>
              </div>
            )}

            {codeExcerpt ? (
              renderStyledCode(codeExcerpt)
            ) : matchedCommit?.patchSummary ? (
              renderStyledCode(matchedCommit.patchSummary)
            ) : (
              <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-xs text-slate-500 text-center">
                No code excerpt attached to this prompt.
              </div>
            )}

            {repo?.repoDigest?.architectureSummary && (
              <div className="pt-2 border-t border-slate-100 space-y-1.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Architecture Context
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {repo.repoDigest.architectureSummary}
                </p>
              </div>
            )}
          </>
        ) : (
          <div className="space-y-3">
            {commits.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">
                No synced commits available.
              </p>
            ) : (
              commits.map((c) => (
                <div
                  key={c.sha}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50/50 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-medium text-slate-900">{c.message}</p>
                    <span className="font-mono text-[11px] bg-white border border-slate-200 px-1.5 py-0.5 rounded text-slate-600 shrink-0">
                      {c.sha.slice(0, 7)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {c.author}
                    {c.date ? ` • ${new Date(c.date).toLocaleDateString()}` : ""}
                  </p>
                  {c.patchSummary && (
                    <details className="pt-1">
                      <summary className="text-[11px] font-medium text-teal-700 cursor-pointer hover:underline">
                        View patch diff
                      </summary>
                      <div className="mt-2">{renderStyledCode(c.patchSummary)}</div>
                    </details>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
