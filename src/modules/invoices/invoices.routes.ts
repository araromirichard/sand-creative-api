import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../../db/client.js";
import { invoiceItems, invoiceStatus, invoices, quotations } from "../../db/schema.js";
import { env } from "../../env.js";
import { toDocInput } from "../../lib/documents.js";
import { mailLayout, sendMail } from "../../lib/email.js";
import { AppError, asyncHandler, sendList, sendOk } from "../../lib/http.js";
import { amountInWords, computeTotals, toNum } from "../../lib/money.js";
import { previewNumber, suggestNumber } from "../../lib/numbering.js";
import { renderHtmlToPdf } from "../../lib/pdf.js";
import { authRequired } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { renderDocumentHtml } from "../../templates/document.js";

export const adminInvoicesRouter = Router();
adminInvoicesRouter.use(authRequired);

const itemInput = z.object({
  description: z.string().trim().min(1).max(400),
  qty: z.coerce.number().min(0).default(1),
  unitCost: z.coerce.number().min(0).default(0),
});

const upsertBody = z.object({
  number: z.string().trim().max(60).optional(),
  status: z.enum(invoiceStatus.enumValues).optional(),
  quotationId: z.string().optional().nullable(),
  clientId: z.string().optional(),
  clientName: z.string().trim().min(1).max(200),
  clientAddress: z.string().trim().max(400).optional(),
  clientPhone: z.string().trim().max(60).optional(),
  clientEmail: z.string().trim().email().max(200).optional().or(z.literal("")),
  subject: z.string().trim().min(2).max(300),
  issueDate: z.coerce.date().optional(),
  dueDate: z.coerce.date().optional(),
  currency: z.string().trim().length(3).default("NGN"),
  vatRate: z.coerce.number().min(0).max(100).default(env.DEFAULT_VAT_RATE),
  vatInclusive: z.boolean().default(false),
  notes: z.string().max(4000).optional(),
  bankAccountName: z.string().max(200).optional(),
  bankAccountNumber: z.string().max(60).optional(),
  bankName: z.string().max(120).optional(),
  tin: z.string().max(60).optional(),
  items: z.array(itemInput).min(1),
});

async function loadFull(id: string) {
  const [row] = await db.select().from(invoices).where(eq(invoices.id, id)).limit(1);
  if (!row) throw AppError.notFound("Invoice not found");
  const [items, quotationRow] = await Promise.all([
    db.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, id)).orderBy(invoiceItems.position),
    row.quotationId
      ? db.select({ number: quotations.number }).from(quotations).where(eq(quotations.id, row.quotationId)).limit(1)
      : Promise.resolve([]),
  ]);
  return { ...row, items, quotationNumber: (quotationRow as { number: string }[])[0]?.number ?? null };
}

const asDocItems = (items: Awaited<ReturnType<typeof loadFull>>["items"]) =>
  items.map((i) => ({
    position: i.position,
    description: i.description,
    qty: i.qty,
    unitCost: i.unitCost,
    lineTotal: i.lineTotal,
  }));

const listQuery = z.object({
  status: z.enum(invoiceStatus.enumValues).optional(),
  q: z.string().trim().min(1).max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

adminInvoicesRouter.get(
  "/",
  validate({ query: listQuery }),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as z.infer<typeof listQuery>;
    const filters = [];
    if (q.status) filters.push(eq(invoices.status, q.status));
    if (q.q) {
      const t = `%${q.q}%`;
      filters.push(or(ilike(invoices.number, t), ilike(invoices.clientName, t), ilike(invoices.subject, t))!);
    }
    const where = filters.length ? and(...filters) : undefined;
    const [rows, [countRow]] = await Promise.all([
      db
        .select()
        .from(invoices)
        .where(where)
        .orderBy(desc(invoices.issueDate), desc(invoices.createdAt))
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize),
      db.select({ count: sql<number>`count(*)::int` }).from(invoices).where(where),
    ]);
    sendList(res, rows, { total: countRow?.count ?? 0, page: q.page, pageSize: q.pageSize });
  }),
);

