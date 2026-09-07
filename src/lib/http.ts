import type { NextFunction, Request, Response } from "express";

/** A thrown error the error middleware turns into a clean JSON response. */
export class AppError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, message: string, opts: { code?: string; details?: unknown } = {}) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = opts.code ?? codeForStatus(status);
    this.details = opts.details;
  }

  static badRequest(msg = "Bad request", details?: unknown) {
    return new AppError(400, msg, { code: "BAD_REQUEST", details });
  }
  static unauthorized(msg = "Not authenticated") {
    return new AppError(401, msg, { code: "UNAUTHORIZED" });
  }
  static forbidden(msg = "Not allowed") {
    return new AppError(403, msg, { code: "FORBIDDEN" });
  }
  static notFound(msg = "Not found") {
    return new AppError(404, msg, { code: "NOT_FOUND" });
  }
  static conflict(msg = "Conflict", details?: unknown) {
    return new AppError(409, msg, { code: "CONFLICT", details });
  }
}

function codeForStatus(status: number): string {
  const map: Record<number, string> = {
    400: "BAD_REQUEST",
    401: "UNAUTHORIZED",
    403: "FORBIDDEN",
    404: "NOT_FOUND",
    409: "CONFLICT",
    422: "UNPROCESSABLE",
    429: "RATE_LIMITED",
  };
  return map[status] ?? "INTERNAL";
}

/** Wrap an async route handler so rejected promises reach the error middleware. */
export const asyncHandler =
  <P = Request>(fn: (req: P, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {
    void Promise.resolve(fn(req as P, res, next)).catch(next);
  };

export const sendOk = (res: Response, data: unknown, status = 200) =>
  res.status(status).json({ data });

export const sendList = (
  res: Response,
  items: unknown[],
  meta: { total: number; page: number; pageSize: number },
) => res.json({ data: items, meta: { ...meta, pageCount: Math.ceil(meta.total / meta.pageSize) } });
