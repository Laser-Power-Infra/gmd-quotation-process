/**
 * Product cost of a BOM: Σ (qty per unit × part rate) over its open parts. Pure; lib/bomCost-server.ts loads the book.
 * A part's rate is its Raw Material cost, else (a finished item used as a part) its own highest-numbered open BOM,
 * else the cost stored on that item. A missing rate or qty is never read as zero: the whole BOM cost is null and
 * the parts that are missing are listed.
 */
import { compareBomIdsDescending } from "./bomOrder";

export type BomPart = { code: string; qty: number | null };
export type OpenBom = { bomId: string; itemCode: string; parts: BomPart[] };
/** Codes are upper-cased and trimmed (`bomKey`). `rm` = RawMaterial.cost, `item` = FullItem.cost; only figures above 0. */
export type BomBook = { boms: OpenBom[]; rm: ReadonlyMap<string, number>; item: ReadonlyMap<string, number> };
export type BomCost = { cost: number | null; missing: string[] };

export const bomKey = (v: string | null | undefined) => (v ?? "").trim().toUpperCase();
/** Levels of finished items expanded below the BOM; also what stops a BOM that lists itself. */
export const MAX_PART_DEPTH = 3;

/**
 * `skip` = actuator / gearbox codes of an actuated docket item (priced once, by lib/actuatorCost.ts).
 * A one-part BOM with no qty is one for one; with more parts a missing qty makes the cost missing.
 */
export function bomCost(bomId: string, book: BomBook, skip?: ReadonlySet<string>, depth = 0): BomCost {
  const bom = book.boms.find((b) => b.bomId === bomId);
  const parts = (bom?.parts ?? []).filter((p) => !skip?.has(p.code));
  if (!bom || parts.length === 0) return { cost: null, missing: [] };
  let sum = 0;
  const missing = new Set<string>();
  for (const p of parts) {
    const qty = p.qty ?? (parts.length === 1 ? 1 : null);
    const rate = partRate(p.code, book, skip, depth);
    if (rate === null) missing.add(p.code || "(part without code)");
    else if (qty === null || !(qty > 0)) missing.add(`${p.code} (qty)`);
    else sum += qty * rate;
  }
  return missing.size ? { cost: null, missing: [...missing] } : { cost: Math.round(sum * 100) / 100, missing: [] };
}

function partRate(code: string, book: BomBook, skip: ReadonlySet<string> | undefined, depth: number): number | null {
  const rm = book.rm.get(code);
  if (rm !== undefined) return rm;
  if (code && depth < MAX_PART_DEPTH) {
    const own = book.boms.filter((b) => b.itemCode === code).map((b) => b.bomId).sort(compareBomIdsDescending)[0];
    if (own) return bomCost(own, book, skip, depth + 1).cost;
  }
  return book.item.get(code) ?? null;
}

export interface BomLineChange { code: string; oldCost: number | null; newCost: number | null; missing: string[]; oldPartCost: number | null }

/**
 * Whole-BOM cost before and after a set of RM cost changes (`book` already holds the new costs), or null when the BOM
 * does not use a changed code. `oldPartCost` = the old rate of the line's one RM code: until 17 Dec 2026 a BOM was costed
 * on that part alone, so a line still holding it was filled by the app, not typed by hand.
 */
export function bomLineChange(bomId: string, rmItemCode: string | null, book: BomBook, changes: { code: string; oldCost: number | null }[], skip?: ReadonlySet<string>): BomLineChange | null {
  const rm = new Map(book.rm);
  for (const c of changes) {
    if (c.oldCost !== null && c.oldCost > 0) rm.set(bomKey(c.code), c.oldCost);
    else rm.delete(bomKey(c.code));
  }
  const used = codesUsed(bomId, book, skip);
  const code = changes.map((c) => bomKey(c.code)).find((c) => used.has(c));
  if (!code) return null;
  const after = bomCost(bomId, book, skip);
  return { code, oldCost: bomCost(bomId, { ...book, rm }, skip).cost, newCost: after.cost, missing: after.missing, oldPartCost: rm.get(bomKey(rmItemCode)) ?? null };
}

function codesUsed(bomId: string, book: BomBook, skip?: ReadonlySet<string>, depth = 0): Set<string> {
  const out = new Set<string>();
  for (const p of book.boms.find((b) => b.bomId === bomId)?.parts ?? []) {
    if (skip?.has(p.code)) continue;
    out.add(p.code);
    if (depth >= MAX_PART_DEPTH) continue;
    for (const b of book.boms) if (b.itemCode === p.code) for (const c of codesUsed(b.bomId, book, skip, depth + 1)) out.add(c);
  }
  return out;
}
