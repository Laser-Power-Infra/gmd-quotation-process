/** Invoice cover and trail entries of a legal case. Pure: no Prisma import. Extends lib/legalStatus.ts. */
import { isUnderLitigation } from "./legalStatus";

/** "mail_sent" is what the future accounts@ sender writes; nothing sends mail yet. */
export const TRAIL_TYPES = ["filing", "notice", "hearing", "mail_sent", "reply", "payment", "settlement_talk", "other"] as const;
export type TrailType = (typeof TRAIL_TYPES)[number];
export const TRAIL_LABELS: Record<TrailType, string> = {
  filing: "Filing", notice: "Notice sent", hearing: "Hearing", mail_sent: "Mail sent", reply: "Reply received", payment: "Payment received", settlement_talk: "Settlement talk", other: "Other",
};

/** Same key rule as the ledger joins: trim, collapse spaces, upper-case. */
export const vrKey = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim().toUpperCase();

/** No covered invoices listed = the case covers the whole client. */
export function isInvoiceUnderLitigation(status: string | null | undefined, covered: ReadonlySet<string> | undefined, vrNo: string | null | undefined): boolean {
  if (!isUnderLitigation(status)) return false;
  return !covered || covered.size === 0 || covered.has(vrKey(vrNo));
}

export function normaliseCaseInvoices(rows: { vrNo: string; principalClaimed: string }[]): { data: { vrNo: string; principalClaimed: number }[] } | { error: string } {
  const seen = new Set<string>();
  const data: { vrNo: string; principalClaimed: number }[] = [];
  for (const r of rows) {
    const vrNo = vrKey(r.vrNo);
    const p = r.principalClaimed?.trim().replace(/,/g, "") ?? "";
    if (!vrNo && !p) continue; // empty form row
    if (!vrNo) return { error: "Every covered invoice needs an invoice number." };
    if (seen.has(vrNo)) return { error: `Invoice ${vrNo} is listed twice.` };
    const n = Number(p);
    if (!p || !Number.isFinite(n) || n < 0) return { error: `Principal claimed on ${vrNo} must be a number, 0 or more.` };
    seen.add(vrNo);
    data.push({ vrNo, principalClaimed: n });
  }
  return { data };
}

export type TrailInput = { caseId: string; entryType: string; entryDate: string; note?: string | null; link?: string | null };

export function normaliseTrailEntry(i: TrailInput) {
  if (!(TRAIL_TYPES as readonly string[]).includes(i.entryType)) return { error: "Unknown entry type." };
  const t = i.entryDate?.trim() ?? "";
  const d = new Date(`${t.slice(0, 10)}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}/.test(t) || Number.isNaN(d.getTime())) return { error: "Entry date is not a valid date." };
  const note = i.note?.trim() || null;
  const link = i.link?.trim() || null;
  if (link && !/^https?:\/\//i.test(link)) return { error: "The link must start with http:// or https://." };
  if (!note && !link) return { error: "Add a note or a link." };
  return { data: { caseId: i.caseId, entryType: i.entryType as TrailType, entryDate: d, note, link } };
}
