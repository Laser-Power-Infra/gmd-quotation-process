// Pure rules of LC / BOE tracking. The SQL in server/ mirrors the status, pending-days and
// value rules; test/logic.test.ts pins both. No imports: the entry form uses these too.

export type BoeStatus = "Lodged" | "Accepted" | "Realised";
export const BOE_STATUSES: readonly BoeStatus[] = ["Lodged", "Accepted", "Realised"];

/** Status follows the dates Accounts type: a realisation date wins, then an acceptance date. */
export const boeStatus = (b: { acceptanceDate?: string | null; realisationDate?: string | null }): BoeStatus =>
  b.realisationDate ? "Realised" : b.acceptanceDate ? "Accepted" : "Lodged";

const DAY = 86_400_000;
const utc = (ymd: string) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10));

/** Whole days a BOE has waited: Lodged since the BOE date, Accepted since acceptance; Realised = none. Dates are yyyy-mm-dd. */
export function pendingDays(b: { boeDate: string; acceptanceDate?: string | null; realisationDate?: string | null }, today: string): number | null {
  const s = boeStatus(b);
  if (s === "Realised") return null;
  return Math.round((utc(today) - utc(s === "Accepted" ? b.acceptanceDate! : b.boeDate)) / DAY);
}

const r2 = (n: number) => Math.round(n * 100) / 100 + 0; // + 0 turns -0 into 0

/** LC amount after the latest amendment (or the original) less every BOE lodged under it. Can go negative: shown, not blocked. */
export const presentLcValue = (lcAmount: number, amendedAmount: number | null, boeAmounts: number[]) =>
  r2((amendedAmount ?? lcAmount) - boeAmounts.reduce((a, b) => a + b, 0));

/** BOE amount less what is linked to it (invoice amounts on the BOE, or the invoices' open balance). Never enforced to be zero. */
export const boeVariance = (boeAmount: number, linked: number[]) => r2(boeAmount - linked.reduce((a, b) => a + b, 0));

export interface BoeLink {
  lcNo: string | null;
  boeNo: string;
  boeDate: string | null;
  boeStatus: string;
  realisationDate: string | null;
  interestDeducted: number | null;
}
/** Open-bills columns of one invoice of an LC client: a debit with no BOE is flagged, a credit row gets nothing. */
export type LcBillView = { notLodged: boolean; lcNo: string | null; boeNo: string | null; boeDate: string | null; boeStatus: string | null; realisationDate: string | null; interestDeducted: number | null };
export function lcBillView(bal: number, link: BoeLink | null | undefined): LcBillView | null {
  if (link) return { notLodged: false, ...link };
  if (bal <= 0) return null;
  return { notLodged: true, lcNo: null, boeNo: null, boeDate: null, boeStatus: null, realisationDate: null, interestDeducted: null };
}

/** Contracts text that points at an LC: payment terms naming LC / L/C / letter of credit, or an LC-looking ref (the column also holds RTGS refs, so this is only a suggestion). */
export const suggestsLc = (paymentTerms: string | null | undefined, lcRef: string | null | undefined) =>
  /(^|[^a-z])(l\/?c|letter\s+of\s+credit)([^a-z]|$)/i.test(paymentTerms ?? "") || /lc/i.test(lcRef ?? "");

