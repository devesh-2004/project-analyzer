import "dotenv/config";

const cookieSameSiteRaw = (process.env.COOKIE_SAMESITE || "lax").toLowerCase();
const allowedSameSite = new Set(["lax", "strict", "none"]);

function parsePositiveInt(raw, fallback) {
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : fallback;
}

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || "development",
  isProd: process.env.NODE_ENV === "production",
  mongodbUri: process.env.MONGODB_URI || "",
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || "",
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || "",
  encryptionKey: process.env.ENCRYPTION_KEY || "",
  geminiApiKey: process.env.GEMINI_API_KEY || "",
  geminiModel: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
  geminiReportModel: process.env.GEMINI_REPORT_MODEL || "gemini-3.5-flash-lite",
  freeMaxReposPerDay: parsePositiveInt(process.env.FREE_MAX_REPOS_PER_DAY, 3),
  freeMaxInterviewsPerDay: parsePositiveInt(process.env.FREE_MAX_INTERVIEWS_PER_DAY, 3),
  freeMaxAiTurnsPerDay: parsePositiveInt(process.env.FREE_MAX_AI_TURNS_PER_DAY, 30),
  freeMaxSavedRepos: parsePositiveInt(process.env.FREE_MAX_SAVED_REPOS, 5),
  sharedGeminiRpmLimit: parsePositiveInt(process.env.SHARED_GEMINI_RPM_LIMIT, 12),
  clientUrl: process.env.CLIENT_URL || "http://localhost:5173",
  isVercel: Boolean(process.env.VERCEL),
  cookieSameSite: allowedSameSite.has(cookieSameSiteRaw) ? cookieSameSiteRaw : "lax",
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME || "",
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY || "",
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET || "",
};

export function getAllowedOrigins() {
  const origins = new Set();
  const configured = String(env.clientUrl || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  for (const item of configured) {
    try {
      origins.add(new URL(item).origin);
    } catch {
      origins.add(item);
    }
  }

  for (const host of [
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ]) {
    if (host) {
      origins.add(`https://${host.replace(/^https?:\/\//, "")}`);
    }
  }

  return origins;
}

export function isCloudinaryConfigured() {
  return Boolean(
    env.cloudinaryCloudName && env.cloudinaryApiKey && env.cloudinaryApiSecret
  );
}

export function assertRequiredSecrets() {
  const missing = [];
  if (!env.mongodbUri) missing.push("MONGODB_URI");
  if (!env.jwtAccessSecret) missing.push("JWT_ACCESS_SECRET");
  if (!env.jwtRefreshSecret) missing.push("JWT_REFRESH_SECRET");
  if (!env.encryptionKey) missing.push("ENCRYPTION_KEY");
  if (missing.length > 0) {
    throw new Error(`Missing required server environment variables: ${missing.join(", ")}`);
  }
}
