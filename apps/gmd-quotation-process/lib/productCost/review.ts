// Reviewed prices: a CSV a person filled in after a dry run (e.g. GMD_Product_Cost_review_12Dec2026.csv). Pure.
// Columns found by header name: RM code (required), My proposed cost / Cost, USD rate, Basis, Note / action.
// A note containing REJECT refuses the app's quote for that code; a note without a cost is shown as a flag.
import { VALID_RM_CODE } from "./engine";

export interface ReviewPrice { code: string; cost: number | null; usd: number | null; basis: string | null; note: string | null; reject: boolean }

export function parseCsv(text: string): string[][] {
  const t = text.replace(/^﻿/, "");
  const rows: string[][] = []; let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z]/g, "");
const HEADERS: Record<keyof Omit<ReviewPrice, "reject">, RegExp> = {
  code: /^(rmcode|code|erpitemcode|itemcode)$/,
  cost: /^(myproposedcostinr|myproposedcost|proposedcost|reviewedcost|costinr|cost)$/,
  usd: /^(usdrate|usd|usdcost)$/,
  basis: /^basis$/,
  note: /^(noteaction|note|remarks?|action)$/,
};

const amount = (s: string | undefined) => {
  const v = (s ?? "").replace(/[₹$,\s]/g, "");
  if (!v || v === "-") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : NaN;
};

export function parseReviewCsv(text: string): { rows: ReviewPrice[]; errors: string[] } {
  const all = parseCsv(text);
  const errors: string[] = [];
  if (!all.length) return { rows: [], errors: ["The file is empty."] };
  const head = all[0].map(norm);
  const col = Object.fromEntries(Object.entries(HEADERS).map(([k, re]) => [k, head.findIndex((h) => re.test(h))])) as Record<string, number>;
  if (col.code < 0) return { rows: [], errors: ['No "RM code" column in the first row.'] };
  if (col.cost < 0 && col.note < 0) return { rows: [], errors: ['Need a cost column ("My proposed cost (INR)" or "Cost") or a "Note" column.'] };
  const seen = new Set<string>();
  const rows: ReviewPrice[] = [];
  all.slice(1).forEach((r, i) => {
    const line = i + 2;
    const code = (r[col.code] ?? "").trim().toUpperCase();
    if (!code) return;
    if (!VALID_RM_CODE.test(code)) return void errors.push(`line ${line}: "${code}" is not an RM code`);
    if (seen.has(code)) return void errors.push(`line ${line}: ${code} appears twice`);
    seen.add(code);
    const cost = col.cost >= 0 ? amount(r[col.cost]) : null;
    const usd = col.usd >= 0 ? amount(r[col.usd]) : null;
    if (Number.isNaN(cost)) return void errors.push(`line ${line}: ${code} cost "${r[col.cost]}" is not an amount`);
    if (Number.isNaN(usd)) return void errors.push(`line ${line}: ${code} USD "${r[col.usd]}" is not an amount`);
    const note = col.note >= 0 ? (r[col.note] ?? "").trim() || null : null;
    const basis = col.basis >= 0 ? (r[col.basis] ?? "").trim() || null : null;
    rows.push({ code, cost, usd, basis, note, reject: !!note && /\bREJECT\b/i.test(note) && cost == null });
  });
  return { rows, errors };
}
