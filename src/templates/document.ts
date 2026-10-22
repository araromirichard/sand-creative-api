/**
 * HTML template for quotations & invoices.
 * Matches the layout of the client's existing quotation PDF:
 *  - Montserrat throughout, Letter page, ~0.75in side margins
 *  - logo top-right, blue "Bill to" label, bold label/value meta block
 *  - centred uppercase "<KIND> FOR <SUBJECT>" title
 *  - black table header, zebra rows, VAT + TOTAL summary rows
 *  - amount-in-words line, Notes/Terms bank block
 *  - contact footer on every page over a faint blue brush
 */

import { SAND_LOCKUP_DATA_URI } from "./logo.data.js";

export interface DocItem {
  position: number;
  description: string;
  qty: string | number;
  unitCost: string | number;
  lineTotal: string | number;
}

export interface DocInput {
  kind: "QUOTATION" | "INVOICE";
  number: string;
  status?: string | null;
  issueDate: Date;
  validUntil?: Date | null;
  dueDate?: Date | null;

  clientName: string;
  clientAddress?: string | null;
  clientPhone?: string | null;
  clientEmail?: string | null;

  subject: string;
  currency: string;
  vatRatePct: string | number;

  items: DocItem[];
  subtotal: string | number;
  vatAmount: string | number;
  total: string | number;
  amountPaid?: string | number | null;
  amountInWords?: string | null;
  notes?: string | null;

  bank: { accountName: string; accountNumber: string; bankName: string; tin: string };
  company: {
    phone1: string;
    phone2?: string;
    email: string;
    portfolioUrl: string;
    address: string;
  };
}

const SYMBOL: Record<string, string> = { NGN: "₦", USD: "$", GBP: "£", EUR: "€" };

const esc = (s: unknown): string =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string,
  );

const num = (v: string | number | null | undefined): string => {
  const n = typeof v === "number" ? v : Number.parseFloat(String(v ?? "0"));
  if (!Number.isFinite(n)) return "0";
  return n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
};

const qtyFmt = (v: string | number): string => {
  const n = typeof v === "number" ? v : Number.parseFloat(String(v));
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
};

const dateFmt = (d: Date): string =>
  d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });

export function renderDocumentHtml(doc: DocInput): string {
  const sym = SYMBOL[doc.currency] ?? "";
  const kindWord = doc.kind === "QUOTATION" ? "Quotation" : "Invoice";
  const numberLabel = `${kindWord} №:`;
  const dateLabel = `${kindWord} Date:`;
  const secondLabel = doc.kind === "QUOTATION" ? "Valid Till:" : "Due Date:";
  const secondDate = doc.kind === "QUOTATION" ? doc.validUntil : doc.dueDate;

  const amountPaid = Number.parseFloat(String(doc.amountPaid ?? "0")) || 0;
  const balanceDue = (Number.parseFloat(String(doc.total)) || 0) - amountPaid;
  const amountDueLabel = doc.kind === "QUOTATION" ? "Amount Due:" : "Balance Due:";
  const amountDueValue = doc.kind === "QUOTATION" ? doc.total : balanceDue;

  const rows = doc.items
    .map(
      (it, i) => `
      <tr>
        <td class="c-num">${i + 1}.</td>
        <td>${esc(it.description)}</td>
        <td class="c-qty">${qtyFmt(it.qty)}</td>
        <td class="c-money">${num(it.unitCost)}</td>
        <td class="c-money">${num(it.lineTotal)}</td>
      </tr>`,
    )
    .join("");

  const paidRow =
    doc.kind === "INVOICE" && amountPaid > 0
      ? `<tr class="sum"><td colspan="3" class="sp"></td><td class="lbl">Amount Paid</td><td class="c-money">${num(amountPaid)}</td></tr>
         <tr class="sum grey"><td colspan="3" class="sp"></td><td class="lbl">Balance Due</td><td class="c-money">${num(balanceDue)}</td></tr>`
      : "";

  const words = doc.amountInWords ? ` (${esc(doc.amountInWords)})` : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap">
<style>
  @page { size: Letter; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    font-family: "Montserrat", Arial, Helvetica, sans-serif;
    color: #0a0a0a; font-size: 10px; line-height: 1.45;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .page { position: relative; width: 8.5in; min-height: 11in; padding: 0.5in 0.75in 1.15in; }

  .logo { position: absolute; top: 0.5in; right: 0.75in; }
  .logo img { height: 46px; width: auto; display: block; }

  .meta { display: flex; justify-content: space-between; gap: 40px; margin-top: 1.15in; }
  .meta .bill .lbl { color: #2c7fce; font-weight: 600; margin-bottom: 3px; }
  .meta .bill .name { font-weight: 700; }
  .meta .bill .addr { margin-top: 14px; white-space: pre-line; }
  .meta .bill .phone { margin-top: 14px; }
  .meta .right { min-width: 2.7in; }
  .meta .right .line { display: flex; }
  .meta .right .line .k { font-weight: 700; width: 1.35in; }
  .meta .right .line .v { }
  .meta .right .line .v.strong { font-weight: 700; }

  .title { text-align: center; font-weight: 700; font-size: 11px; text-transform: uppercase;
           letter-spacing: 0.01em; margin: 34px 0 6px; }

  table.items { width: 100%; border-collapse: collapse; }
  table.items th {
    background: #000; color: #fff; font-weight: 700; text-align: left;
    padding: 7px 9px; font-size: 10px; border: 1px solid #000;
  }
  table.items td { padding: 7px 9px; border: 1px solid #c9c9c9; vertical-align: top; }
  table.items tbody tr:nth-child(odd) td { background: #e9e9e9; }
  table.items tbody tr:nth-child(even) td { background: #fff; }
  .c-num { width: 30px; font-weight: 700; }
  .c-qty { width: 40px; text-align: center; }
  .c-money { width: 96px; text-align: center; white-space: nowrap; }
  th.c-qty, th.c-money { text-align: center; }

  table.items tr.sum td { background: #fff; border: 1px solid #c9c9c9; font-weight: 700; }
  table.items tr.sum.grey td { background: #e9e9e9; }
  table.items tr.sum td.sp { border: none; background: transparent; }
  table.items tr.sum td.lbl { text-align: right; }

  .words { font-weight: 700; margin-top: 12px; }

  .notes { margin-top: 30px; }
  .notes h4 { font-weight: 700; margin-bottom: 4px; }
  .notes .b { font-weight: 700; }
  .notes .free { margin-top: 10px; white-space: pre-line; }

  .footer {
    position: absolute; left: 0; right: 0; bottom: 0.32in; padding: 0 0.75in;
    font-size: 8.5px; color: #2b2b2b;
  }
  .footer .brush { position: absolute; left: 0; right: 0; bottom: -0.06in; height: 0.62in;
    background: linear-gradient(90deg, rgba(115,171,255,0.28), rgba(115,171,255,0.05) 60%, transparent);
    filter: blur(1px); z-index: -1; border-radius: 40% 60% 55% 45%; }
  .footer .row { display: flex; align-items: center; gap: 8px; margin: 2px 0; }
  .footer .ic { width: 12px; height: 12px; flex: none; color: #1f3a93; }

  .status-tag { position: absolute; top: 0.52in; left: 0.75in; border: 1.5px solid; padding: 3px 10px;
    font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; font-size: 9px; border-radius: 3px; }
  .status-paid { color: #1f7a1f; border-color: #1f7a1f; }
  .status-void { color: #b23a3a; border-color: #b23a3a; }

  .watermark {
    position: absolute; top: 50%; left: 50%;
    transform: translate(-50%, -50%) rotate(-45deg);
    font-size: 160px; font-weight: 900; letter-spacing: 0.12em;
    color: rgba(31, 122, 31, 0.13); text-transform: uppercase;
    white-space: nowrap; pointer-events: none; user-select: none; z-index: 50;
  }
</style>
</head>
<body>
<div class="page">
  <div class="logo">
    <img src="${SAND_LOCKUP_DATA_URI}" alt="SAND Creative Studios">
  </div>

  ${
    doc.status === "PAID"
      ? '<div class="status-tag status-paid">Paid</div><div class="watermark">PAID</div>'
      : doc.status === "VOID"
        ? '<div class="status-tag status-void">Void</div>'
        : ""
  }

  <div class="meta">
    <div class="bill">
      <div class="lbl">Bill to</div>
      <div class="name">${esc(doc.clientName)}</div>
      ${doc.clientAddress ? `<div class="addr">${esc(doc.clientAddress)}</div>` : ""}
      ${doc.clientPhone ? `<div class="phone">${esc(doc.clientPhone)}</div>` : ""}
    </div>
    <div class="right">
      <div class="line"><span class="k">${numberLabel}</span><span class="v">${esc(doc.number)}</span></div>
      <div class="line"><span class="k">${dateLabel}</span><span class="v">${dateFmt(doc.issueDate)}</span></div>
      ${secondDate ? `<div class="line"><span class="k">${secondLabel}</span><span class="v">${dateFmt(secondDate)}</span></div>` : ""}
      <div class="line"><span class="k">${amountDueLabel}</span><span class="v strong">${sym}${num(amountDueValue)}</span></div>
    </div>
  </div>

  <div class="title">${kindWord} for ${esc(doc.subject)}</div>

  <table class="items">
    <thead>
      <tr>
        <th class="c-num">#</th>
        <th>Items</th>
        <th class="c-qty">Qty</th>
        <th class="c-money">Unit Cost (${sym})</th>
        <th class="c-money">Estimated Total (${sym})</th>
      </tr>
    </thead>
    <tbody>
      ${rows}
      <tr class="sum"><td colspan="3" class="sp"></td><td class="lbl">VAT (${num(doc.vatRatePct)}%)</td><td class="c-money">${num(doc.vatAmount)}</td></tr>
      <tr class="sum grey"><td colspan="3" class="sp"></td><td class="lbl">TOTAL</td><td class="c-money">${num(doc.total)}</td></tr>
      ${paidRow}
    </tbody>
  </table>

  <div class="words">${kindWord.toUpperCase()} TOTAL: ${sym}${num(doc.total)}${words}.</div>

  <div class="notes">
    <h4>Notes/Terms</h4>
    <div>Payment may be made to the account below:</div>
    <div><span class="b">Account Name:</span> ${esc(doc.bank.accountName)}</div>
    <div><span class="b">Account Number:</span> ${esc(doc.bank.accountNumber)}</div>
    <div><span class="b">Bank:</span> ${esc(doc.bank.bankName)}</div>
    <div><span class="b">TIN:</span> ${esc(doc.bank.tin)}</div>
    ${doc.notes ? `<div class="free">${esc(doc.notes)}</div>` : `<div class="free">These fees are inclusive of tax deductions</div>`}
  </div>

  <div class="footer">
    <div class="brush"></div>
    <div class="row"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.7 2.7a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.4-1.4a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2Z"/></svg><span>${esc(doc.company.phone1)}${doc.company.phone2 ? " · " + esc(doc.company.phone2) : ""}</span></div>
    <div class="row"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20Z"/></svg><span>${esc(doc.company.portfolioUrl)}</span></div>
    <div class="row"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg><span>${esc(doc.company.email)}</span></div>
    <div class="row"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg><span>${esc(doc.company.address)}</span></div>
  </div>
</div>
</body>
</html>`;
}
