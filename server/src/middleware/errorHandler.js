import { ZodError } from "zod";
import { env } from "../config/env.js";

export function notFoundHandler(_req, res) {
  res.status(404).json({ error: "Route not found" });
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: "Validation failed",
      issues: err.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
  }

  if (err?.name === "CastError") {
    return res.status(400).json({ error: "Invalid resource identifier" });
  }

  if (err?.code === 11000) {
    return res.status(409).json({ error: "Resource already exists" });
  }

  if (
    err?.message === "MONGODB_URI is not configured" ||
    err?.name === "MongoParseError" ||
    err?.name === "MongooseServerSelectionError" ||
    err?.name === "MongoNetworkError" ||
    err?.name === "MongoServerSelectionError" ||
    (err?.name === "MongoServerError" && err?.code === 8000)
  ) {
    console.error("Database connection failure:", err?.name || "MongoError", err?.code || "");
    return res.status(503).json({
      error:
        "Database connection unavailable. Verify MongoDB Atlas credentials and Network Access IP allowlist.",
      code: "DB_UNAVAILABLE",
    });
  }

  const statusCode = Number(err?.statusCode) || 500;
  if (statusCode < 500 && err?.expose !== false) {
    return res.status(statusCode).json({
      error: err.message,
      ...(err.code ? { code: err.code } : {}),
      ...(err.issues ? { issues: err.issues } : {}),
    });
  }

  if (statusCode >= 500 && statusCode < 600 && err?.expose === true) {
    return res.status(statusCode).json({
      error: err.message,
      ...(err.code ? { code: err.code } : {}),
    });
  }

  if (!env.isProd) {
    console.error("Unhandled server error:", err);
  } else {
    console.error("Unhandled server error:", err?.name || "Error");
  }

  return res.status(500).json({ error: "Internal Server Error" });
}
