import http from "node:http";
import express from "express";
import { connectDB } from "./config/db.js";
import { createApp } from "./app.js";
import { attachInterviewSocket } from "./ws/interviewSocket.js";

// Keep explicit express reference for Vercel Node backend detection
void express;

const app = createApp();
const server = http.createServer(app);
attachInterviewSocket(server);

connectDB().catch((err) => {
  console.error("Initial MongoDB connection deferred:", err?.message || err);
});

export default server;
