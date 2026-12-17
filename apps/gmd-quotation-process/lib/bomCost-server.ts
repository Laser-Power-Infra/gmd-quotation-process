import type { Prisma } from "@gmd/db-quotation";
import { prisma } from "@/lib/prisma";
import { bomCost, bomKey, bomLineChange, MAX_PART_DEPTH, type BomBook, type BomCost, type BomLineChange, type OpenBom } from "@/lib/bomCost";
import { loadActuatorErpCodes } from "@/lib/verifyBomLookup";

const bomSelect = {
  bomId: true,
  fullItem: { select: { itemCode: true } },
  components: {
    select: {
      noUse: true, erpQty: true, quantity: true,
      rawMaterial: { select: { erpItemCode: true, cost: true } },
      fullItem: { select: { itemCode: true, cost: true } },
    },
  },
} satisfies Prisma.BomSelect;

/** The BOMs asked for and, level by level, the BOMs of the finished items they use. Closed (NO USE) lines are left out. */
export async function loadBomBook(bomIds: string[]): Promise<BomBook> {
  const boms: OpenBom[] = [];
  const rm = new Map<string, number>();
  const item = new Map<string, number>();
  const seen = new Set<string>();
  let where: Prisma.BomWhereInput = { bomId: { in: [...new Set(bomIds.filter(Boolean))] } };
  for (let depth = 0; depth <= MAX_PART_DEPTH; depth++) {
    const rows = await prisma.bom.findMany({ where, select: bomSelect });
    const next = new Set<string>();
    for (const b of rows) {
      if (seen.has(b.bomId)) continue;
      seen.add(b.bomId);
      const parts = [];
      for (const c of b.components) {
        if ((!c.rawMaterial && !c.fullItem) || bomKey(c.noUse) === "NO USE") continue;
        const code = bomKey(c.rawMaterial?.erpItemCode || c.fullItem?.itemCode);
        parts.push({ code, qty: c.erpQty !== null ? Number(c.erpQty) : c.quantity });
        if (!code) continue;
        if (c.rawMaterial) { if (Number(c.rawMaterial.cost) > 0) rm.set(code, Number(c.rawMaterial.cost)); }
        else {
          if (Number(c.fullItem?.cost) > 0) item.set(code, Number(c.fullItem?.cost));
          next.add(c.fullItem!.itemCode!);
        }
      }
      if (parts.length) boms.push({ bomId: b.bomId, itemCode: bomKey(b.fullItem.itemCode), parts });
    }
    if (next.size === 0) break;
    where = { fullItem: { itemCode: { in: [...next] } } };
  }
  return { boms, rm, item };
}

/** Actuator / gearbox codes to leave out of an actuated item's BOM; null when they cannot be loaded (such items then get no BOM cost). */
async function skipCodes(needed: boolean): Promise<ReadonlySet<string> | null> {
  if (!needed) return null;
  try { return new Set([...(await loadActuatorErpCodes())].map(bomKey)); }
  catch (e) { console.warn("[bomCost] actuator codes unavailable, actuated items left without a BOM cost:", e); return null; }
}

/** Product cost of each (BOM, actuated) asked for. */
export async function loadBomCosts(lines: { bomId: string; actuated: boolean }[]): Promise<(bomId: string, actuated: boolean) => BomCost> {
  const [book, skip] = await Promise.all([loadBomBook(lines.map((l) => l.bomId)), skipCodes(lines.some((l) => l.actuated))]);
  return (bomId, actuated) => {
    if (!actuated) return bomCost(bomId, book);
    return skip ? bomCost(bomId, book, skip) : { cost: null, missing: [] };
  };
}

/** Whole-BOM cost before and after RM cost changes already saved on Raw Material, by line id. Lines whose BOM does not use a changed code are left out. */
export async function loadBomLineChanges(lines: { id: string; bomId: string | null; rmItemCode: string | null; actuated: boolean }[], changes: { code: string; oldCost: number | null }[]): Promise<Map<string, BomLineChange>> {
  const withBom = lines.filter((l) => l.bomId?.trim());
  const out = new Map<string, BomLineChange>();
  if (!withBom.length) return out;
  const [book, skip] = await Promise.all([loadBomBook(withBom.map((l) => l.bomId!)), skipCodes(withBom.some((l) => l.actuated))]);
  for (const l of withBom) {
    if (l.actuated && !skip) continue;
    const ch = bomLineChange(l.bomId!, l.rmItemCode, book, changes, l.actuated ? skip! : undefined);
    if (ch) out.set(l.id, ch);
  }
  return out;
}

export async function bomProductCost(bomId: string, actuated: boolean): Promise<BomCost> {
  return (await loadBomCosts([{ bomId, actuated }]))(bomId, actuated);
}

/** BOM ids that use any of these codes, directly or inside a finished item they use. */
export async function bomIdsUsing(codes: string[]): Promise<string[]> {
  const found = new Set<string>();
  let level = [...new Set(codes.map((c) => c.trim()).filter(Boolean))];
  for (let depth = 0; depth <= MAX_PART_DEPTH && level.length > 0; depth++) {
    const rows = await prisma.bom.findMany({
      where: { components: { some: { OR: [{ rawMaterial: { erpItemCode: { in: level } } }, { fullItem: { itemCode: { in: level } } }] } } },
      select: { bomId: true, fullItem: { select: { itemCode: true } } },
    });
    const next = new Set<string>();
    for (const b of rows) {
      if (found.has(b.bomId)) continue;
      found.add(b.bomId);
      if (b.fullItem.itemCode) next.add(b.fullItem.itemCode);
    }
    level = [...next];
  }
  return [...found];
}