adminInvoicesRouter.get(
  "/next-number",
  validate({ query: z.object({ client: z.string().default("Client") }) }),
  asyncHandler(async (req, res) => {
    const client = String((req.query as { client?: string }).client ?? "Client");
    sendOk(res, { number: await previewNumber(db, "INVOICE", client) });
  }),
);

adminInvoicesRouter.post(
  "/",
  validate({ body: upsertBody }),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof upsertBody>;
    const totals = computeTotals(body.items, body.vatRate, body.vatInclusive);
    const issueDate = body.issueDate ?? new Date();
    const number = body.number?.trim() || (await suggestNumber(db, "INVOICE", body.clientName, issueDate));

    const created = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(invoices)
        .values({
          number,
          status: body.status ?? "DRAFT",
          quotationId: body.quotationId ?? null,
          clientId: body.clientId,
          clientName: body.clientName,
          clientAddress: body.clientAddress,
          clientPhone: body.clientPhone,
          clientEmail: body.clientEmail || null,
          subject: body.subject,
          issueDate,
          dueDate: body.dueDate,
          currency: body.currency,
          vatRate: String(body.vatRate),
          vatInclusive: body.vatInclusive,
          subtotal: totals.subtotal,
          vatAmount: totals.vatAmount,
          total: totals.total,
          amountInWords: amountInWords(totals.total, body.currency),
          notes: body.notes,
          bankAccountName: body.bankAccountName,
          bankAccountNumber: body.bankAccountNumber,
          bankName: body.bankName,
          tin: body.tin,
          createdById: req.admin?.id,
        })
        .returning();
      await tx.insert(invoiceItems).values(
        body.items.map((it, i) => ({
          invoiceId: row!.id,
          position: i,
          description: it.description,
          qty: String(it.qty),
          unitCost: String(it.unitCost),
          lineTotal: totals.lineTotals[i] ?? "0",
        })),
      );
      return row!;
    });
    sendOk(res, await loadFull(created.id), 201);
  }),
);

adminInvoicesRouter.get("/:id", asyncHandler(async (req, res) => sendOk(res, await loadFull(req.params.id))));

adminInvoicesRouter.patch(
  "/:id",
  validate({ body: upsertBody.partial({ items: true }).extend({ items: z.array(itemInput).min(1).optional() }) }),
  asyncHandler(async (req, res) => {
    const body = req.body as Partial<z.infer<typeof upsertBody>>;
    const [current] = await db.select().from(invoices).where(eq(invoices.id, req.params.id)).limit(1);
    if (!current) throw AppError.notFound("Invoice not found");

    const patch: Record<string, unknown> = { ...body };
    delete patch.items;
    if (body.vatRate != null) patch.vatRate = String(body.vatRate);

    if (body.items) {
      const rate = body.vatRate ?? Number.parseFloat(current.vatRate);
      const inclusive = body.vatInclusive ?? current.vatInclusive;
      const totals = computeTotals(body.items, rate, inclusive);
      Object.assign(patch, {
        subtotal: totals.subtotal,
        vatAmount: totals.vatAmount,
        total: totals.total,
        amountInWords: amountInWords(totals.total, body.currency ?? current.currency),
      });
      await db.transaction(async (tx) => {
        await tx.update(invoices).set(patch).where(eq(invoices.id, current.id));
        await tx.delete(invoiceItems).where(eq(invoiceItems.invoiceId, current.id));
        await tx.insert(invoiceItems).values(
          body.items!.map((it, i) => ({
            invoiceId: current.id,
            position: i,
            description: it.description,
            qty: String(it.qty),
            unitCost: String(it.unitCost),
            lineTotal: totals.lineTotals[i] ?? "0",
          })),
        );
      });
    } else {
      await db.update(invoices).set(patch).where(eq(invoices.id, current.id));
    }
    sendOk(res, await loadFull(current.id));
  }),
);

adminInvoicesRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const [row] = await db.delete(invoices).where(eq(invoices.id, req.params.id)).returning();
    if (!row) throw AppError.notFound("Invoice not found");
    sendOk(res, { ok: true });
  }),
);

/** Record a payment (partial or full) and roll the status forward. */
adminInvoicesRouter.post(
  "/:id/payments",
  validate({ body: z.object({ amount: z.coerce.number().positive(), paidAt: z.coerce.date().optional() }) }),
  asyncHandler(async (req, res) => {
    const { amount, paidAt } = req.body as { amount: number; paidAt?: Date };
    const full = await loadFull(req.params.id);
    const newPaid = toNum(full.amountPaid) + amount;
    const total = toNum(full.total);
    const status = newPaid >= total - 0.005 ? "PAID" : "PARTIALLY_PAID";
    const [row] = await db
      .update(invoices)
      .set({
        amountPaid: newPaid.toFixed(2),
        status,
        paidAt: status === "PAID" ? (paidAt ?? new Date()) : full.paidAt,
      })
      .where(eq(invoices.id, full.id))
      .returning();
    sendOk(res, row);
  }),
);

adminInvoicesRouter.post(
  "/:id/status",
  validate({ body: z.object({ status: z.enum(invoiceStatus.enumValues) }) }),
  asyncHandler(async (req, res) => {
    const { status } = req.body as { status: (typeof invoiceStatus.enumValues)[number] };
    const [row] = await db
      .update(invoices)
      .set({ status, ...(status === "PAID" ? { paidAt: new Date() } : {}) })
      .where(eq(invoices.id, req.params.id))
      .returning();
    if (!row) throw AppError.notFound("Invoice not found");
    sendOk(res, row);
  }),
);

adminInvoicesRouter.get(
  "/:id/pdf",
  validate({ query: z.object({ download: z.enum(["0", "1"]).default("0") }) }),
  asyncHandler(async (req, res) => {
    const full = await loadFull(req.params.id);
    const html = renderDocumentHtml(toDocInput("INVOICE", full, asDocItems(full.items)));
    const pdf = await renderHtmlToPdf(html);
    const download = (req.query as { download?: string }).download === "1";
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `${download ? "attachment" : "inline"}; filename="${full.number.replace(/[^\w.-]+/g, "_")}.pdf"`,
    );
    res.send(pdf);
  }),
);

adminInvoicesRouter.post(
  "/:id/send",
  validate({ body: z.object({ to: z.string().email().optional(), message: z.string().max(4000).optional() }) }),
  asyncHandler(async (req, res) => {
    const full = await loadFull(req.params.id);
    const to = (req.body as { to?: string }).to || full.clientEmail;
    if (!to) throw AppError.badRequest("No recipient email — add a client email or pass `to`.");
    const html = renderDocumentHtml(toDocInput("INVOICE", full, asDocItems(full.items)));
    const pdf = await renderHtmlToPdf(html);

    const result = await sendMail({
      to,
      replyTo: env.COMPANY_EMAIL,
      subject: `Invoice ${full.number} — ${full.subject}`,
      html: mailLayout(
        `Invoice ${full.number}`,
        `<p style="font-size:15px;line-height:1.7">Please find attached invoice <strong>${full.number}</strong> for ${full.subject}.${
          full.dueDate ? ` Payment is due by ${full.dueDate.toDateString()}.` : ""
        }</p>`,
      ),
      attachments: [{ filename: `${full.number.replace(/[^\w.-]+/g, "_")}.pdf`, content: pdf }],
    });

    await db
      .update(invoices)
      .set({ status: full.status === "DRAFT" ? "SENT" : full.status, sentAt: new Date() })
      .where(eq(invoices.id, full.id));

    sendOk(res, { ok: true, mailId: result.id, mailSkipped: result.skipped });
  }),
);
