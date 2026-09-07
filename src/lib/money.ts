import numberToWords from "number-to-words";

/** Round half-up to 2dp and return a fixed string suitable for numeric columns. */
export const money = (n: number): string => (Math.round((n + Number.EPSILON) * 100) / 100).toFixed(2);

export const toNum = (v: string | number | null | undefined): number => {
  if (v == null) return 0;
  const n = typeof v === "number" ? v : Number.parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

export interface LineInput {
  qty: string | number;
  unitCost: string | number;
}

export interface Totals {
  subtotal: string;
  vatAmount: string;
  total: string;
  lineTotals: string[];
}

/**
 * Compute line totals + document totals.
 * When `vatInclusive` is true the line prices already contain VAT, so we
 * back it out; otherwise VAT is added on top of the subtotal.
 */
export function computeTotals(
  lines: LineInput[],
  vatRatePct: string | number,
  vatInclusive = false,
): Totals {
  const rate = toNum(vatRatePct) / 100;
  const lineTotals = lines.map((l) => toNum(l.qty) * toNum(l.unitCost));
  const gross = lineTotals.reduce((a, b) => a + b, 0);

  let subtotal: number;
  let vatAmount: number;
  let total: number;

  if (vatInclusive) {
    total = gross;
    subtotal = rate > 0 ? gross / (1 + rate) : gross;
    vatAmount = total - subtotal;
  } else {
    subtotal = gross;
    vatAmount = subtotal * rate;
    total = subtotal + vatAmount;
  }

  return {
    subtotal: money(subtotal),
    vatAmount: money(vatAmount),
    total: money(total),
    lineTotals: lineTotals.map(money),
  };
}

const CURRENCY_WORDS: Record<string, { major: string; minor: string }> = {
  NGN: { major: "Naira", minor: "Kobo" },
  USD: { major: "Dollars", minor: "Cents" },
  GBP: { major: "Pounds", minor: "Pence" },
  EUR: { major: "Euros", minor: "Cents" },
};

/** "Nine million, seven hundred and twenty-eight thousand … Naira only" */
export function amountInWords(amount: string | number, currency = "NGN"): string {
  const value = toNum(amount);
  const words = CURRENCY_WORDS[currency] ?? { major: currency, minor: "Cents" };
  const major = Math.floor(value);
  const minor = Math.round((value - major) * 100);

  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  let out = cap(numberToWords.toWords(major)).replace(/,/g, ", ");
  out += ` ${words.major}`;
  if (minor > 0) out += ` and ${numberToWords.toWords(minor)} ${words.minor}`;
  return `${out} only`;
}

const CURRENCY_SYMBOL: Record<string, string> = { NGN: "₦", USD: "$", GBP: "£", EUR: "€" };

export const currencySymbol = (currency = "NGN") => CURRENCY_SYMBOL[currency] ?? "";

export const formatMoney = (amount: string | number, currency = "NGN") =>
  `${currencySymbol(currency)}${toNum(amount).toLocaleString("en-NG", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
