import mongoose from "mongoose";
import { env } from "./env.js";

const globalCache = globalThis;

export async function connectDB() {
  if (!env.mongodbUri) {
    throw new Error("MONGODB_URI is not configured");
  }

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (!globalCache.__gitvivaMongoPromise) {
    globalCache.__gitvivaMongoPromise = mongoose
      .connect(env.mongodbUri, {
        serverSelectionTimeoutMS: 8000,
      })
      .then((m) => m.connection)
      .catch((err) => {
        globalCache.__gitvivaMongoPromise = null;
        throw err;
      });
  }

  return globalCache.__gitvivaMongoPromise;
}

export function getDbStatus() {
  const states = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting",
  };
  return states[mongoose.connection.readyState] || "unknown";
}
