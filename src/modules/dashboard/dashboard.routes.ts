import { and, desc, eq, gte, sql } from "drizzle-orm";
import { Router } from "express";
import { db } from "../../db/client.js";
import { enquiries, invoices, projects, promotions, quotations } from "../../db/schema.js";
import { asyncHandler, sendOk } from "../../lib/http.js";
import { authRequired } from "../../middleware/auth.js";

export const adminDashboardRouter = Router();
adminDashboardRouter.use(authRequired);

adminDashboardRouter.get(
  "/overview",
  asyncHandler(async (_req, res) => {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);
    const now = new Date();

    const [
      [enquiriesThisMonth],
      [newEnquiries],
      [ongoing],
      [openQuotations],
      [quotationPipeline],
      [unpaidInvoices],
      [livePromos],
      recentEnquiries,
      recentDocs,
    ] = await Promise.all([
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(enquiries)
        .where(gte(enquiries.createdAt, startOfMonth)),
      db.select({ n: sql<number>`count(*)::int` }).from(enquiries).where(eq(enquiries.status, "NEW")),
      db.select({ n: sql<number>`count(*)::int` }).from(projects).where(eq(projects.status, "ONGOING")),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(quotations)
        .where(sql`${quotations.status} in ('DRAFT','SENT')`),
      db
        .select({ sum: sql<string>`coalesce(sum(${quotations.total}),0)` })
        .from(quotations)
        .where(sql`${quotations.status} in ('DRAFT','SENT')`),
      db
        .select({ sum: sql<string>`coalesce(sum(${invoices.total} - ${invoices.amountPaid}),0)` })
        .from(invoices)
        .where(sql`${invoices.status} in ('SENT','PARTIALLY_PAID','OVERDUE')`),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(promotions)
        .where(
          and(
            eq(promotions.active, true),
            sql`(${promotions.endsAt} is null or ${promotions.endsAt} > ${now})`,
          ),
        ),
      db.select().from(enquiries).orderBy(desc(enquiries.createdAt)).limit(6),
      db
        .select({
          id: quotations.id,
          number: quotations.number,
          clientName: quotations.clientName,
          subject: quotations.subject,
          total: quotations.total,
          status: quotations.status,
          issueDate: quotations.issueDate,
        })
        .from(quotations)
        .orderBy(desc(quotations.createdAt))
        .limit(6),
    ]);

    sendOk(res, {
      stats: {
        enquiriesThisMonth: enquiriesThisMonth?.n ?? 0,
        newEnquiries: newEnquiries?.n ?? 0,
        ongoingProjects: ongoing?.n ?? 0,
        openQuotations: openQuotations?.n ?? 0,
        quotationPipeline: quotationPipeline?.sum ?? "0",
        outstandingInvoices: unpaidInvoices?.sum ?? "0",
        livePromotions: livePromos?.n ?? 0,
      },
      recentEnquiries,
      recentQuotations: recentDocs,
    });
  }),
);
