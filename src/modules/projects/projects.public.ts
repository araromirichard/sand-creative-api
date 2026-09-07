import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm";
import { Router } from "express";
import { db } from "../../db/client.js";
import { projectImages, projects } from "../../db/schema.js";
import { categoryBySlug, categoryByValue, CATEGORIES } from "../../lib/categories.js";
import { asyncHandler, sendList, sendOk } from "../../lib/http.js";
import { AppError } from "../../lib/http.js";
import { publicLimiter } from "../../middleware/rate-limit.js";
import { validate } from "../../middleware/validate.js";
import { listProjectsQuery } from "./projects.schema.js";

export const publicProjectsRouter = Router();
publicProjectsRouter.use(publicLimiter);

const toCard = (p: typeof projects.$inferSelect) => ({
  id: p.id,
  slug: p.slug,
  title: p.title,
  category: p.category,
  categorySlug: categoryByValue.get(p.category)?.slug ?? null,
  categoryLabel: categoryByValue.get(p.category)?.label ?? p.category,
  client: p.client,
  location: p.location,
  year: p.year,
  summary: p.summary,
  coverImageUrl: p.coverImageUrl,
  status: p.status,
  featured: p.featured,
});

/** GET /api/projects — published projects, filterable. */
publicProjectsRouter.get(
  "/",
  validate({ query: listProjectsQuery }),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as import("./projects.schema.js").ListProjectsQuery;

    const filters = [eq(projects.publishStatus, "PUBLISHED")];
    if (q.category) {
      const cat = categoryBySlug.get(q.category);
      if (cat) filters.push(eq(projects.category, cat.value));
    }
    if (q.status) filters.push(eq(projects.status, q.status));
    if (q.featured !== undefined) filters.push(eq(projects.featured, q.featured));
    if (q.q) {
      const term = `%${q.q}%`;
      filters.push(
        or(
          ilike(projects.title, term),
          ilike(projects.client, term),
          ilike(projects.location, term),
          ilike(projects.summary, term),
        )!,
      );
    }

    const where = and(...filters);
    const orderBy =
      q.sort === "recent"
        ? [desc(projects.year), desc(projects.publishedAt)]
        : q.sort === "oldest"
          ? [asc(projects.year), asc(projects.publishedAt)]
          : [asc(projects.sortOrder), desc(projects.publishedAt)];

    const [rows, [{ count }]] = await Promise.all([
      db
        .select()
        .from(projects)
        .where(where)
        .orderBy(...orderBy)
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize),
      db.select({ count: sql<number>`count(*)::int` }).from(projects).where(where),
    ]);

    sendList(res, rows.map(toCard), { total: count ?? 0, page: q.page, pageSize: q.pageSize });
  }),
);

/** GET /api/projects/categories — the six disciplines with counts. */
publicProjectsRouter.get(
  "/categories",
  asyncHandler(async (_req, res) => {
    const counts = await db
      .select({ category: projects.category, count: sql<number>`count(*)::int` })
      .from(projects)
      .where(eq(projects.publishStatus, "PUBLISHED"))
      .groupBy(projects.category);
    const countMap = new Map(counts.map((c) => [c.category, c.count]));
    sendOk(
      res,
      CATEGORIES.map((c) => ({ ...c, count: countMap.get(c.value) ?? 0 })),
    );
  }),
);

/** GET /api/projects/:slug — full case study. */
publicProjectsRouter.get(
  "/:slug",
  asyncHandler(async (req, res) => {
    const [project] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.slug, req.params.slug), eq(projects.publishStatus, "PUBLISHED")))
      .limit(1);
    if (!project) throw AppError.notFound("Project not found");

    const images = await db
      .select()
      .from(projectImages)
      .where(eq(projectImages.projectId, project.id))
      .orderBy(asc(projectImages.sortOrder));

    const [related] = await db
      .select()
      .from(projects)
      .where(
        and(
          eq(projects.publishStatus, "PUBLISHED"),
          eq(projects.category, project.category),
          sql`${projects.id} <> ${project.id}`,
        ),
      )
      .orderBy(asc(projects.sortOrder))
      .limit(1);

    sendOk(res, {
      ...toCard(project),
      body: project.body,
      meta: project.meta,
      servicesUsed: project.servicesUsed,
      scopeItems: project.scopeItems,
      images: images.map((i) => ({
        id: i.id,
        url: i.url,
        caption: i.caption,
        width: i.width,
        height: i.height,
      })),
      next: related ? toCard(related) : null,
    });
  }),
);
