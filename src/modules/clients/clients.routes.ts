import { asc, desc, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../../db/client.js";
import { clients } from "../../db/schema.js";
import { destroyAsset } from "../../lib/cloudinary.js";
import { AppError, asyncHandler, sendOk } from "../../lib/http.js";
import { authRequired } from "../../middleware/auth.js";
import { publicLimiter } from "../../middleware/rate-limit.js";
import { validate } from "../../middleware/validate.js";

export const publicClientsRouter = Router();
publicClientsRouter.use(publicLimiter);

publicClientsRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    const rows = await db
      .select({ id: clients.id, name: clients.name, logoUrl: clients.logoUrl, websiteUrl: clients.websiteUrl })
      .from(clients)
      .where(eq(clients.featured, true))
      .orderBy(asc(clients.sortOrder), asc(clients.name));
    sendOk(res, rows);
  }),
);

export const adminClientsRouter = Router();
adminClientsRouter.use(authRequired);

const upsertBody = z.object({
  name: z.string().trim().min(1).max(160),
  logoUrl: z.string().url().optional(),
  logoPublicId: z.string().optional(),
  websiteUrl: z.string().url().optional().or(z.literal("")),
  featured: z.boolean().default(true),
  sortOrder: z.number().int().default(0),
});

adminClientsRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    const rows = await db.select().from(clients).orderBy(asc(clients.sortOrder), desc(clients.createdAt));
    sendOk(res, rows);
  }),
);

adminClientsRouter.post(
  "/",
  validate({ body: upsertBody }),
  asyncHandler(async (req, res) => {
    const [row] = await db.insert(clients).values(req.body as z.infer<typeof upsertBody>).returning();
    sendOk(res, row, 201);
  }),
);

adminClientsRouter.patch(
  "/:id",
  validate({ body: upsertBody.partial() }),
  asyncHandler(async (req, res) => {
    const [row] = await db
      .update(clients)
      .set(req.body as Partial<z.infer<typeof upsertBody>>)
      .where(eq(clients.id, req.params.id))
      .returning();
    if (!row) throw AppError.notFound("Client not found");
    sendOk(res, row);
  }),
);

adminClientsRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const [row] = await db.delete(clients).where(eq(clients.id, req.params.id)).returning();
    if (!row) throw AppError.notFound("Client not found");
    void destroyAsset(row.logoPublicId);
    sendOk(res, { ok: true });
  }),
);
