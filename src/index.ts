import { createApp } from "./app.js";
import { pool } from "./db/client.js";
import { env } from "./env.js";
import { closeBrowser } from "./lib/pdf.js";

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`▲ Sand Creative API listening on http://localhost:${env.PORT}  (${env.NODE_ENV})`);
});

async function shutdown(signal: string) {
  console.log(`\n${signal} received — shutting down…`);
  server.close(() => console.log("HTTP server closed"));
  await Promise.allSettled([closeBrowser(), pool.end()]);
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("unhandledRejection", (reason) => console.error("Unhandled rejection:", reason));
