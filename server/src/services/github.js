import { AppError } from "../utils/errors.js";

const GITHUB_API_BASE = "https://api.github.com";
const MAX_FILE_BYTES = 100 * 1024;
const MAX_SELECTED_FILES = 10;
const MAX_LINES_PER_FILE = 180;
const MAX_COMMITS = 12;
const MAX_PATCH_CHARS_PER_COMMIT = 600;

const IGNORED_DIRS = [
  "node_modules/",
  ".git/",
  "dist/",
  "build/",
  ".next/",
  "out/",
  ".nuxt/",
  ".svelte-kit/",
  "coverage/",
  "vendor/",
  "__pycache__/",
  ".venv/",
  "venv/",
  "target/",
];

const IGNORED_FILENAMES = new Set([
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lockb",
  "poetry.lock",
  "cargo.lock",
  "composer.lock",
  "gemfile.lock",
  ".ds_store",
  "thumbs.db",
]);

const IGNORED_EXTENSIONS = [
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".svg", ".bmp", ".tiff",
  ".woff", ".woff2", ".ttf", ".eot", ".otf",
  ".pdf", ".zip", ".tar", ".gz", ".rar", ".7z",
  ".mp3", ".mp4", ".wav", ".mov", ".webm",
  ".exe", ".dll", ".so", ".dylib", ".wasm", ".pyc", ".class", ".jar",
  ".min.js", ".min.css", ".map",
];

export function parseGitHubUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    throw new AppError(400, "Repository URL is required");
  }

  let candidate = rawUrl.trim();
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^(www\.)?github\.com\//i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      throw new AppError(400, "Please provide a valid https://github.com/owner/repo URL");
    }
  }

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new AppError(400, "Invalid GitHub URL format");
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== "github.com" && host !== "www.github.com") {
    throw new AppError(400, "Only github.com repository URLs are supported");
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length < 2) {
    throw new AppError(400, "GitHub URL must include both owner and repository name");
  }

  const owner = segments[0];
  const repo = segments[1].replace(/\.git$/i, "");

  if (
    !owner ||
    !repo ||
    owner === "." ||
    owner === ".." ||
    repo === "." ||
    repo === ".." ||
    !/^[A-Za-z0-9_.-]+$/.test(owner) ||
    !/^[A-Za-z0-9_.-]+$/.test(repo)
  ) {
    throw new AppError(400, "Invalid GitHub owner or repository name");
  }

  return {
    owner,
    repo,
    fullName: `${owner}/${repo}`,
    canonicalUrl: `https://github.com/${owner}/${repo}`,
  };
}

export function decodeBase64Utf8(base64Content) {
  if (typeof base64Content !== "string") return "";
  const normalized = base64Content.replace(/\s+/g, "");
  return Buffer.from(normalized, "base64").toString("utf-8");
}

