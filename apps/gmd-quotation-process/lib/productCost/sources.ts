// Sheet rows -> RawQuote, using the column letters in the settings. Pure (the sheet fetch is in run.ts).
import { parseSheetDate } from "../consolidatedValveRates";
import { attrsOf } from "./attrs";
import { type Issue, type RawQuote, VALID_RM_CODE } from "./engine";
import { parseColumns } from "./settings";

const cell = (r: string[], i: number | undefined) => (i == null ? "" : String(r[i] ?? "").trim());

/** "$7.00" / "₹1,200" / "Rs. 1200" / "1200" (fallback currency). Null = not an amount. */
export function parseRate(text: string, fallback: "USD" | "INR" | null): { rate: number; currency: "USD" | "INR" } | null {
  const t = text.trim();
  const currency = /^\$|USD/i.test(t) ? "USD" : /^₹|^RS\.?|INR/i.test(t) ? "INR" : fallback;
  const rate = Number(t.replace(/USD|INR|RS\.?|[$₹,\s]/gi, ""));
  return currency && rate > 0 ? { rate, currency } : null;
}

/** dd-Mon-yyyy (sheet text), dd-mm-yyyy / dd/mm/yyyy, or a Sheets serial day number. */
export function parseAnyDate(text: string): Date | null {
  const t = text.trim();
  if (!t || t === "-") return null;
  const a = parseSheetDate(t);
  if (a) return a;
  const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(t);
  if (m) { const y = Number(m[3].length === 2 ? `20${m[3]}` : m[3]); return new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[1]))); }
  if (/^\d{5}(\.\d+)?$/.test(t)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(t)) * 86400000);
  return null;
}

export interface SourceSpec { source: "CV" | "TINA"; columns: string; fallbackCurrency: "USD" | "INR" | null; supplier?: string }

/** Header row skipped. A row without a rate is not a quote; a bad code / several codes are reported, never guessed. */
export function parseSource(values: string[][], spec: SourceSpec): { quotes: RawQuote[]; issues: Issue[]; codeCol: number | null } {
  const c = parseColumns(spec.columns);
  const quotes: RawQuote[] = []; const issues: Issue[] = [];
  if (c.rate == null) return { quotes, issues: [{ source: spec.source, row: 0, reason: "rate column not set in settings" }], codeCol: c.code ?? null };
  values.slice(1).forEach((r, i) => {
    const row = i + 2;
    const rateTxt = cell(r, c.rate);
    if (!rateTxt || rateTxt === "-") return;
    const p = parseRate(rateTxt, spec.fallbackCurrency);
    const desc = [cell(r, c.desc), cell(r, c.type), cell(r, c.size), cell(r, c.pn), cell(r, c.moc), cell(r, c.std)].filter(Boolean).join(" ");
    if (!p) return void issues.push({ source: spec.source, row, reason: `rate not an amount: "${rateTxt}"` });
    const codes = cell(r, c.code).split(",").map((x) => x.trim().toUpperCase()).filter(Boolean);
    if (codes.length > 1) return void issues.push({ source: spec.source, row, reason: `${codes.length} RM codes in one row: ${codes.slice(0, 3).join(", ")}` });
    if (codes.length === 1 && !VALID_RM_CODE.test(codes[0])) return void issues.push({ source: spec.source, row, reason: `not an RM code: ${codes[0]}` });
    const hasAttrCols = ["desc", "type", "size", "moc"].some((k) => c[k] != null);
    quotes.push({
      source: spec.source, row, code: codes[0] ?? null, desc,
      attrs: hasAttrCols ? attrsOf(desc, { type: cell(r, c.type), seat: cell(r, c.seat), pn: cell(r, c.pn), size: cell(r, c.size), moc: cell(r, c.moc), std: cell(r, c.std) }) : null,
      rate: p.rate, currency: p.currency, supplier: spec.supplier ?? cell(r, c.supplier), offerNo: cell(r, c.offerNo), date: parseAnyDate(cell(r, c.date)),
    });
  });
  return { quotes, issues, codeCol: c.code ?? null };
}
