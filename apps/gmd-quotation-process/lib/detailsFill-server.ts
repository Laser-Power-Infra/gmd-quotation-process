import "server-only";
import { prisma } from "@/lib/prisma";
import { syncActuatorOnChange } from "@/lib/actuatorItem";
import { ensureCfSetItem } from "@/lib/cfSetItem";
import { recalculateItem } from "@/lib/costCalculator";
import { DETAILS_FIELDS, pnFromName, type AutoFillChange, type DetailsField } from "@/lib/detailsCheck";
import { recomputeItemCodeForValues } from "@/lib/gmdItemCodeLookup";
import { resolveImportedInhouse } from "@/lib/importInhouseMapping";
import { syncAvailableBomIds } from "@/lib/itemBomSync";
import { resolveItemCategory } from "@/lib/itemCategoryResolver";
import { correctItemType } from "@/lib/itemTypePatterns";
import { getDefaultVaPercent } from "@/lib/vaValidation";

/** The item details (type, MOC, size, PN, operation, ...): proposing the blanks from the item name, and saving a set of changes. Callers check access. */
const AUTOFILL_SIZE_BLANK = ["Not detectable", "Not mentioned/cant detect size"]

export async function proposeBlankDetails(itemIds: string[]): Promise<AutoFillChange[]> {
  const items = await prisma.enquiryItem.findMany({
    where: { id: { in: itemIds } },
    select: { id: true, itemName: true, itemType: true, moc: true, size: true, pnRating: true, operationType: true, extension: true, bypass: true, others: true },
  })

  const changes: AutoFillChange[] = []
  for (const item of items) {
    const hasBlank =
      !item.itemType ||
      !item.moc ||
      !item.size ||
      AUTOFILL_SIZE_BLANK.includes(item.size) ||
      !item.operationType ||
      !item.extension ||
      item.extension === "-" ||
      !item.bypass ||
      item.bypass === "-"
    // Keyword-only correction runs even when nothing is blank, so skip the
    // AI-backed resolveItemCategory for pure-correction rows to save tokens.
    const resolved = hasBlank ? await resolveItemCategory({ itemName: item.itemName }) : null
    const add = (field: Exclude<AutoFillChange["field"], "others">, newValue: string | null | undefined, extra: Partial<AutoFillChange> = {}) => {
      const oldValue = item[field] ?? ""
      if (newValue && newValue !== oldValue) {
        changes.push({ itemId: item.id, itemName: item.itemName, field, oldValue, newValue, ...extra })
      }
    }

    if (!item.itemType) {
      add("itemType", resolved?.itemType, { source: resolved?.itemTypeSource })
    } else {
      // Fix a known-wrong item type, e.g. "Dual Plate Check Valve" stored as
      // CHECK VALVE should become DPCV.
      add("itemType", correctItemType(item.itemName, item.itemType), { source: "keyword" })
    }
    if (resolved) {
      if (!item.moc) add("moc", resolved.moc, { source: resolved.mocSource })
      if (!item.size || AUTOFILL_SIZE_BLANK.includes(item.size)) {
        add("size", resolved.size !== "Not detectable" ? resolved.size : null)
      }
      // PN comes from the name ("PN 1.6", "16 kg/cm²"), so ask the user to verify it.
      add("pnRating", resolved.pnRating ?? pnFromName(item.itemName), { verify: true })
      if (!item.operationType) add("operationType", resolved.operationType)
      if (!item.extension || item.extension === "-") add("extension", resolved.extension)
      if (!item.bypass || item.bypass === "-") add("bypass", resolved.bypass !== "-" ? resolved.bypass : null)
      // Text asks for flanges/fasteners/gaskets: propose the "flange" tick (never replaces the user's own ticks).
      if (item.others.length === 0 && resolved.others[0]) {
        changes.push({ itemId: item.id, itemName: item.itemName, field: "others", oldValue: "", newValue: resolved.others[0] })
      }
    }
  }
  return changes
}

/** Saves the changes and re-resolves what follows from them: item code, BOM pick, origin, actuator, default VA%, CF set. */
export async function applyDetailChanges(changes: AutoFillChange[]): Promise<{ itemIds: string[]; updated: number }> {
  const FIELDS = ["itemType", "moc", "size", "pnRating", "operationType", "extension", "bypass", "others"]
  const byItem = new Map<string, AutoFillChange[]>()
  for (const c of changes) {
    if (!FIELDS.includes(c.field)) continue // the payload comes from the client
    byItem.set(c.itemId, [...(byItem.get(c.itemId) ?? []), c])
  }

  let updated = 0
  for (const [itemId, list] of byItem) {
    const data: Record<string, string | string[] | null> = {}
    for (const c of list) {
      data[c.field] = c.field === "others" ? [c.newValue] : c.newValue
      if (c.field === "itemType") data.itemTypeSource = c.source ?? "keyword"
      if (c.field === "moc") data.mocSource = c.source ?? "keyword"
    }
    const before = await prisma.enquiryItem.findUnique({ where: { id: itemId }, select: { operationType: true, itemType: true, size: true, pnRating: true, itemName: true, importedInhouse: true } })
    if (!before) continue // deleted since the changes were proposed
    const row = await prisma.enquiryItem.update({
      where: { id: itemId },
      data,
      select: { itemType: true, moc: true, size: true, pnRating: true, operationType: true, erpItemCode: true, vaPercent: true },
    })
    updated++

    // Import / in-house and the actuator parts follow type, size, PN and operation, as in a single-cell edit.
    if (list.some((c) => ["itemType", "size", "pnRating", "operationType"].includes(c.field))) {
      const importedInhouse = resolveImportedInhouse(row.itemType, row.size, before.itemName)
      if (importedInhouse !== before.importedInhouse) await prisma.enquiryItem.update({ where: { id: itemId }, data: { importedInhouse } })
      await syncActuatorOnChange(itemId, before).catch((e) => console.warn(`[applyDetailChanges] actuator re-price failed for ${itemId}:`, e))
    }

    // The item code is derived from these five fields: re-resolve it so it never
    // keeps the code of the old size/type. A changed code invalidates the BOM pick.
    if (list.some((c) => DETAILS_FIELDS.includes(c.field as DetailsField))) {
      const recomputed = await recomputeItemCodeForValues(itemId, row, row.erpItemCode)
      if (recomputed.changed) {
        await prisma.enquiryItem.update({ where: { id: itemId }, data: { bomId: null, rmItemCode: null } })
        await syncAvailableBomIds(itemId, recomputed.newCode)
      }
    }

    if (!row.vaPercent && row.itemType) {
      const defaultVa = getDefaultVaPercent(row.itemType, row.size)
      if (defaultVa !== null) await recalculateItem(itemId, { vaPercent: defaultVa })
    }

    // CF set child follows size/MOC/PN/Others (skips children and frozen enquiries itself).
    if (list.some((c) => ["size", "moc", "pnRating", "others"].includes(c.field))) {
      await ensureCfSetItem(itemId, { resetMoc: list.some((c) => c.field === "moc") })
    }
  }

  return { itemIds: [...byItem.keys()], updated }
}
