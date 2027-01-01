import http from "node:http";
import { env, assertRequiredSecrets } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { createApp } from "./app.js";
import { attachInterviewSocket } from "./ws/interviewSocket.js";

async function startServer() {
  assertRequiredSecrets();
  await connectDB();

  const app = createApp();
  const server = http.createServer(app);
  attachInterviewSocket(server);

  server.listen(env.port, () => {
    console.log(`GitViva server listening on port ${env.port} (${env.nodeEnv})`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start GitViva server:", err?.message || err);
  process.exit(1);
});