// ---- entry validation ----

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };
const text = (v: unknown) => (typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim()) || null;
const amount = (v: unknown): number | null | undefined => {
  const t = text(v);
  if (t === null) return null;
  const n = Number(t.replace(/[,₹\s]/g, ""));
  return Number.isFinite(n) ? n : undefined; // undefined = not a number
};
const date = (v: unknown): string | null | undefined => {
  const t = text(v);
  if (t === null) return null;
  const d = new Date(`${t}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === t ? t : undefined;
};
const bad = (e: string): { ok: false; error: string } => ({ ok: false, error: e });

export interface LcInput { id?: string | null; accCode: string; accName?: string | null; lcNo: string; issuingBank?: string | null; lcDate?: string | null; lcAmount: string | number; expiryDate?: string | null; amendmentNo?: string | null; amendmentDate?: string | null; amendedAmount?: string | number | null; contractNos?: string | null }
export interface LcData { accCode: string; accName: string | null; lcNo: string; issuingBank: string | null; lcDate: string | null; lcAmount: number; expiryDate: string | null; amendmentNo: string | null; amendmentDate: string | null; amendedAmount: number | null; contractNos: string | null }

export function normaliseLc(i: LcInput): Result<LcData> {
  const accCode = text(i.accCode), lcNo = text(i.lcNo), lcAmount = amount(i.lcAmount), amendedAmount = amount(i.amendedAmount);
  if (!accCode) return bad("Pick the client.");
  if (!lcNo) return bad("Enter the LC no.");
  if (lcAmount == null || lcAmount <= 0) return bad("Enter the LC amount as a number above zero.");
  if (amendedAmount === undefined || (amendedAmount !== null && amendedAmount <= 0)) return bad("The amended LC amount must be a number above zero.");
  const d = { lcDate: date(i.lcDate), expiryDate: date(i.expiryDate), amendmentDate: date(i.amendmentDate) };
  for (const [k, v] of Object.entries(d)) if (v === undefined) return bad(`${k} must be a valid date (yyyy-mm-dd).`);
  return { ok: true, data: { accCode, accName: text(i.accName), lcNo, issuingBank: text(i.issuingBank), lcAmount, amendedAmount, amendmentNo: text(i.amendmentNo), contractNos: text(i.contractNos), lcDate: d.lcDate!, expiryDate: d.expiryDate!, amendmentDate: d.amendmentDate! } };
}

export interface BoeInput { id?: string | null; boeNo: string; boeDate: string; lcId: string; boeAmount: string | number; courierDocketNo?: string | null; acceptanceDate?: string | null; dueDate?: string | null; realisationDate?: string | null; amountRealised?: string | number | null; interestDeducted?: string | number | null; netCredited?: string | number | null; remarks?: string | null; invoices: { invoiceNo: string; amount: string | number }[] }
export interface BoeData { boeNo: string; boeDate: string; lcId: string; boeAmount: number; courierDocketNo: string | null; acceptanceDate: string | null; dueDate: string | null; realisationDate: string | null; amountRealised: number | null; interestDeducted: number | null; netCredited: number | null; remarks: string | null; invoices: { invoiceNo: string; amount: number }[] }

export function normaliseBoe(i: BoeInput): Result<BoeData> {
  const boeNo = text(i.boeNo), lcId = text(i.lcId), boeAmount = amount(i.boeAmount);
  if (!boeNo) return bad("Enter the BOE no.");
  if (!lcId) return bad("Pick the LC.");
  if (boeAmount == null || boeAmount <= 0) return bad("Enter the BOE amount as a number above zero.");
  const dates = { boeDate: date(i.boeDate), acceptanceDate: date(i.acceptanceDate), dueDate: date(i.dueDate), realisationDate: date(i.realisationDate) };
  for (const [k, v] of Object.entries(dates)) if (v === undefined) return bad(`${k} must be a valid date (yyyy-mm-dd).`);
  if (!dates.boeDate) return bad("Enter the BOE date.");
  const money = { amountRealised: amount(i.amountRealised), interestDeducted: amount(i.interestDeducted), netCredited: amount(i.netCredited) };
  for (const [k, v] of Object.entries(money)) if (v === undefined) return bad(`${k} must be a number.`);
  if (dates.realisationDate && money.amountRealised == null) return bad("Enter the amount realised along with the realisation date.");
  // Net credited defaults to realised less interest when Accounts leave it blank.
  const netCredited = money.netCredited ?? (money.amountRealised != null ? r2(money.amountRealised - (money.interestDeducted ?? 0)) : null);
  const invoices: BoeData["invoices"] = [];
  const seen = new Set<string>();
  for (const l of i.invoices) {
    const invoiceNo = text(l.invoiceNo), a = amount(l.amount);
    if (!invoiceNo && text(l.amount) === null) continue; // untouched row
    if (!invoiceNo) return bad("Every invoice line needs an invoice no.");
    if (a == null || a <= 0) return bad(`Invoice ${invoiceNo}: enter the amount on this BOE.`);
    const k = invoiceNo.replace(/\s+/g, " ").toUpperCase();
    if (seen.has(k)) return bad(`Invoice ${invoiceNo} is listed twice.`);
    seen.add(k);
    invoices.push({ invoiceNo, amount: a });
  }
  return { ok: true, data: { boeNo, lcId, boeAmount, courierDocketNo: text(i.courierDocketNo), remarks: text(i.remarks), boeDate: dates.boeDate, acceptanceDate: dates.acceptanceDate!, dueDate: dates.dueDate!, realisationDate: dates.realisationDate!, ...money, amountRealised: money.amountRealised!, interestDeducted: money.interestDeducted!, netCredited, invoices } };
}

export interface FieldChange { field: string; oldValue: string | null; newValue: string | null }
const show = (v: unknown) => (v == null || v === "" ? null : String(v));
/** One log row per field whose shown value changed; `old` null = a new record (every filled field is logged). */
export function diffFields(old: Record<string, unknown> | null, next: Record<string, unknown>): FieldChange[] {
  return Object.keys(next).flatMap((field) => {
    const o = show(old?.[field]), n = show(next[field]);
    return o === n ? [] : [{ field, oldValue: o, newValue: n }];
  });
}
