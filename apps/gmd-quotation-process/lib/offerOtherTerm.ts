import "server-only";
import { prisma as tenderPrisma } from "@gmd/db-tender";
import { prisma } from "@/lib/prisma";

/** Free-text term 8 of one docket's offer (PDF, Excel and mail). Kept in UtilitySetting, so no column is needed. */
const key = (enquiryId: string) => `offerTerm:${enquiryId}`;
export const OTHER_TERM_MAX = 600;

export async function getOfferOtherTerm(enquiryId: string): Promise<string> {
  return (await tenderPrisma.utilitySetting.findUnique({ where: { key: key(enquiryId) } }))?.value ?? "";
}

export async function setOfferOtherTerm(enquiryId: string, text: string, by: string): Promise<string> {
  const value = text.replace(/\s+/g, " ").trim();
  if (value.length > OTHER_TERM_MAX) throw new Error(`Keep the term within ${OTHER_TERM_MAX} characters.`);
  if (value === await getOfferOtherTerm(enquiryId)) return value;
  // A printed term changed after sending makes the next send a Revised offer.
  if (!(await prisma.enquiry.count({ where: { id: enquiryId } }))) throw new Error("Docket not found.");
  await tenderPrisma.utilitySetting.upsert({ where: { key: key(enquiryId) }, create: { key: key(enquiryId), value, updatedBy: by }, update: { value, updatedBy: by } });
  await prisma.enquiry.updateMany({ where: { id: enquiryId, emailSentBy: { not: null } }, data: { offerRevised: true } });
  return value;
}