export function shouldIgnorePath(filePath) {
  if (typeof filePath !== "string" || !filePath) return true;
  const lower = filePath.toLowerCase();

  for (const dir of IGNORED_DIRS) {
    if (lower.startsWith(dir) || lower.includes(`/${dir}`)) {
      return true;
    }
  }

  const fileName = lower.split("/").pop() || lower;
  if (IGNORED_FILENAMES.has(fileName)) {
    return true;
  }

  if (
    (fileName === ".env" || fileName.startsWith(".env.")) &&
    fileName !== ".env.example"
  ) {
    return true;
  }

  return IGNORED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function scoreFileSignal(filePath) {
  const lower = filePath.toLowerCase();
  const base = lower.split("/").pop() || lower;

  if (base === "readme.md" || base === "readme") return 100;
  if (
    [
      "package.json",
      "requirements.txt",
      "pyproject.toml",
      "go.mod",
      "cargo.toml",
      "pom.xml",
      "build.gradle",
      "dockerfile",
      "docker-compose.yml",
    ].includes(base)
  ) {
    return lower.includes("/") ? 75 : 95;
  }

  if (
    /^(src|server\/src|client\/src|app)?\/?(index|main|app|server)\.(js|jsx|mjs|cjs|py|go|rs|java)$/.test(
      lower
    )
  ) {
    return 90;
  }

  if (/(\/|^)(routes|controllers|api|middleware|models|schemas|services)\//.test(lower)) {
    return 80;
  }

  if (/(\/|^)(store|context|hooks|utils|lib|pages)\//.test(lower)) {
    return 70;
  }

  if (/\.(js|jsx|mjs|cjs|py|go|rs|java|rb|php|cs)$/.test(lower)) {
    return 55;
  }

  if (/\.(md|json|yml|yaml|toml)$/.test(lower)) {
    return 35;
  }

  return 10;
}

export function selectHighSignalFiles(treeEntries, maxFiles = MAX_SELECTED_FILES) {
  if (!Array.isArray(treeEntries)) return [];

  return treeEntries
    .filter((item) => {
      if (!item || item.type !== "blob" || !item.path) return false;
      if (typeof item.size === "number" && item.size > MAX_FILE_BYTES) return false;
      return !shouldIgnorePath(item.path);
    })
    .map((item) => ({
      ...item,
      _signal: scoreFileSignal(item.path),
    }))
    .filter((item) => item._signal > 10)
    .sort((a, b) => {
      if (b._signal !== a._signal) return b._signal - a._signal;
      return a.path.length - b.path.length;
    })
    .slice(0, maxFiles)
    .map(({ _signal, ...rest }) => rest);
}

export function truncateLines(content, maxLines = MAX_LINES_PER_FILE) {
  if (typeof content !== "string") return "";
  const lines = content.split("\n");
  if (lines.length <= maxLines) return content;
  return `${lines.slice(0, maxLines).join("\n")}\n// ... [truncated ${lines.length - maxLines} lines]`;
}

function buildHeaders(pat) {
  const headers = {
    Accept: "application/vnd.github.v3+json",
    "User-Agent": "GitViva-Analyzer",
  };
  if (pat) {
    headers.Authorization = `Bearer ${pat}`;
  }
  return headers;
}

function mapGitHubErrorStatus(res, hasPat) {
  if (res.status === 404) {
    return new AppError(
      404,
      hasPat
        ? "Repository not found or inaccessible with your connected GitHub token"
        : "Repository not found or private (connect a GitHub PAT in Settings for private repos)"
    );
  }
  if (res.status === 401) {
    return new AppError(401, "Your saved GitHub token was rejected by GitHub");
  }
  if (res.status === 403 || res.status === 429) {
    const remaining = res.headers?.get?.("x-ratelimit-remaining");
    if (res.status === 429 || remaining === "0") {
      return new AppError(
        429,
        hasPat
          ? "GitHub API rate limit exceeded for your PAT. Please wait until GitHub resets your hourly quota."
          : "GitHub unauthenticated rate limit (60 req/hr) exceeded. Add a free read-only GitHub PAT in Settings for 5,000 req/hr."
      );
    }
    return new AppError(
      403,
      hasPat
        ? "Access to this GitHub repository is forbidden."
        : "Access forbidden by GitHub. If this is a private repo or rate-limited, add a free read-only GitHub PAT in Settings."
    );
  }
  return new AppError(502, "Failed to fetch data from GitHub");
}

function summarizeCommitFiles(files = []) {
  const filesChanged = [];
  const patchChunks = [];
  let totalChars = 0;

  for (const file of files.slice(0, 25)) {
    if (file?.filename) {
      filesChanged.push(file.filename);
    }
    if (file?.patch && totalChars < MAX_PATCH_CHARS_PER_COMMIT) {
      const header = `--- ${file.filename} (${file.status || "modified"}) ---\n`;
      const remaining = MAX_PATCH_CHARS_PER_COMMIT - totalChars - header.length;
      if (remaining > 80) {
        const snippet = file.patch.slice(0, remaining);
        patchChunks.push(`${header}${snippet}`);
        totalChars += header.length + snippet.length;
      }
    }
  }

  return {
    filesChanged,
    patchSummary: patchChunks.join("\n"),
  };
}

export async function validateGitHubPat(pat, fetchImpl = fetch) {
  const res = await fetchImpl(`${GITHUB_API_BASE}/user`, {
    headers: buildHeaders(pat),
  });
  if (!res.ok) {
    throw new AppError(400, "Invalid GitHub Personal Access Token");
  }
  const data = await res.json();
  return {
    username: data.login || null,
  };
}

export async function listUserGitHubRepos(pat, fetchImpl = fetch) {
  if (!pat) {
    throw new AppError(400, "Connect a GitHub Personal Access Token in Settings first");
  }
  const res = await fetchImpl(
    `${GITHUB_API_BASE}/user/repos?type=all&sort=updated&per_page=50`,
    { headers: buildHeaders(pat) }
  );
  if (!res.ok) {
    throw mapGitHubErrorStatus(res, true);
  }
  const repos = await res.json();
  if (!Array.isArray(repos)) return [];

  return repos.map((r) => ({
    id: r.id,
    fullName: r.full_name,
    name: r.name,
    description: r.description || "",
    repoUrl: r.html_url,
    visibility: r.private ? "private" : "public",
    language: r.language || null,
    defaultBranch: r.default_branch || "main",
    updatedAt: r.updated_at,
  }));
}

export async function fetchGitHubRepoData({ repoUrl, pat = null, fetchImpl = fetch }) {
  const { owner, repo, fullName, canonicalUrl } = parseGitHubUrl(repoUrl);
  const headers = buildHeaders(pat);

  const metaRes = await fetchImpl(`${GITHUB_API_BASE}/repos/${owner}/${repo}`, {
    headers,
  });
  if (!metaRes.ok) {
    throw mapGitHubErrorStatus(metaRes, Boolean(pat));
  }
  const meta = await metaRes.json();
  const defaultBranch = meta.default_branch || "main";

  const treeRes = await fetchImpl(
    `${GITHUB_API_BASE}/repos/${owner}/${repo}/git/trees/${encodeURIComponent(defaultBranch)}?recursive=1`,
    { headers }
  );

  let treeItems = [];
  if (treeRes.ok) {
    const treeData = await treeRes.json();
    if (Array.isArray(treeData.tree)) {
      treeItems = treeData.tree;
    }
  } else if (treeRes.status !== 409) {
    throw mapGitHubErrorStatus(treeRes, Boolean(pat));
  }

  const selectedEntries = selectHighSignalFiles(treeItems, MAX_SELECTED_FILES);
  if (selectedEntries.length === 0) {
    throw new AppError(
      400,
      "No readable source or configuration files were found in this repository"
    );
  }

  const blobCache = new Map();
  const files = (
    await Promise.all(
      selectedEntries.map(async (entry) => {
        try {
          let rawText;
          if (entry.sha && blobCache.has(entry.sha)) {
            rawText = blobCache.get(entry.sha);
          } else {
            const blobRes = await fetchImpl(
              `${GITHUB_API_BASE}/repos/${owner}/${repo}/git/blobs/${entry.sha}`,
              { headers }
            );
            if (!blobRes.ok) return null;
            const blobData = await blobRes.json();
            rawText =
              blobData.encoding === "base64"
                ? decodeBase64Utf8(blobData.content || "")
                : String(blobData.content || "");
            if (entry.sha) {
              blobCache.set(entry.sha, rawText);
            }
          }
          return {
            path: entry.path,
            content: truncateLines(rawText, MAX_LINES_PER_FILE),
          };
        } catch {
          return null;
        }
      })
    )
  ).filter(Boolean);

  let recentCommits = [];
  const commitsRes = await fetchImpl(
    `${GITHUB_API_BASE}/repos/${owner}/${repo}/commits?sha=${encodeURIComponent(defaultBranch)}&per_page=${MAX_COMMITS}`,
    { headers }
  );

  if (commitsRes.ok) {
    const commitList = await commitsRes.json();
    if (Array.isArray(commitList)) {
      const detailedCommits = [];
      for (let i = 0; i < Math.min(commitList.length, MAX_COMMITS); i += 5) {
        const batch = commitList.slice(i, i + 5);
        const batchResults = await Promise.all(
          batch.map(async (item) => {
            const baseCommit = {
              sha: item.sha,
              message: String(item.commit?.message || "").split("\n")[0].slice(0, 240),
              author: item.commit?.author?.name || item.author?.login || "Unknown",
              date: item.commit?.author?.date ? new Date(item.commit.author.date) : null,
              filesChanged: [],
              patchSummary: "",
            };
            try {
              const detailRes = await fetchImpl(
                `${GITHUB_API_BASE}/repos/${owner}/${repo}/commits/${item.sha}`,
                { headers }
              );
              if (!detailRes.ok) return baseCommit;
              const detailData = await detailRes.json();
              const summary = summarizeCommitFiles(detailData.files || []);
              return {
                ...baseCommit,
                filesChanged: summary.filesChanged,
                patchSummary: summary.patchSummary,
              };
            } catch {
              return baseCommit;
            }
          })
        );
        detailedCommits.push(...batchResults);
      }
      recentCommits = detailedCommits;
    }
  }

  return {
    repoMeta: {
      fullName: meta.full_name || fullName,
      repoUrl: meta.html_url || canonicalUrl,
      defaultBranch,
      visibility: meta.private ? "private" : "public",
      description: meta.description || "",
      language: meta.language || null,
    },
    files,
    recentCommits,
    treeSample: treeItems
      .filter((t) => t.type === "blob" && !shouldIgnorePath(t.path))
      .slice(0, 120)
      .map((t) => t.path),
  };
}
