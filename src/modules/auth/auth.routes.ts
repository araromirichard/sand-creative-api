import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../../db/client.js";
import { adminUsers } from "../../db/schema.js";
import { AppError, asyncHandler, sendOk } from "../../lib/http.js";
import { authRequired, SESSION_COOKIE, sessionCookieOptions, signSession } from "../../middleware/auth.js";
import { authLimiter } from "../../middleware/rate-limit.js";
import { validate } from "../../middleware/validate.js";

export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

authRouter.post(
  "/login",
  authLimiter,
  validate({ body: loginSchema }),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body as z.infer<typeof loginSchema>;

    const [user] = await db
      .select()
      .from(adminUsers)
      .where(eq(sql`lower(${adminUsers.email})`, email.toLowerCase()))
      .limit(1);

    const ok = user ? await bcrypt.compare(password, user.passwordHash) : false;
    if (!user || !ok) throw AppError.unauthorized("Incorrect email or password");
    if (user.disabledAt) throw AppError.forbidden("This account has been disabled");

    await db.update(adminUsers).set({ lastLoginAt: new Date() }).where(eq(adminUsers.id, user.id));

    const token = signSession({ sub: user.id, email: user.email, name: user.name, role: user.role });
    res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
    sendOk(res, { id: user.id, email: user.email, name: user.name, role: user.role });
  }),
);

authRouter.post(
  "/logout",
  asyncHandler(async (_req, res) => {
    res.clearCookie(SESSION_COOKIE, { ...sessionCookieOptions(), maxAge: undefined });
    sendOk(res, { ok: true });
  }),
);

authRouter.get(
  "/me",
  authRequired,
  asyncHandler(async (req, res) => {
    sendOk(res, req.admin);
  }),
);
