import { z } from "zod";
import { projectCategory, projectStatus, publishStatus } from "../../db/schema.js";
import { CATEGORIES } from "../../lib/categories.js";

const categorySlugs = CATEGORIES.map((c) => c.slug) as [string, ...string[]];

export const listProjectsQuery = z.object({
  category: z.enum(categorySlugs).optional(),
  status: z.enum(projectStatus.enumValues).optional(),
  featured: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v == null ? undefined : v === "true")),
  q: z.string().trim().min(1).max(120).optional(),
  sort: z.enum(["curated", "recent", "oldest"]).default("curated"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(24),
});

export const adminListProjectsQuery = listProjectsQuery.extend({
  publishStatus: z.enum(publishStatus.enumValues).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

const imageInput = z.object({
  url: z.string().url(),
  publicId: z.string().optional(),
  caption: z.string().max(240).optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});

export const createProjectBody = z.object({
  title: z.string().trim().min(2).max(160),
  slug: z.string().trim().min(2).max(90).optional(),
  category: z.enum(projectCategory.enumValues),
  client: z.string().trim().max(160).optional(),
  location: z.string().trim().max(160).optional(),
  year: z.number().int().min(1990).max(2100).optional(),
  summary: z.string().trim().max(400).optional(),
  body: z.string().max(20000).optional(),
  coverImageUrl: z.string().url().optional(),
  coverImagePublicId: z.string().optional(),
  invoiceUrl: z.string().url().optional(),
  invoicePublicId: z.string().optional(),
  status: z.enum(projectStatus.enumValues).default("COMPLETED"),
  publishStatus: z.enum(publishStatus.enumValues).default("DRAFT"),
  featured: z.boolean().default(false),
  sortOrder: z.number().int().optional(),
  meta: z.record(z.string(), z.string()).default({}),
  servicesUsed: z.array(z.string().trim().min(1)).default([]),
  scopeItems: z.array(z.string().trim().min(1)).default([]),
  images: z.array(imageInput).default([]),
});

export const updateProjectBody = createProjectBody.partial();

export const reorderBody = z.object({
  items: z.array(z.object({ id: z.string(), sortOrder: z.number().int() })).min(1),
});

export const addImageBody = imageInput;

export type ListProjectsQuery = z.infer<typeof listProjectsQuery>;
export type CreateProjectBody = z.infer<typeof createProjectBody>;
