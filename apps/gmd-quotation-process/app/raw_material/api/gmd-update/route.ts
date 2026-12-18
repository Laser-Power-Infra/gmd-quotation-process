import { denyIfNoAccess } from "@/lib/access";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CANONICAL_COLUMNS } from "@/lib/gmd_lib/sheet-columns";
import { dbItemToRow } from "@/lib/gmd_lib/mapSheetRow";
import { C_BATCH_HEADER } from "@/lib/gmd_lib/verify-bom-columns";
import { DERIVED_TAIL_HEADERS, costRemarkOf, getCastingKey } from "@/lib/gmd_lib/rawMaterialView";
import { MAJOR_HEAD_L2_TYPE, MAJOR_HEAD_L8_TYPE, costBasisOf, headOf, parseHeadMap } from "@/lib/gmd_lib/majorHead";

export async function GET() {
  const denied = await denyIfNoAccess();
  if (denied) return denied;
  try {
    // The three reads are independent, so run them together.
    const [items, bomLinks, allBoms, headRows] = await Promise.all([
    prisma.rawMaterial.findMany({
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        erpItemCode: true,
        itemNameAuto: true,
        itemNameDerived: true,
        l1: true,
        l2ValveType: true,
        l3Dia: true,
        l7Dimension: true,
        l4Component: true,
        l5Material: true,
        l6Std: true,
        l8ItemCategory: true,
        um: true,
        conv1: true,
        pcsWgt: true,
        aum: true,
        availableStock: true,
        cost: true,
        usdRateOption: true,
        hsnCode: true,
        hsnCodeValidation: true,
        conv2: true,
        majorMarking: true,
        newItemStatus: true,
        currentStatus: true,
        rmType: true,
        indianImported: true,
        orderDelivery: true,
        transferred: true,
        vendorReference: true,
        attachmentUrl: true,
        cBatch: true,
        costMerged: true,
        syncedAt: true,
        drawingUrl: true,
      },
    }),
    // RM → BOM links now live in BomItem (RawMaterial no longer carries bomId).
    prisma.bomItem.findMany({
      where: { rawMaterialId: { not: null } },
      select: {
        rawMaterialId: true,
        bom: { select: { bomId: true } },
      },
    }),
    // Available BOM IDs per item code come from the FullItem → Bom relation.
    prisma.bom.findMany({
      select: { bomId: true, fullItem: { select: { itemCode: true } } },
    }),
    prisma.lookupOption.findMany({
      where: { type: { in: [MAJOR_HEAD_L8_TYPE, MAJOR_HEAD_L2_TYPE] }, isActive: true },
      select: { type: true, value: true },
    }),
    ]);
    const l8Map = parseHeadMap(headRows.filter((r) => r.type === MAJOR_HEAD_L8_TYPE).map((r) => r.value));
    const l2Map = parseHeadMap(headRows.filter((r) => r.type === MAJOR_HEAD_L2_TYPE).map((r) => r.value));
    const bomIdsByRmId = new Map<string, string[]>();
    for (const link of bomLinks) {
      const bId = link.bom?.bomId?.trim();
      if (!link.rawMaterialId || !bId) continue;
      const arr = bomIdsByRmId.get(link.rawMaterialId) ?? [];
      if (!arr.includes(bId)) arr.push(bId);
      bomIdsByRmId.set(link.rawMaterialId, arr);
    }

    const bomIdsByCode = new Map<string, string[]>();
    for (const bom of allBoms) {
      const code = bom.fullItem?.itemCode?.trim();
      const bId = bom.bomId?.trim();
      if (!code || !bId) continue;
      const arr = bomIdsByCode.get(code) ?? [];
      if (!arr.includes(bId)) arr.push(bId);
      bomIdsByCode.set(code, arr);
    }

    const bomIdOptions: Record<string, string[]> = {};
    for (const item of items) {
      // Candidates come from the ERP item code. A row with a blank/unmatched code but a real
      // BomItem link falls back to its linked BOM IDs; otherwise the cell reads "No BOM exists"
      // while the BOM ID filter (which matches the linked value) still finds that row.
      const candidates = bomIdsByCode.get((item.erpItemCode ?? "").trim()) ?? [];
      bomIdOptions[item.id] = candidates.length > 0 ? candidates : (bomIdsByRmId.get(item.id) ?? []);
    }

    // Newest sync wins. rows are ordered by createdAt for display, so the first
    // row is NOT necessarily the most recently synced one (skipped/closed rows
    // are never re-stamped).
    const syncedAt =
      items.length > 0
        ? items.reduce(
            (max, i) => (i.syncedAt > max ? i.syncedAt : max),
            items[0].syncedAt,
          )
        : null;
    // Latest rate-history entry per code: the Remarks column (where the cost came from).
    const history = await prisma.supplierRateHistory.findMany({
      orderBy: { createdAt: "desc" },
      distinct: ["erpItemCode"],
      select: { erpItemCode: true, supplier: true, offerNo: true, createdAt: true },
    });
    const remarkByCode = new Map(history.map((h) => [h.erpItemCode.trim(), costRemarkOf(h)]));
    const headers = [...CANONICAL_COLUMNS.slice(0, 2), "ITEM NAME (derived)", ...CANONICAL_COLUMNS.slice(2), "BOM ID", "Vendor Reference", "Attachment", C_BATCH_HEADER, ...DERIVED_TAIL_HEADERS];
    const rows = items.map((i) => {
      const cost = i.cost != null ? Number(i.cost) : null;
      const r = dbItemToRow({
        ...i,
        bomId: (bomIdsByRmId.get(i.id) ?? []).join(", ") || null,
        cost,
      });
      return [
        ...r.slice(0, 2),
        i.itemNameDerived,
        ...r.slice(2),
        i.cBatch,
        headOf(l8Map, i.l8ItemCategory),
        headOf(l2Map, i.l2ValveType),
        costBasisOf(getCastingKey(i.l8ItemCategory ?? "", i.l5Material ?? "") !== null, i.pcsWgt, cost),
        i.drawingUrl,
        remarkByCode.get((i.erpItemCode ?? "").trim()) ?? null,
      ];
    });
    const ids = items.map((item) => item.id);
    const transferredIds = items
      .filter((item) => item.transferred)
      .map((item) => item.id);
    const costMergedIds = items
      .filter((item) => item.costMerged)
      .map((item) => item.id);

    return NextResponse.json({ headers, rows, ids, syncedAt, bomIdOptions, transferredIds, costMergedIds });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
