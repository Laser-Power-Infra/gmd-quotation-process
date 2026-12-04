import { prisma } from "@/lib/prisma";
import { makeImageKey } from "@/lib/imageKey";
import { validationBlockers } from "@/lib/validationBlockers";

/** Rate last SENT to the same party per item code (newest docket first). */
export async function previousRatesByCode(enquiryId: string, partyName: string, codes: string[]): Promise<Map<string, number>> {
  const prevByCode = new Map<string, number>();
  if (codes.length === 0) return prevByCode;
  const prior = await prisma.enquiry.findMany({
    where: { id: { not: enquiryId }, partyName: { equals: partyName.trim(), mode: "insensitive" }, emailSentBy: { not: null }, items: { some: { erpItemCode: { in: codes } } } },
    orderBy: { enquiryDate: "desc" },
    select: { items: { where: { erpItemCode: { in: codes }, quotedRate: { not: null } }, select: { erpItemCode: true, quotedRate: true } } },
  });
  for (const e of prior) for (const i of e.items) {
    const r = parseFloat(i.quotedRate!);
    if (r > 0 && !prevByCode.has(i.erpItemCode!)) prevByCode.set(i.erpItemCode!, r);
  }
  return prevByCode;
}

/** Blockers per item id (only items that have any), with the docket number. Read only. */
export async function loadValidationBlockers(where: NonNullable<Parameters<typeof prisma.enquiryItem.findMany>[0]>["where"]) {
  const items = await prisma.enquiryItem.findMany({ where, include: { enquiry: { select: { id: true, docketNumber: true, partyName: true, emailSentBy: true, offerRevised: true } } } });
  const images = await prisma.generatedImage.findMany({ where: { OR: [{ url: { not: null } }, { driveFileId: { not: null } }] }, select: { imageKey: true } });
  const imageKeys = new Set(images.map((g) => g.imageKey));
  const prevByEnquiry = new Map<string, Map<string, number>>();
  for (const e of new Map(items.map((i) => [i.enquiry.id, i.enquiry])).values()) {
    if (e.emailSentBy && !e.offerRevised) continue;
    const codes = [...new Set(items.filter((i) => i.enquiryId === e.id).map((i) => i.erpItemCode).filter((c): c is string => !!c))];
    prevByEnquiry.set(e.id, await previousRatesByCode(e.id, e.partyName ?? "", codes));
  }
  const out = new Map<string, { docketNumber: string; itemName: string; reasons: string[] }>();
  for (const it of items) {
    const sent = !!it.enquiry.emailSentBy && !it.enquiry.offerRevised;
    const hasImage = !!(it.itemType && it.operationType && it.rmType) && imageKeys.has(makeImageKey(it.itemType, it.operationType, it.rmType));
    const reasons = validationBlockers(
      { ...it, cost: it.cost ? Number(it.cost) : null, vaPercent: it.vaPercent ? Number(it.vaPercent) : null },
      { sent, hasImage, previousRate: it.erpItemCode ? prevByEnquiry.get(it.enquiryId)?.get(it.erpItemCode) : null },
    );
    if (reasons.length) out.set(it.id, { docketNumber: it.enquiry.docketNumber, itemName: it.itemName, reasons });
  }
  return out;
}
