import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../../db/client.js";
import { enquiries, enquiryStatus } from "../../db/schema.js";
import { env } from "../../env.js";
import { clientIp, hashIp } from "../../lib/hash.js";
import { mailLayout, sendMail } from "../../lib/email.js";
import { AppError, asyncHandler, sendList, sendOk } from "../../lib/http.js";
import { authRequired } from "../../middleware/auth.js";
import { enquiryLimiter, publicLimiter } from "../../middleware/rate-limit.js";
import { validate } from "../../middleware/validate.js";

/* ------------------------------- public ------------------------------- */

export const publicEnquiriesRouter = Router();

const createEnquiryBody = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().max(40).optional(),
  service: z.string().trim().max(120).optional(),
  message: z.string().trim().min(10).max(4000),
  source: z.string().trim().max(80).optional(),
  pagePath: z.string().trim().max(200).optional(),
  // honeypot — must be empty
  company: z.string().max(0).optional(),
});

publicEnquiriesRouter.post(
  "/",
  enquiryLimiter,
  validate({ body: createEnquiryBody }),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof createEnquiryBody>;
    if (body.company) throw AppError.badRequest("Rejected"); // bot

    const [row] = await db
      .insert(enquiries)
      .values({
        name: body.name,
        email: body.email,
        phone: body.phone,
        service: body.service,
        message: body.message,
        source: body.source ?? "quick-modal",
        pagePath: body.pagePath,
        ipHash: hashIp(clientIp(req)),
        userAgent: req.headers["user-agent"]?.slice(0, 400),
      })
      .returning({ id: enquiries.id, createdAt: enquiries.createdAt });

    // Fire-and-forget notification
    void sendMail({
      to: env.ENQUIRY_NOTIFY_TO,
      replyTo: body.email,
      subject: `New enquiry — ${body.service ?? "General"} — ${body.name}`,
      html: mailLayout(
        "New enquiry",
        `<table style="font-size:14px;line-height:1.7">
          <tr><td style="color:#6c665c;padding-right:16px">Name</td><td>${esc(body.name)}</td></tr>
          <tr><td style="color:#6c665c;padding-right:16px">Email</td><td>${esc(body.email)}</td></tr>
          <tr><td style="color:#6c665c;padding-right:16px">Phone</td><td>${esc(body.phone ?? "—")}</td></tr>
          <tr><td style="color:#6c665c;padding-right:16px">Service</td><td>${esc(body.service ?? "—")}</td></tr>
          <tr><td style="color:#6c665c;padding-right:16px;vertical-align:top">Message</td><td>${esc(body.message).replace(/\n/g, "<br>")}</td></tr>
          <tr><td style="color:#6c665c;padding-right:16px">Source</td><td>${esc(body.source ?? "quick-modal")}</td></tr>
        </table>`,
      ),
    }).catch((err) => console.error("[enquiry] notify failed:", err));

    sendOk(res, { id: row?.id, ok: true }, 201);
  }),
);

/* ------------------------------- admin -------------------------------- */

export const adminEnquiriesRouter = Router();
adminEnquiriesRouter.use(authRequired);

const listQuery = z.object({
  status: z.enum(enquiryStatus.enumValues).optional(),
  q: z.string().trim().min(1).max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

adminEnquiriesRouter.get(
  "/",
  validate({ query: listQuery }),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as z.infer<typeof listQuery>;
    const filters = [];
    if (q.status) filters.push(eq(enquiries.status, q.status));
    if (q.q) {
      const term = `%${q.q}%`;
      filters.push(
        or(ilike(enquiries.name, term), ilike(enquiries.email, term), ilike(enquiries.message, term))!,
      );
    }
    const where = filters.length ? and(...filters) : undefined;

    const [rows, [countRow], counts] = await Promise.all([
      db
        .select()
        .from(enquiries)
        .where(where)
        .orderBy(desc(enquiries.createdAt))
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize),
      db.select({ count: sql<number>`count(*)::int` }).from(enquiries).where(where),
      db
        .select({ status: enquiries.status, count: sql<number>`count(*)::int` })
        .from(enquiries)
        .groupBy(enquiries.status),
    ]);

    res.json({
      data: rows,
      meta: {
        total: countRow?.count ?? 0,
        page: q.page,
        pageSize: q.pageSize,
        pageCount: Math.ceil((countRow?.count ?? 0) / q.pageSize),
        statusCounts: Object.fromEntries(counts.map((c) => [c.status, c.count])),
      },
    });
  }),
);

adminEnquiriesRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const [row] = await db.select().from(enquiries).where(eq(enquiries.id, req.params.id)).limit(1);
    if (!row) throw AppError.notFound("Enquiry not found");
    if (row.status === "NEW") {
      await db.update(enquiries).set({ status: "READ" }).where(eq(enquiries.id, row.id));
      row.status = "READ";
    }
    sendOk(res, row);
  }),
);

const patchBody = z.object({
  status: z.enum(enquiryStatus.enumValues).optional(),
  adminNote: z.string().max(4000).optional(),
});

adminEnquiriesRouter.patch(
  "/:id",
  validate({ body: patchBody }),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof patchBody>;
    const [row] = await db
      .update(enquiries)
      .set(body)
      .where(eq(enquiries.id, req.params.id))
      .returning();
    if (!row) throw AppError.notFound("Enquiry not found");
    sendOk(res, row);
  }),
);

const replyBody = z.object({
  subject: z.string().trim().min(2).max(200),
  message: z.string().trim().min(2).max(8000),
});

adminEnquiriesRouter.post(
  "/:id/reply",
  validate({ body: replyBody }),
  asyncHandler(async (req, res) => {
    const { subject, message } = req.body as z.infer<typeof replyBody>;
    const [row] = await db.select().from(enquiries).where(eq(enquiries.id, req.params.id)).limit(1);
    if (!row) throw AppError.notFound("Enquiry not found");

    const result = await sendMail({
      to: row.email,
      replyTo: env.COMPANY_EMAIL,
      subject,
      html: mailLayout(
        subject,
        `<div style="font-size:15px;line-height:1.7">${esc(message).replace(/\n/g, "<br>")}</div>
         <p style="margin-top:24px;color:#6c665c;font-size:13px">— ${esc(req.admin?.name ?? "Sand Creative")}, Sand Creative Limited</p>`,
      ),
    });

    await db
      .update(enquiries)
      .set({ status: "REPLIED", repliedAt: new Date() })
      .where(eq(enquiries.id, row.id));

    sendOk(res, { ok: true, mailId: result.id, mailSkipped: result.skipped });
  }),
);

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
