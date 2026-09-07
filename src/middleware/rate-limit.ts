import rateLimit from "express-rate-limit";

/** Generous default for read-heavy public endpoints. */
export const publicLimiter = rateLimit({
  windowMs: 60_000,
  limit: 120,
  standardHeaders: "draft-7",
  legacyHeaders: false,
});

/** Tight limit for the public enquiry endpoint (spam guard). */
export const enquiryLimiter = rateLimit({
  windowMs: 60 * 60_000,
  limit: 8,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many enquiries — please try again later." } },
});

/** Brute-force guard on login. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many attempts — try again in a few minutes." } },
});
