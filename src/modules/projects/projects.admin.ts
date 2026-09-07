import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../../db/client.js";
import { projectImages, projects } from "../../db/schema.js";
import { categoryBySlug } from "../../lib/categories.js";
import { destroyAsset } from "../../lib/cloudinary.js";
import { AppError, asyncHandler, sendList, sendOk } from "../../lib/http.js";
import { slugify, uniqueSlug } from "../../lib/slug.js";
import { authRequired } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import {
  addImageBody,
  adminListProjectsQuery,
  createProjectBody,
  reorderBody,
  updateProjectBody,
} from "./projects.schema.js";

export const adminProjectsRouter = Router();
adminProjectsRouter.use(authRequired);

const slugTaken = (slug: string, exceptId?: string) => async () => {
  const [row] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(exceptId ? and(eq(projects.slug, slug), sql`${projects.id} <> ${exceptId}`) : eq(projects.slug, slug))
    .limit(1);
  return Boolean(row);
};

async function loadWithImages(id: string) {
  const [project] = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
  if (!project) throw AppError.notFound("Project not found");
  const images = await db
    .select()
    .from(projectImages)
    .where(eq(projectImages.projectId, id))
    .orderBy(asc(projectImages.sortOrder));
  return { ...project, images };
}

adminProjectsRouter.get(
  "/",
  validate({ query: adminListProjectsQuery }),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as import("zod").infer<typeof adminListProjectsQuery>;
    const filters = [];
    if (q.category) {
      const cat = categoryBySlug.get(q.category);
      if (cat) filters.push(eq(projects.category, cat.value));
    }
    if (q.status) filters.push(eq(projects.status, q.status));
    if (q.publishStatus) filters.push(eq(projects.publishStatus, q.publishStatus));
    if (q.featured !== undefined) filters.push(eq(projects.featured, q.featured));
    if (q.q) {
      const term = `%${q.q}%`;
      filters.push(or(ilike(projects.title, term), ilike(projects.client, term))!);
    }
    const where = filters.length ? and(...filters) : undefined;

    const [rows, [countRow]] = await Promise.all([
      db
        .select()
        .from(projects)
        .where(where)
        .orderBy(asc(projects.sortOrder), desc(projects.updatedAt))
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize),
      db.select({ count: sql<number>`count(*)::int` }).from(projects).where(where),
    ]);

    sendList(res, rows, { total: countRow?.count ?? 0, page: q.page, pageSize: q.pageSize });
  }),
);

adminProjectsRouter.post(
  "/",
  validate({ body: createProjectBody }),
  asyncHandler(async (req, res) => {
    const body = req.body as import("zod").infer<typeof createProjectBody>;
    const slug = await uniqueSlug(body.slug || body.title, slugTaken(slugify(body.slug || body.title)));
    const { images, ...rest } = body;

    const [created] = await db
      .insert(projects)
      .values({
        ...rest,
        slug,
        publishedAt: rest.publishStatus === "PUBLISHED" ? new Date() : null,
      })
      .returning();

    if (created && images.length) {
      await db.insert(projectImages).values(
        images.map((img, i) => ({ ...img, projectId: created.id, sortOrder: i })),
      );
    }
    sendOk(res, await loadWithImages(created!.id), 201);
  }),
);

adminProjectsRouter.get(
  "/:id",
  asyncHandler(async (req, res) => sendOk(res, await loadWithImages(req.params.id))),
);

adminProjectsRouter.patch(
  "/:id",
  validate({ body: updateProjectBody }),
  asyncHandler(async (req, res) => {
    const body = req.body as import("zod").infer<typeof updateProjectBody>;
    const [current] = await db.select().from(projects).where(eq(projects.id, req.params.id)).limit(1);
    if (!current) throw AppError.notFound("Project not found");

    const patch: Record<string, unknown> = { ...body };
    delete patch.images;

    if (body.slug && body.slug !== current.slug) {
      patch.slug = await uniqueSlug(body.slug, slugTaken(slugify(body.slug), current.id));
    }
    if (body.publishStatus && body.publishStatus !== current.publishStatus) {
      patch.publishedAt = body.publishStatus === "PUBLISHED" ? (current.publishedAt ?? new Date()) : null;
    }

    await db.update(projects).set(patch).where(eq(projects.id, current.id));

    if (body.images) {
      await db.delete(projectImages).where(eq(projectImages.projectId, current.id));
      if (body.images.length) {
        await db.insert(projectImages).values(
          body.images.map((img, i) => ({ ...img, projectId: current.id, sortOrder: i })),
        );
      }
    }
    sendOk(res, await loadWithImages(current.id));
  }),
);

adminProjectsRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const [project] = await db.select().from(projects).where(eq(projects.id, req.params.id)).limit(1);
    if (!project) throw AppError.notFound("Project not found");
    const images = await db
      .select()
      .from(projectImages)
      .where(eq(projectImages.projectId, project.id));
    await db.delete(projects).where(eq(projects.id, project.id));
    void Promise.all([
      destroyAsset(project.coverImagePublicId),
      ...images.map((i) => destroyAsset(i.publicId)),
    ]);
    sendOk(res, { ok: true });
  }),
);

adminProjectsRouter.post(
  "/reorder",
  validate({ body: reorderBody }),
  asyncHandler(async (req, res) => {
    const { items } = req.body as import("zod").infer<typeof reorderBody>;
    await db.transaction(async (tx) => {
      for (const it of items) {
        await tx.update(projects).set({ sortOrder: it.sortOrder }).where(eq(projects.id, it.id));
      }
    });
    sendOk(res, { ok: true });
  }),
);

/* ---- images ---- */

adminProjectsRouter.post(
  "/:id/images",
  validate({ body: addImageBody }),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof addImageBody>;
    const [project] = await db.select().from(projects).where(eq(projects.id, req.params.id)).limit(1);
    if (!project) throw AppError.notFound("Project not found");
    const [row] = await db
      .select({ max: sql<number>`coalesce(max(${projectImages.sortOrder}), -1)::int` })
      .from(projectImages)
      .where(eq(projectImages.projectId, project.id));
    const [img] = await db
      .insert(projectImages)
      .values({
        url: body.url,
        publicId: body.publicId,
        caption: body.caption,
        width: body.width,
        height: body.height,
        projectId: project.id,
        sortOrder: (row?.max ?? -1) + 1,
      })
      .returning();
    sendOk(res, img, 201);
  }),
);

adminProjectsRouter.patch(
  "/:id/images/reorder",
  validate({ body: reorderBody }),
  asyncHandler(async (req, res) => {
    const { items } = req.body as import("zod").infer<typeof reorderBody>;
    await db.transaction(async (tx) => {
      for (const it of items) {
        await tx
          .update(projectImages)
          .set({ sortOrder: it.sortOrder })
          .where(and(eq(projectImages.id, it.id), eq(projectImages.projectId, req.params.id)));
      }
    });
    sendOk(res, { ok: true });
  }),
);

adminProjectsRouter.delete(
  "/:id/images/:imageId",
  asyncHandler(async (req, res) => {
    const [img] = await db
      .select()
      .from(projectImages)
      .where(
        and(eq(projectImages.id, req.params.imageId), eq(projectImages.projectId, req.params.id)),
      )
      .limit(1);
    if (!img) throw AppError.notFound("Image not found");
    await db.delete(projectImages).where(eq(projectImages.id, img.id));
    void destroyAsset(img.publicId);
    sendOk(res, { ok: true });
  }),
);

/** Bulk publish/unpublish/feature helpers used by the list view. */
const bulkBody = z.object({
  ids: z.array(z.string()).min(1),
  action: z.enum(["publish", "unpublish", "feature", "unfeature", "delete"]),
});

adminProjectsRouter.post(
  "/bulk",
  validate({ body: bulkBody }),
  asyncHandler(async (req, res) => {
    const { ids, action } = req.body as { ids: string[]; action: string };
    if (action === "delete") {
      await db.delete(projects).where(inArray(projects.id, ids));
    } else {
      const patch =
        action === "publish"
          ? { publishStatus: "PUBLISHED" as const, publishedAt: new Date() }
          : action === "unpublish"
            ? { publishStatus: "DRAFT" as const }
            : action === "feature"
              ? { featured: true }
              : { featured: false };
      await db.update(projects).set(patch).where(inArray(projects.id, ids));
    }
    sendOk(res, { ok: true, count: ids.length });
  }),
);
