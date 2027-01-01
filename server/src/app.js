import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import { env, getAllowedOrigins, isCloudinaryConfigured } from "./config/env.js";
import { connectDB, getDbStatus } from "./config/db.js";
import { apiLimiter } from "./middleware/rateLimit.js";
import { notFoundHandler, errorHandler } from "./middleware/errorHandler.js";
import { AppError } from "./utils/errors.js";
import authRoutes from "./routes/auth.js";
import repoRoutes from "./routes/repos.js";
import interviewRoutes from "./routes/interviews.js";

export function createApp() {
  const app = express();

  if (env.isProd || env.isVercel) {
    app.set("trust proxy", 1);
  }

  app.use(helmet());
  app.use((req, res, next) => {
    const allowedOrigins = getAllowedOrigins();
    const reqHost = String(req.headers["x-forwarded-host"] || req.headers.host || "")
      .split(",")[0]
      .trim();

    return cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        try {
          const parsed = new URL(origin);
          if (allowedOrigins.has(parsed.origin) || (reqHost && parsed.host === reqHost)) {
            return callback(null, true);
          }
        } catch {
          // fall through to reject
        }
        return callback(new AppError(403, "Origin not allowed by CORS"));
      },
      credentials: true,
    })(req, res, next);
  });

  app.use(cookieParser());
  app.use(express.json({ limit: "1mb" }));
  app.use("/api", apiLimiter);

  app.get("/api/health", async (_req, res) => {
    try {
      if (env.mongodbUri) {
        await connectDB();
      }
    } catch {
      // Keep health endpoint informative even when DB is unreachable
    }

    res.json({
      status: "ok",
      service: "gitviva-server",
      database: getDbStatus(),
      model: env.geminiModel,
      audioUploadsEnabled: isCloudinaryConfigured(),
      timestamp: new Date().toISOString(),
    });
  });

  // Ensure MongoDB connection is established on serverless / Fluid Compute cold starts
  app.use("/api", async (_req, _res, next) => {
    try {
      await connectDB();
      next();
    } catch (err) {
      next(err);
    }
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/repos", repoRoutes);
  app.use("/api/interviews", interviewRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
