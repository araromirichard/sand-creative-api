import type { CookieOptions, NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env, isProd } from "../env.js";
import { AppError } from "../lib/http.js";

export type AdminRole = "OWNER" | "ADMIN" | "EDITOR";

export const SESSION_COOKIE = "sand_session";

interface SessionPayload {
  sub: string;
  email: string;
  name: string;
  role: AdminRole;
}

export function signSession(user: SessionPayload): string {
  return jwt.sign(user, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"] });
}

export function sessionCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: isProd ? "none" : "lax",
    secure: isProd,
    domain: env.COOKIE_DOMAIN,
    path: "/",
    maxAge: 1000 * 60 * 60 * 24 * 7,
  };
}

function readToken(req: Request): string | null {
  const fromCookie = (req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
  if (fromCookie) return fromCookie;
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) return header.slice(7);
  return null;
}

export function authRequired(req: Request, _res: Response, next: NextFunction) {
  const token = readToken(req);
  if (!token) return next(AppError.unauthorized());
  try {
    const payload = jwt.verify(token, env.JWT_SECRET) as SessionPayload;
    req.admin = { id: payload.sub, email: payload.email, name: payload.name, role: payload.role };
    next();
  } catch {
    next(AppError.unauthorized("Session expired or invalid"));
  }
}

export function requireRole(...roles: AdminRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.admin) return next(AppError.unauthorized());
    if (!roles.includes(req.admin.role)) return next(AppError.forbidden("Insufficient permissions"));
    next();
  };
}
