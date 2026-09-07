import { createHash } from "node:crypto";
import { env } from "../env.js";

/** One-way hash of a client IP so we can rate-limit / dedupe without storing PII. */
export const hashIp = (ip: string | undefined): string | null =>
  ip ? createHash("sha256").update(`${env.JWT_SECRET}:${ip}`).digest("hex").slice(0, 32) : null;

export const clientIp = (req: { ip?: string; headers: Record<string, unknown> }): string | undefined => {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.length > 0) return fwd.split(",")[0]?.trim();
  return req.ip;
};
