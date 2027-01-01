import { describe, expect, it, vi } from "vitest";
import {
  decodeBase64Utf8,
  fetchGitHubRepoData,
  parseGitHubUrl,
  selectHighSignalFiles,
  shouldIgnorePath,
} from "../src/services/github.js";

describe("github.js URL parsing, decoding, filtering, and auth headers", () => {
  it("parses valid GitHub URLs and rejects invalid or non-GitHub hosts", () => {
    expect(parseGitHubUrl("https://github.com/octocat/Hello-World.git")).toEqual({
      owner: "octocat",
      repo: "Hello-World",
      fullName: "octocat/Hello-World",
      canonicalUrl: "https://github.com/octocat/Hello-World",
    });

    expect(parseGitHubUrl("github.com/devesh-2004/project-analyzer/tree/main")).toEqual({
      owner: "devesh-2004",
      repo: "project-analyzer",
      fullName: "devesh-2004/project-analyzer",
      canonicalUrl: "https://github.com/devesh-2004/project-analyzer",
    });

    expect(() => parseGitHubUrl("")).toThrow();
    expect(() => parseGitHubUrl("https://gitlab.com/user/repo")).toThrow(
      /github\.com/i
    );
    expect(() => parseGitHubUrl("https://github.com/only-owner")).toThrow();
    expect(() => parseGitHubUrl("https://github.com/../secret")).toThrow();
  });

  it("decodes UTF-8 base64 content accurately via Buffer.from (preserves multibyte chars)", () => {
    const original = "const greeting = 'GitViva — 🚀 café résumé';\nexport default greeting;";
    const encodedWithLineBreaks = Buffer.from(original, "utf-8")
      .toString("base64")
      .match(/.{1,16}/g)
      .join("\n");

    expect(decodeBase64Utf8(encodedWithLineBreaks)).toBe(original);
  });

  it("filters out node_modules, lockfiles, .env secrets, binaries, and oversized files", () => {
    expect(shouldIgnorePath("node_modules/express/index.js")).toBe(true);
    expect(shouldIgnorePath("client/package-lock.json")).toBe(true);
    expect(shouldIgnorePath("pnpm-lock.yaml")).toBe(true);
    expect(shouldIgnorePath("server/.env")).toBe(true);
    expect(shouldIgnorePath(".env.production")).toBe(true);
    expect(shouldIgnorePath("public/logo.png")).toBe(true);
    expect(shouldIgnorePath("dist/bundle.min.js")).toBe(true);

    expect(shouldIgnorePath("server/.env.example")).toBe(false);
    expect(shouldIgnorePath("server/src/routes/auth.js")).toBe(false);

    const selected = selectHighSignalFiles(
      [
        { type: "blob", path: "node_modules/pkg/index.js", size: 500, sha: "s1" },
        { type: "blob", path: "package-lock.json", size: 50000, sha: "s2" },
        { type: "blob", path: "server/.env", size: 120, sha: "s3" },
        { type: "blob", path: "assets/banner.png", size: 2048, sha: "s4" },
        { type: "blob", path: "server/src/huge.js", size: 150 * 1024, sha: "s5" },
        { type: "blob", path: "server/src/routes/interviews.js", size: 3200, sha: "s6" },
        { type: "blob", path: "README.md", size: 1200, sha: "s7" },
        { type: "blob", path: "package.json", size: 900, sha: "s8" },
        { type: "tree", path: "server/src", sha: "s9" },
      ],
      5
    );

    const paths = selected.map((f) => f.path);
    expect(paths).toEqual([
      "README.md",
      "package.json",
      "server/src/routes/interviews.js",
    ]);
  });

  it("sends Authorization: Bearer header when a GitHub PAT is provided and omits it when null", async () => {
    const seenAuthHeaders = [];
    const makeMockFetch = () =>
      vi.fn(async (url, options = {}) => {
        seenAuthHeaders.push({ url, auth: options.headers?.Authorization || null });
        if (url.endsWith("/repos/octocat/app")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              full_name: "octocat/app",
              html_url: "https://github.com/octocat/app",
              default_branch: "main",
              private: true,
              description: "Private test app",
              language: "JavaScript",
            }),
          };
        }
        if (url.includes("/git/trees/")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              tree: [
                { type: "blob", path: "README.md", size: 100, sha: "blob-readme" },
                { type: "blob", path: "src/index.js", size: 120, sha: "blob-index" },
              ],
            }),
          };
        }
        if (url.includes("/git/blobs/")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              encoding: "base64",
              content: Buffer.from("console.log('ok — ✓');", "utf-8").toString("base64"),
            }),
          };
        }
        if (url.includes("/commits?")) {
          return {
            ok: true,
            status: 200,
            json: async () => [
              {
                sha: "abc1234567890",
                commit: {
                  message: "Fix auth cookie flags",
                  author: { name: "Octo", date: "2026-12-30T10:00:00Z" },
                },
              },
            ],
          };
        }
        if (url.includes("/commits/abc1234567890")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              files: [
                {
                  filename: "src/index.js",
                  status: "modified",
                  patch: "@@ -1,2 +1,2 @@\n-old\n+new",
                },
              ],
            }),
          };
        }
        throw new Error(`Unexpected URL: ${url}`);
      });

    const patFetch = makeMockFetch();
    const withPat = await fetchGitHubRepoData({
      repoUrl: "https://github.com/octocat/app",
      pat: "github_pat_testtoken_123456",
      fetchImpl: patFetch,
    });

    expect(withPat.repoMeta.visibility).toBe("private");
    expect(withPat.files).toHaveLength(2);
    expect(withPat.files[0].content).toBe("console.log('ok — ✓');");
    expect(withPat.recentCommits[0].filesChanged).toEqual(["src/index.js"]);
    expect(seenAuthHeaders.length).toBeGreaterThan(0);
    for (const entry of seenAuthHeaders) {
      expect(entry.auth).toBe("Bearer github_pat_testtoken_123456");
    }

    seenAuthHeaders.length = 0;
    const publicFetch = makeMockFetch();
    await fetchGitHubRepoData({
      repoUrl: "https://github.com/octocat/app",
      pat: null,
      fetchImpl: publicFetch,
    });
    for (const entry of seenAuthHeaders) {
      expect(entry.auth).toBeNull();
    }
  });
});
