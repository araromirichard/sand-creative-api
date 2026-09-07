import { and, asc, desc, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../../db/client.js";
import { promotions } from "../../db/schema.js";
import { destroyAsset } from "../../lib/cloudinary.js";
import { AppError, asyncHandler, sendOk } from "../../lib/http.js";
import { authRequired } from "../../middleware/auth.js";
import { publicLimiter } from "../../middleware/rate-limit.js";
import { validate } from "../../middleware/validate.js";

/* ------------------------------- public ------------------------------- */

export const publicPromotionsRouter = Router();
publicPromotionsRouter.use(publicLimiter);

/** Active = flagged active AND (no start or started) AND (no end or not ended). */
const activeWhere = () => {
  const now = new Date();
  return and(
    eq(promotions.active, true),
    or(isNull(promotions.startsAt), lt(promotions.startsAt, now)),
    or(isNull(promotions.endsAt), gt(promotions.endsAt, now)),
  );
};

publicPromotionsRouter.get(
  "/active",
  asyncHandler(async (_req, res) => {
    const rows = await db
      .select()
      .from(promotions)
      .where(activeWhere())
      .orderBy(asc(promotions.sortOrder), desc(promotions.createdAt));
    sendOk(res, rows);
  }),
);

/* ------------------------------- admin -------------------------------- */

export const adminPromotionsRouter = Router();
adminPromotionsRouter.use(authRequired);

/** Accept a full http(s) URL (e.g. Cloudinary) or a site-relative path (e.g. /brand/x.jpg). */
const imageRef = z
  .string()
  .trim()
  .max(500)
  .refine((v) => /^https?:\/\//i.test(v) || v.startsWith("/"), "Must be a URL or a site-relative path");

const upsertBody = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(600).optional(),
  imageUrl: imageRef.optional(),
  imagePublicId: z.string().optional(),
  ctaLabel: z.string().trim().max(60).optional(),
  ctaUrl: z.string().trim().max(400).optional(),
  badge: z.string().trim().max(40).optional(),
  startsAt: z.coerce.date().optional(),
  endsAt: z.coerce.date().optional(),
  active: z.boolean().default(true),
  sortOrder: z.number().int().default(0),
});

adminPromotionsRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    const rows = await db
      .select()
      .from(promotions)
      .orderBy(asc(promotions.sortOrder), desc(promotions.createdAt));
    sendOk(res, rows);
  }),
);

adminPromotionsRouter.post(
  "/",
  validate({ body: upsertBody }),
  asyncHandler(async (req, res) => {
    const [row] = await db.insert(promotions).values(req.body as z.infer<typeof upsertBody>).returning();
    sendOk(res, row, 201);
  }),
);

adminPromotionsRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const [row] = await db.select().from(promotions).where(eq(promotions.id, req.params.id)).limit(1);
    if (!row) throw AppError.notFound("Promotion not found");
    sendOk(res, row);
  }),
);

adminPromotionsRouter.patch(
  "/:id",
  validate({ body: upsertBody.partial() }),
  asyncHandler(async (req, res) => {
    const [row] = await db
      .update(promotions)
      .set(req.body as Partial<z.infer<typeof upsertBody>>)
      .where(eq(promotions.id, req.params.id))
      .returning();
    if (!row) throw AppError.notFound("Promotion not found");
    sendOk(res, row);
  }),
);

adminPromotionsRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const [row] = await db
      .delete(promotions)
      .where(eq(promotions.id, req.params.id))
      .returning();
    if (!row) throw AppError.notFound("Promotion not found");
    void destroyAsset(row.imagePublicId);
    sendOk(res, { ok: true });
  }),
);
