import { prisma } from "@/lib/prisma";
import { prisma as tenderPrisma } from "@gmd/db-tender";
import { crKey, crUpdate, newestCrRates } from "@/lib/crRates";

const CHUNK = 1000;

/**
 * CR rate on every quotation item, without a button: whenever an item code is set or changes, when a docket or item is added,
 * before Send / Generate PDF, and hourly for all dockets (new contracts). Never throws: a missing CR rate must not stop an edit.
 */
export async function syncCrRates(scope: { itemIds?: string[]; enquiryId?: string } = {}): Promise<{ items: number; updated: number; error?: string }> {
  const out = { items: 0, updated: 0 };
  try {
    const items = await prisma.enquiryItem.findMany({
      where: { erpItemCode: { not: null }, ...(scope.itemIds ? { id: { in: scope.itemIds } } : {}), ...(scope.enquiryId ? { enquiryId: scope.enquiryId } : {}) },
      select: {
        id: true, erpItemCode: true, contractReviewRate: true, pdcostValidation: true, productCost: true,
        enquiry: { select: { emailSentBy: true, selectedContractNo: true } },
      },
    });
    out.items = items.length;
    const codes = [...new Set(items.flatMap((i) => [i.erpItemCode!, crKey(i.erpItemCode)]).filter(Boolean))];
    if (!codes.length) return out;
    // An empty table means a broken contract sync, not "no contracts": do not clear anything on it.
    if (!(await tenderPrisma.contractReview.findFirst({ select: { itemCode: true } }))) return out;
    const rows = [];
    for (let i = 0; i < codes.length; i += CHUNK) {
      rows.push(...await tenderPrisma.contractReview.findMany({
        where: { itemCode: { in: codes.slice(i, i + CHUNK) } },
        select: { itemCode: true, rate: true, dateOfContract: true, createdAt: true },
      }));
    }
    const rates = newestCrRates(rows);
    for (const i of items) {
      const data = crUpdate({ ...i, sent: !!i.enquiry.emailSentBy, contractLinked: i.enquiry.selectedContractNo.length > 0 }, rates);
      if (!data) continue;
      // The code is in the filter: an edit made meanwhile wins and brings its own rate.
      out.updated += (await prisma.enquiryItem.updateMany({ where: { id: i.id, erpItemCode: i.erpItemCode }, data })).count;
    }
    if (out.updated) console.log(`[cr-rates] ${out.updated} of ${out.items} item(s) updated`);
    return out;
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.warn("[cr-rates]", error);
    return { ...out, error };
  }
}
