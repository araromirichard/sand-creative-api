import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../../db/client.js";
import {
  invoiceItems,
  invoices,
  quotationItems,
  quotationStatus,
  quotations,
} from "../../db/schema.js";
import { env } from "../../env.js";
import { toDocInput } from "../../lib/documents.js";
import { mailLayout, sendMail } from "../../lib/email.js";
import { AppError, asyncHandler, sendList, sendOk } from "../../lib/http.js";
import { amountInWords, computeTotals } from "../../lib/money.js";
import { previewNumber, suggestNumber } from "../../lib/numbering.js";
import { renderHtmlToPdf } from "../../lib/pdf.js";
import { renderDocumentHtml } from "../../templates/document.js";
import { authRequired } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";

export const adminQuotationsRouter = Router();
adminQuotationsRouter.use(authRequired);

const itemInput = z.object({
  description: z.string().trim().min(1).max(400),
  qty: z.coerce.number().min(0).default(1),
  unitCost: z.coerce.number().min(0).default(0),
});

const upsertBody = z.object({
  number: z.string().trim().max(60).optional(),
  status: z.enum(quotationStatus.enumValues).optional(),
  clientId: z.string().optional(),
  clientName: z.string().trim().min(1).max(200),
  clientAddress: z.string().trim().max(400).optional(),
  clientPhone: z.string().trim().max(60).optional(),
  clientEmail: z.string().trim().email().max(200).optional().or(z.literal("")),
  subject: z.string().trim().min(2).max(300),
  issueDate: z.coerce.date().optional(),
  validUntil: z.coerce.date().optional(),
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
  const [row] = await db.select().from(quotations).where(eq(quotations.id, id)).limit(1);
  if (!row) throw AppError.notFound("Quotation not found");
  const items = await db
    .select()
    .from(quotationItems)
    .where(eq(quotationItems.quotationId, id))
    .orderBy(quotationItems.position);
  return { ...row, items };
}

function priceOut(body: z.infer<typeof upsertBody>) {
  const totals = computeTotals(body.items, body.vatRate, body.vatInclusive);
  const items = body.items.map((it, i) => ({
    position: i,
    description: it.description,
    qty: String(it.qty),
    unitCost: String(it.unitCost),
    lineTotal: totals.lineTotals[i] ?? "0",
  }));
  return { totals, items };
}

/* -------- list -------- */
const listQuery = z.object({
  status: z.enum(quotationStatus.enumValues).optional(),
  q: z.string().trim().min(1).max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

adminQuotationsRouter.get(
  "/",
  validate({ query: listQuery }),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as z.infer<typeof listQuery>;
    const filters = [];
    if (q.status) filters.push(eq(quotations.status, q.status));
    if (q.q) {
      const t = `%${q.q}%`;
      filters.push(or(ilike(quotations.number, t), ilike(quotations.clientName, t), ilike(quotations.subject, t))!);
    }
    const where = filters.length ? and(...filters) : undefined;
    const [rows, [countRow]] = await Promise.all([
      db
        .select()
        .from(quotations)
        .where(where)
        .orderBy(desc(quotations.issueDate), desc(quotations.createdAt))
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize),
      db.select({ count: sql<number>`count(*)::int` }).from(quotations).where(where),
    ]);
    sendList(res, rows, { total: countRow?.count ?? 0, page: q.page, pageSize: q.pageSize });
  }),
);

/** Suggest the next auto-formatted number for a given client. */
adminQuotationsRouter.get(
  "/next-number",
  validate({ query: z.object({ client: z.string().default("Client") }) }),
  asyncHandler(async (req, res) => {
    const client = String((req.query as { client?: string }).client ?? "Client");
    sendOk(res, { number: await previewNumber(db, "QUOTATION", client) });
  }),
);

/* -------- create -------- */
adminQuotationsRouter.post(
  "/",
  validate({ body: upsertBody }),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof upsertBody>;
    const { totals, items } = priceOut(body);
    const issueDate = body.issueDate ?? new Date();
    const number = body.number?.trim() || (await suggestNumber(db, "QUOTATION", body.clientName, issueDate));

    const created = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(quotations)
        .values({
          number,
          status: body.status ?? "DRAFT",
          clientId: body.clientId,
          clientName: body.clientName,
          clientAddress: body.clientAddress,
          clientPhone: body.clientPhone,
          clientEmail: body.clientEmail || null,
          subject: body.subject,
          issueDate,
          validUntil: body.validUntil,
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
      await tx.insert(quotationItems).values(items.map((it) => ({ ...it, quotationId: row!.id })));
      return row!;
    });

    sendOk(res, await loadFull(created.id), 201);
  }),
);

adminQuotationsRouter.get("/:id", asyncHandler(async (req, res) => sendOk(res, await loadFull(req.params.id))));

/* -------- update -------- */
adminQuotationsRouter.patch(
  "/:id",
  validate({ body: upsertBody.partial({ items: true }).extend({ items: z.array(itemInput).min(1).optional() }) }),
  asyncHandler(async (req, res) => {
    const body = req.body as Partial<z.infer<typeof upsertBody>>;
    const [current] = await db.select().from(quotations).where(eq(quotations.id, req.params.id)).limit(1);
    if (!current) throw AppError.notFound("Quotation not found");

    const patch: Record<string, unknown> = { ...body };
    delete patch.items;
    if (body.vatRate != null) patch.vatRate = String(body.vatRate);

    if (body.items) {
      const rate = body.vatRate ?? Number.parseFloat(current.vatRate);
      const inclusive = body.vatInclusive ?? current.vatInclusive;
      const totals = computeTotals(body.items, rate, inclusive);
      patch.subtotal = totals.subtotal;
      patch.vatAmount = totals.vatAmount;
      patch.total = totals.total;
      patch.amountInWords = amountInWords(totals.total, body.currency ?? current.currency);
      await db.transaction(async (tx) => {
        await tx.update(quotations).set(patch).where(eq(quotations.id, current.id));
        await tx.delete(quotationItems).where(eq(quotationItems.quotationId, current.id));
        await tx.insert(quotationItems).values(
          body.items!.map((it, i) => ({
            quotationId: current.id,
            position: i,
            description: it.description,
            qty: String(it.qty),
            unitCost: String(it.unitCost),
            lineTotal: totals.lineTotals[i] ?? "0",
          })),
        );
      });
    } else {
      await db.update(quotations).set(patch).where(eq(quotations.id, current.id));
    }
    sendOk(res, await loadFull(current.id));
  }),
);

adminQuotationsRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const [row] = await db.delete(quotations).where(eq(quotations.id, req.params.id)).returning();
    if (!row) throw AppError.notFound("Quotation not found");
    sendOk(res, { ok: true });
  }),
);

/* -------- pdf (preview = inline, download = attachment) -------- */
adminQuotationsRouter.get(
  "/:id/pdf",
  validate({ query: z.object({ download: z.enum(["0", "1"]).default("0") }) }),
  asyncHandler(async (req, res) => {
    const full = await loadFull(req.params.id);
    const html = renderDocumentHtml(
      toDocInput("QUOTATION", full, full.items.map((i) => ({
        position: i.position,
        description: i.description,
        qty: i.qty,
        unitCost: i.unitCost,
        lineTotal: i.lineTotal,
      }))),
    );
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

/* -------- send by email -------- */
adminQuotationsRouter.post(
  "/:id/send",
  validate({ body: z.object({ to: z.string().email().optional(), message: z.string().max(4000).optional() }) }),
  asyncHandler(async (req, res) => {
    const full = await loadFull(req.params.id);
    const to = (req.body as { to?: string }).to || full.clientEmail;
    if (!to) throw AppError.badRequest("No recipient email — add a client email or pass `to`.");

    const html = renderDocumentHtml(
      toDocInput("QUOTATION", full, full.items.map((i) => ({
        position: i.position, description: i.description, qty: i.qty, unitCost: i.unitCost, lineTotal: i.lineTotal,
      }))),
    );
    const pdf = await renderHtmlToPdf(html);
    const custom = (req.body as { message?: string }).message;

    const result = await sendMail({
      to,
      replyTo: env.COMPANY_EMAIL,
      subject: `Quotation ${full.number} — ${full.subject}`,
      html: mailLayout(
        `Quotation ${full.number}`,
        `<p style="font-size:15px;line-height:1.7">${
          custom
            ? custom.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!).replace(/\n/g, "<br>")
            : `Please find attached our quotation for <strong>${full.subject}</strong>. It is valid until ${
                full.validUntil ? full.validUntil.toDateString() : "the date shown on the document"
              }.`
        }</p>`,
      ),
      attachments: [{ filename: `${full.number.replace(/[^\w.-]+/g, "_")}.pdf`, content: pdf }],
    });

    await db
      .update(quotations)
      .set({ status: full.status === "DRAFT" ? "SENT" : full.status, sentAt: new Date() })
      .where(eq(quotations.id, full.id));

    sendOk(res, { ok: true, mailId: result.id, mailSkipped: result.skipped });
  }),
);

/* -------- convert to invoice -------- */
adminQuotationsRouter.post(
  "/:id/convert-to-invoice",
  validate({ body: z.object({ dueInDays: z.coerce.number().int().min(0).max(365).default(14) }) }),
  asyncHandler(async (req, res) => {
    const full = await loadFull(req.params.id);
    if (full.convertedInvoiceId) {
      throw AppError.conflict("This quotation has already been converted to an invoice.", {
        invoiceId: full.convertedInvoiceId,
      });
    }
    const dueInDays = (req.body as { dueInDays: number }).dueInDays;
    const issueDate = new Date();
    const dueDate = new Date(issueDate.getTime() + dueInDays * 86_400_000);
    const number = await suggestNumber(db, "INVOICE", full.clientName, issueDate);

    const invoice = await db.transaction(async (tx) => {
      const [inv] = await tx
        .insert(invoices)
        .values({
          number,
          status: "DRAFT",
          quotationId: full.id,
          clientId: full.clientId,
          clientName: full.clientName,
          clientAddress: full.clientAddress,
          clientPhone: full.clientPhone,
          clientEmail: full.clientEmail,
          subject: full.subject,
          issueDate,
          dueDate,
          currency: full.currency,
          vatRate: full.vatRate,
          vatInclusive: full.vatInclusive,
          subtotal: full.subtotal,
          vatAmount: full.vatAmount,
          total: full.total,
          amountInWords: full.amountInWords,
          notes: full.notes,
          bankAccountName: full.bankAccountName,
          bankAccountNumber: full.bankAccountNumber,
          bankName: full.bankName,
          tin: full.tin,
          createdById: req.admin?.id,
        })
        .returning();
      await tx.insert(invoiceItems).values(
        full.items.map((it) => ({
          invoiceId: inv!.id,
          position: it.position,
          description: it.description,
          qty: it.qty,
          unitCost: it.unitCost,
          lineTotal: it.lineTotal,
        })),
      );
      await tx
        .update(quotations)
        .set({ status: "ACCEPTED", acceptedAt: new Date(), convertedInvoiceId: inv!.id })
        .where(eq(quotations.id, full.id));
      return inv!;
    });

    sendOk(res, { ok: true, invoiceId: invoice.id, number: invoice.number }, 201);
  }),
);
