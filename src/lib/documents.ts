import { env } from "../env.js";
import type { DocInput, DocItem } from "../templates/document.js";

export const companyBlock = () => ({
  phone1: env.COMPANY_PHONE_1,
  phone2: env.COMPANY_PHONE_2,
  email: env.COMPANY_EMAIL,
  portfolioUrl: env.COMPANY_PORTFOLIO_URL,
  address: env.COMPANY_ADDRESS,
});

export const defaultBank = () => ({
  accountName: env.BANK_ACCOUNT_NAME,
  accountNumber: env.BANK_ACCOUNT_NUMBER,
  bankName: env.BANK_NAME,
  tin: env.COMPANY_TIN,
});

interface DocRow {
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
  vatRate: string;
  subtotal: string;
  vatAmount: string;
  total: string;
  amountPaid?: string | null;
  amountInWords?: string | null;
  notes?: string | null;
  bankAccountName?: string | null;
  bankAccountNumber?: string | null;
  bankName?: string | null;
  tin?: string | null;
}

export function toDocInput(
  kind: "QUOTATION" | "INVOICE",
  row: DocRow,
  items: DocItem[],
): DocInput {
  return {
    kind,
    number: row.number,
    status: row.status,
    issueDate: row.issueDate,
    validUntil: row.validUntil ?? null,
    dueDate: row.dueDate ?? null,
    clientName: row.clientName,
    clientAddress: row.clientAddress ?? null,
    clientPhone: row.clientPhone ?? null,
    clientEmail: row.clientEmail ?? null,
    subject: row.subject,
    currency: row.currency,
    vatRatePct: row.vatRate,
    items,
    subtotal: row.subtotal,
    vatAmount: row.vatAmount,
    total: row.total,
    amountPaid: row.amountPaid ?? null,
    amountInWords: row.amountInWords ?? null,
    notes: row.notes ?? null,
    bank: {
      accountName: row.bankAccountName || env.BANK_ACCOUNT_NAME,
      accountNumber: row.bankAccountNumber || env.BANK_ACCOUNT_NUMBER,
      bankName: row.bankName || env.BANK_NAME,
      tin: row.tin || env.COMPANY_TIN,
    },
    company: companyBlock(),
  };
}
