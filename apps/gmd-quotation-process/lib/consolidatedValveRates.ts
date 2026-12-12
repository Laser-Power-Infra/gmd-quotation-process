// Pure: CONSOLIDATED_VALVES rows (GMD CLIENTS WISE) -> latest quote per ERP code, in INR. No I/O.
// Columns (A:U): H Rate ("$7.00" / "₹1,200"), P supplier name, Q offer no, R offer date (dd-Mon-yyyy, "-" = none), U RM CODE.
import { latestOffer } from "./actuatorCost";

// Defaults only: the product cost update (lib/productCost) takes both from its editable settings (USD_MARKUP, NEW_GLOBAL_DISCOUNT_PCT).
export const USD_MARKUP = 1.0825; // Puja 1 Dec: USD = RBI reference rate x 1.0825
export const NEW_GLOBAL_FACTOR = 0.85; // New Global Engineering Concern, Howrah quotes: -15%
export const VALID_ERP_CODE = /^[A-Z]{3}[0-9]{6}$/;

export interface Quote {
  code: string; rate: number; currency: "USD" | "INR"; supplier: string; offerNo: string; date: Date | null; basis: string; row: number;
}
export interface RowIssue { row: number; reason: string }

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
export function parseSheetDate(s: string): Date | null {
  const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(s.trim());
  const mo = m ? MONTHS.indexOf(m[2].toUpperCase()) : -1;
  return m && mo >= 0 ? new Date(Date.UTC(+m[3], mo, +m[1])) : null;
}

/** One quote per ERP code in the row's RM CODE cell. A cell listing several codes is ambiguous (which variant does the rate price?) and is reported, never guessed. */
export function parseQuoteRows(values: string[][]): { quotes: Quote[]; issues: RowIssue[] } {
  const quotes: Quote[] = []; const issues: RowIssue[] = [];
  values.slice(1).forEach((r, i) => {
    const row = i + 2;
    const codes = (r[20] ?? "").split(",").map((c) => c.trim()).filter(Boolean);
    if (!codes.length) return; // no ERP code: not a row this sync can key on
    const rateTxt = (r[7] ?? "").trim();
    const rate = Number(rateTxt.replace(/[$₹,\s]/g, ""));
    const currency = rateTxt.startsWith("$") ? "USD" : rateTxt.startsWith("₹") ? "INR" : null;
    if (!currency || !(rate > 0)) return void issues.push({ row, reason: `rate not a $/₹ amount: "${rateTxt}"` });
    if (codes.length > 1) return void issues.push({ row, reason: `${codes.length} ERP codes in one row: ${codes.slice(0, 3).join(", ")}${codes.length > 3 ? "…" : ""}` });
    if (!VALID_ERP_CODE.test(codes[0])) return void issues.push({ row, reason: `not an ERP code: ${codes[0]}` });
    quotes.push({ code: codes[0], rate, currency, supplier: (r[15] ?? "").trim(), offerNo: (r[16] ?? "").trim(), date: parseSheetDate(r[17] ?? ""), basis: (r[14] ?? "").trim(), row });
  });
  return { quotes, issues };
}

/** Latest dated quote wins; an undated one never beats a dated one (actuatorCost.latestOffer); on a tie the lower sheet row wins nothing, the later row does. */
export function latestQuotes(quotes: Quote[]): Map<string, Quote> {
  const best = new Map<string, Quote>();
  for (const q of quotes) { const cur = best.get(q.code); if (!cur || latestOffer(cur.date, q.date)) best.set(q.code, q); }
  return best;
}

/** INR cost: USD x (reference rate x 1.0825), then New Global (Howrah) x 0.85. Rounded to paise like uploadSupplierRatesAction. */
export function quoteToInr(q: Pick<Quote, "rate" | "currency" | "supplier">, usdInrReference: number, f = { usdMarkup: USD_MARKUP, newGlobalFactor: NEW_GLOBAL_FACTOR }): number {
  const inr = q.currency === "USD" ? q.rate * usdInrReference * f.usdMarkup : q.rate;
  return Number((/new global/i.test(q.supplier) ? inr * f.newGlobalFactor : inr).toFixed(2));
}
