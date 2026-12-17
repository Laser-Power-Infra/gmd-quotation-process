"use server";

import { requireAccess, loginRequired } from "@/lib/access";
import type { OfferLetterTemplateData } from "@/types/offer-lettter";
import { buildOfferPdf } from "./offerPdf";

/** Manual "Generate PDF / Excel": a frozen docket refuses both formats; only the PDF (the party's file) uses up the APM one-time access. Only server code (docket email) may bypass it, via buildOfferPdf. */
export async function generateOfferPdfAction(rowData: OfferLetterTemplateData, enquiryId?: string, format?: "pdf" | "xlsx") {
  await requireAccess();
  const denied = await loginRequired(); if (denied) return denied;
  if (enquiryId) {
    // Same compulsory step as the Send button: the offer may be mailed by hand from this file.
    const { basisStop } = await import("@/lib/itemBasis-server");
    const stop = await basisStop(enquiryId);
    if (stop) return { success: false as const, error: stop.replace("Not sent yet.", "Offer not made yet.").replace(/press Send again/i, "generate it again") };
  }
  return buildOfferPdf(rowData, enquiryId, { format: format === "xlsx" ? "xlsx" : "pdf" });
}
