import { and, eq, sql } from "drizzle-orm";
import type { DB } from "../db/client.js";
import { documentCounters } from "../db/schema.js";

/**
 * Sand hand-formats references like `SCS/LWY-05/05.2026`. We keep the number
 * an editable free-text field but offer a sensible default:
 *   SCS/<CLIENTCODE>-<NN>/<MM>.<YYYY>   (quotation)
 *   SCS-INV-<NN>/<MM>.<YYYY>            (invoice)
 * where NN is a per-year running count for that document kind.
 */
export function clientCode(clientName: string): string {
  const letters = clientName
    .toUpperCase()
    .replace(/[^A-Z ]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  if (letters.length === 0) return "SCS";
  if (letters.length === 1) return letters[0]!.slice(0, 3);
  return letters
    .slice(0, 3)
    .map((w) => w[0])
    .join("");
}

export async function nextSequence(
  db: DB,
  kind: "QUOTATION" | "INVOICE",
  year = new Date().getFullYear(),
): Promise<number> {
  const [row] = await db
    .insert(documentCounters)
    .values({ kind, year, lastValue: 1 })
    .onConflictDoUpdate({
      target: [documentCounters.kind, documentCounters.year],
      set: { lastValue: sql`${documentCounters.lastValue} + 1` },
    })
    .returning({ lastValue: documentCounters.lastValue });
  return row?.lastValue ?? 1;
}

function format(kind: "QUOTATION" | "INVOICE", clientName: string, seq: number, date: Date): string {
  const s = String(seq).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = date.getFullYear();
  return kind === "QUOTATION"
    ? `SCS/${clientCode(clientName)}-${s}/${mm}.${yyyy}`
    : `SCS-INV-${s}/${mm}.${yyyy}`;
}

/** Advances the per-year counter and returns a fresh formatted number. */
export async function suggestNumber(
  db: DB,
  kind: "QUOTATION" | "INVOICE",
  clientName: string,
  date = new Date(),
): Promise<string> {
  return format(kind, clientName, await nextSequence(db, kind, date.getFullYear()), date);
}

/** Read-only preview of the next number — does NOT advance the counter. */
export async function previewNumber(
  db: DB,
  kind: "QUOTATION" | "INVOICE",
  clientName: string,
  date = new Date(),
): Promise<string> {
  const [row] = await db
    .select({ lastValue: documentCounters.lastValue })
    .from(documentCounters)
    .where(and(eq(documentCounters.kind, kind), eq(documentCounters.year, date.getFullYear())))
    .limit(1);
  return format(kind, clientName, (row?.lastValue ?? 0) + 1, date);
}
