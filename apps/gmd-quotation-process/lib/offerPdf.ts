import "server-only";

import fs from "fs";
import path from "path";
import { generateOfferLetterPdf } from "./generatePdf";
import { buildOfferXlsx, OFFER_XLSX_MIME } from "./offerXlsx";
import { OfferLetterTemplateData } from "@/types/offer-lettter";
import { uploadFileToDrive } from "./gdrive";
import { prisma } from "@/lib/prisma";
import { getItemNameMerge } from "./costCalculator";
import { offerActuatorLine } from "./offerActuatorLine";
import { makeImageKey } from "./imageKey";
import { oneClickAccess } from "./oneClickAccess";
import { reverseAuctionPrefix } from "./docketEmailTemplate";
import { approvalTerm } from "./commercialTerms";
import { getOfferOtherTerm } from "./offerOtherTerm";

function extractDriveFileId(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    // Handles: https://drive.google.com/file/d/{id}/view , https://drive.google.com/open?id={id}, https://drive.google.com/uc?id={id}, webViewLink
    const u = new URL(url);
    const byPath = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (byPath) return byPath[1];
    const idParam = u.searchParams.get("id");
    if (idParam) return idParam;
  } catch {}
  // Fallback: treat whole string as id if it looks like a drive id (no slashes)
  if (url && !url.includes("/") && url.length >= 20) return url;
  return null;
}

/** "Offer For Supply under @ <utility, else project>"; without either the sentence ends at "Supply". */
const offerSubject = (utility?: string | null, project?: string | null) => {
  const under = (utility ?? "").trim() || (project ?? "").trim();
  return under ? `Offer For Supply under @ ${under}` : "Offer For Supply";
};

export type OfferFormat = "pdf" | "xlsx";

/** The docket with its items, by id or else by docket number. Read only. */
export async function loadOfferEnquiry(rowData: OfferLetterTemplateData, enquiryId?: string) {
  let dbEnquiry = null;
  if (enquiryId) {
    dbEnquiry = await prisma.enquiry.findUnique({
      where: { id: enquiryId },
      include: { items: { orderBy: { position: "asc" } } },
    });
  }
  if (!dbEnquiry && rowData.docketNo) {
    dbEnquiry = await prisma.enquiry.findUnique({
      where: { docketNumber: rowData.docketNo },
      include: { items: { orderBy: { position: "asc" } } },
    });
  }
  return dbEnquiry;
}

/**
 * The one place the offer's content is put together; the PDF and the Excel are both rendered
 * from what it returns. Read only (database reads, plus image thumbnails unless withImages is false).
 */
export async function assembleOfferData(
  rowData: OfferLetterTemplateData,
  dbEnquiry: Awaited<ReturnType<typeof loadOfferEnquiry>>,
  options?: { raRound?: number; withImages?: boolean; itemIds?: string[] },
): Promise<OfferLetterTemplateData> {
    let finalRowData: OfferLetterTemplateData = { ...rowData };

    if (dbEnquiry) {
      const pbg = dbEnquiry.pbg;
      let months = 18;
      if (pbg && pbg !== "NA") {
        const match = pbg.match(/For\s+(\d+)\s+Months?/i);
        if (match) {
          months = parseInt(match[1], 10);
        }
      }

      // Build base items with itemType/operationType/rmType kept for image lookup (not exposed directly in template except via rowspan grouping)
      // An item with no quantity (null or 0) is left out of the offer altogether.
      const rawItems = (dbEnquiry.items || []).filter((item: any) => Number(item.quantity) > 0 && (!options?.itemIds || options.itemIds.includes(item.id)));
      const baseItems = rawItems.map((item: any) => {
        const mergedName = getItemNameMerge(item) || item.itemNameMerge || "";
        // No merged name at all -> the row is not a product we can quote. This covers both a
        // null EnquiryItem.itemNameMerge and a row whose merge fields are all blank.
        const isNotOurProduct = mergedName.trim() === "";
        const itemType = (item.itemType || "").trim();
        const operationType = (item.operationType || "").trim();
        const rmType = (item.rmType || "").trim();
        // A "not our product" row never joins an image group, otherwise an image rowspan
        // would span across its colspan=8 cell and break the table layout.
        const hasKeyParts = !isNotOurProduct && !!(itemType && operationType && rmType);
        const imageKey = hasKeyParts
          ? makeImageKey(itemType, operationType, rmType)
          : isNotOurProduct
            ? `__nop__${item.id}`
            : `__no_key__${item.id}`;
        return {
          itemName: item.itemName,
          // Actuator line on its own line; part of the name, so rows merge only when the actuator matches too.
          partyItemName: [mergedName, offerActuatorLine(item)].filter(Boolean).join("\n"),
          isNotOurProduct,
          quantity: item.quantity ? Number(item.quantity) : 0,
          quotationRate: item.quotedRate ? parseFloat(item.quotedRate) : 0,
          quotedRateGst: item.quotedRateGst ? parseFloat(item.quotedRateGst) : 0,
          totalValue: item.totalValue ? parseFloat(item.totalValue) : 0,
          unit: "Nos." as const,
          deliverySchedule: item.deliverySchedule || "2-3 weeks",
          // internal grouping key
          __imageKey: imageKey,
          __hasKeyParts: hasKeyParts,
        };
      });

      // Fetch manually uploaded images for the distinct keys present in this enquiry
      const distinctKeys = [...new Set(baseItems.filter((b: any) => b.__hasKeyParts).map((b: any) => b.__imageKey as string))];
      const imageByKey = new Map<string, string | null>();
      // The Excel has no image column, so it skips the thumbnail downloads.
      if (distinctKeys.length && options?.withImages !== false) {
        try {
          const genImages = await prisma.generatedImage.findMany({
            where: { imageKey: { in: distinctKeys } },
            select: { imageKey: true, driveFileId: true, url: true, status: true },
          });
          // Only consider uploaded images (manual uploads have driveFileId; status ready, but we accept any that has driveFileId or url)
          for (const g of genImages) {
            const hasUploadedImage = !!(g.driveFileId || g.url);
            if (!hasUploadedImage) {
              imageByKey.set(g.imageKey, null);
              continue;
            }
            const driveFileId = g.driveFileId || extractDriveFileId(g.url);
            if (!driveFileId) {
              imageByKey.set(g.imageKey, null);
              continue;
            }
            // Small thumbnail; public "anyone with link" files only
            const thumbUrl = `https://drive.google.com/thumbnail?id=${driveFileId}&sz=w300`;
            try {
              const resp = await fetch(thumbUrl, { cache: "no-store" } as any);
              if (!resp.ok) {
                console.warn(`[PDF] thumbnail fetch failed for ${g.imageKey} id=${driveFileId} status=${resp.status}`);
                imageByKey.set(g.imageKey, null);
                continue;
              }
              const ct = resp.headers.get("content-type") || "image/jpeg";
              // Reject HTML (Drive viewer page) — indicates permission or wrong url
              if (ct.includes("text/html")) {
                console.warn(`[PDF] thumbnail returned HTML for ${g.imageKey} id=${driveFileId}`);
                imageByKey.set(g.imageKey, null);
                continue;
              }
              const buf = Buffer.from(await resp.arrayBuffer());
              const b64 = buf.toString("base64");
              const dataUrl = `data:${ct};base64,${b64}`;
              imageByKey.set(g.imageKey, dataUrl);
            } catch (e) {
              console.warn(`[PDF] thumbnail fetch error for ${g.imageKey} id=${driveFileId}:`, e);
              imageByKey.set(g.imageKey, null);
            }
          }
          // Ensure every distinct key has an entry (null if no uploaded image)
          for (const k of distinctKeys) if (!imageByKey.has(k)) imageByKey.set(k, null);
        } catch (e) {
          console.error("[PDF] failed to load generated images for enquiry", dbEnquiry.id, e);
          for (const k of distinctKeys) imageByKey.set(k, null);
        }
      }

      // Compute rowspan groups:
      // - Image: consecutive rows sharing the same non-empty imageKey are merged.
      // - Name: within each image group, consecutive rows sharing the exact same non-empty partyItemName are merged.
      //         Rows with different item names each receive nameRowspan = 1 so different names are never merged.
      // - Not our product: a row with no merged name is emitted on its own as a single
      //   colspan cell, terminates the group above it and starts a fresh one below.
      // slNo is server-computed and only advances for quotable rows so the SL NO column
      // stays contiguous instead of skipping a number for each "not our product" row.
      const items: any[] = [];
      let slNo = 0;
      let idx = 0;
      while (idx < baseItems.length) {
        if (baseItems[idx].isNotOurProduct) {
          // Zeroed so the footer totals (totalItemwise / totalQuantity / totalItemwiseGst)
          // and totalItemwiseValue all exclude this item.
          items.push({
            itemName: baseItems[idx].itemName,
            partyItemName: "",
            isNotOurProduct: true,
            slNo: 0,
            quantity: 0,
            quotationRate: 0,
            quotedRateGst: 0,
            totalValue: 0,
            unit: baseItems[idx].unit,
            deliverySchedule: baseItems[idx].deliverySchedule,
            imageDataUrl: null,
            imageRowspan: 0,
            nameRowspan: 0,
          });
          idx++;
          continue;
        }

        const curKey = baseItems[idx].__imageKey as string;
        const curHasParts = baseItems[idx].__hasKeyParts as boolean;
        let groupEnd = idx + 1;
        if (curHasParts) {
          while (groupEnd < baseItems.length && baseItems[groupEnd].__imageKey === curKey && baseItems[groupEnd].__hasKeyParts) {
            groupEnd++;
          }
        }
        const groupLen = groupEnd - idx;
        const groupImageDataUrl = curHasParts ? (imageByKey.get(curKey) ?? null) : null;

        let j = idx;
        while (j < groupEnd) {
          const curName = (baseItems[j].partyItemName || "").trim();
          let nameEnd = j + 1;
          if (curName) {
            while (nameEnd < groupEnd && (baseItems[nameEnd].partyItemName || "").trim() === curName) {
              nameEnd++;
            }
          }
          const nameLen = nameEnd - j;
          for (let k = j; k < nameEnd; k++) {
            const b = baseItems[k];
            const isFirstInImageGroup = k === idx;
            const isFirstInNameGroup = k === j;
            items.push({
              itemName: b.itemName,
              partyItemName: b.partyItemName,
              isNotOurProduct: false,
              slNo: ++slNo,
              quantity: b.quantity,
              quotationRate: b.quotationRate,
              quotedRateGst: b.quotedRateGst,
              totalValue: b.totalValue,
              unit: b.unit,
              deliverySchedule: b.deliverySchedule,
              imageDataUrl: isFirstInImageGroup ? groupImageDataUrl : null,
              imageRowspan: isFirstInImageGroup ? groupLen : 0,
              nameRowspan: isFirstInNameGroup ? nameLen : 0,
            });
          }
          j = nameEnd;
        }

        idx = groupEnd;
      }

      const totalItemwiseValue = items.reduce((sum: number, item: any) => sum + item.quantity * item.quotationRate, 0);

      finalRowData = {
        ...finalRowData,
        docketNo: dbEnquiry.docketNumber,
        state: dbEnquiry.state || "",
        partyName: dbEnquiry.partyName,
        subject: `${reverseAuctionPrefix(options?.raRound)}${offerSubject(dbEnquiry.utility, dbEnquiry.projectReference)}`,
        price: `The Quoted prices are on ${dbEnquiry.priceExWorks ? "Ex-Works" : "Firm"} basis, valid for 60days.`,
        paymentTerms: dbEnquiry.paymentTerms || "",
        inspection: dbEnquiry.inspection || "",
        warranty: `The warranty shall be valid as per the standard maintenance clause on our website and to the maximum period of ${months} months from the date of supply.`,
        approval: approvalTerm(totalItemwiseValue),
        deliveryDestination: dbEnquiry.state || "",
        otherTerms: dbEnquiry.id ? await getOfferOtherTerm(dbEnquiry.id) : "",
        items,
        totalItemwiseValue,
      };
    }

    return finalRowData;
}

/**
 * Server-only Offer builder (PDF by default, Excel when options.format is "xlsx"). The browser
 * reaches it only through `generateOfferPdfAction` (lib/generate-offer-pdf.ts), which never bypasses the freeze.
 * Offers go to parties as PDF only. The Excel is an internal copy: refused once frozen like the PDF,
 * but it neither uses up the one-time access nor is uploaded to Drive.
 * @param options.bypassFreeze When true the one-time Offer PDF freeze is
 *   ignored — no `oneClickAccess` refusal and no `offerPdfGeneratedAt` write.
 *   Used when the PDF is generated only to attach to a docket email, which is
 *   independent of the manual "Generate PDF" one-time access.
 */
export async function buildOfferPdf(
  rowData: OfferLetterTemplateData,
  enquiryId?: string,
  options?: { bypassFreeze?: boolean; raRound?: number; format?: OfferFormat; itemIds?: string[] },
) {
  const bypassFreeze = options?.bypassFreeze === true;
  try {
    const dbEnquiry = await loadOfferEnquiry(rowData, enquiryId);

    // Apply oneClickAccess rules (skipped when generating solely for an email).
    if (dbEnquiry && !bypassFreeze) {
      const check = oneClickAccess((dbEnquiry as any).apm, (dbEnquiry as any).offerPdfGeneratedAt)
      if (!check.allowed) {
        return { success: false, error: check.reason }
      }
    }

    const format: OfferFormat = options?.format === "xlsx" ? "xlsx" : "pdf";
    const finalRowData = await assembleOfferData(rowData, dbEnquiry, { raRound: options?.raRound, withImages: format === "pdf", itemIds: options?.itemIds });

    // Load Handlebars template dynamically
    const templatePath = path.join(process.cwd(), "lib", "offer_letter.hbs");
    const templateSource = fs.readFileSync(templatePath, "utf-8");

    // Load and convert logo.jpg to base64 Data URL
    try {
      const logoPath = path.join(process.cwd(), "public", "logo.jpg");
      console.log("PDF Generation: logoPath = ", logoPath, ", exists = ", fs.existsSync(logoPath));
      if (fs.existsSync(logoPath)) {
        const logoBuffer = fs.readFileSync(logoPath);
        finalRowData.logoDataUrl = `data:image/jpeg;base64,${logoBuffer.toString("base64")}`;
        console.log("PDF Generation: successfully set logoDataUrl. Length = ", finalRowData.logoDataUrl.length);
      } else {
        console.log("PDF Generation: logo.jpg NOT found at", logoPath);
      }
    } catch (e) {
      console.error("Failed to load logo.jpg for PDF:", e);
    }

    const cleanState = (finalRowData.state || "UNKNOWN").trim().toUpperCase().replace(/[^A-Z0-9]/g, "_");
    const cleanParty = (finalRowData.partyName || "PARTY").trim().toUpperCase().replace(/[^A-Z0-9]/g, "_");
    const cleanDocket = (finalRowData.docketNo || "DOCKET").trim().toUpperCase().replace(/[^A-Z0-9]/g, "_");
    const fileName = `${cleanState}_${cleanParty}_${cleanDocket}.${format}`.replace(/__+/g, "_");
    const mimeType = format === "xlsx" ? OFFER_XLSX_MIME : "application/pdf";

    // Generate the file in memory (no filesystem write)
    const pdfBuffer = format === "xlsx" ? buildOfferXlsx(finalRowData) : await generateOfferLetterPdf(templateSource, finalRowData, {});

    // Upload generated PDF to Google Drive (uploadFileToDrive also grants
    // "anyone with the link" read access, so the returned URL is shareable).
    // The Excel is an internal copy only (offers go to parties as PDF), so it never gets a link.
    let driveUrl: string | null = null;
    if (format === "pdf") {
      try {
        const uploaded = await uploadFileToDrive(fileName, mimeType, pdfBuffer.toString("base64"));
        driveUrl = uploaded.url;
      } catch (e) {
        console.error("Failed to upload generated PDF to Google Drive:", e);
      }
    }

    // If apm === "Yes", freeze after first successful generation (one-time).
    // Skipped when generating only to attach to an email, and for the internal Excel copy,
    // so the PDF for the party can always still be generated after an Excel.
    if (!bypassFreeze && format === "pdf" && dbEnquiry && (dbEnquiry as any).apm === "Yes" && !(dbEnquiry as any).offerPdfGeneratedAt) {
      try {
        const { auth } = await import("@/auth")
        const session = await auth()
        const userId = (session?.user as any)?.id ?? null
        // Atomic update: only if still null (prevents double-click race)
        const updated = await prisma.enquiry.updateMany({
          where: { id: (dbEnquiry as any).id, offerPdfGeneratedAt: null },
          data: { offerPdfGeneratedAt: new Date(), offerPdfGeneratedBy: userId },
        })
        if (updated.count === 0) {
          // Another request already consumed the one-time access
          const fresh = await prisma.enquiry.findUnique({ where: { id: (dbEnquiry as any).id }, select: { offerPdfGeneratedAt: true } })
          if (fresh?.offerPdfGeneratedAt) {
            // PDF already generated concurrently; we still return success for this caller but freeze stands
          }
        }
      } catch (e) {
        console.error("Failed to freeze offer PDF one-time flag:", e)
      }
    }

    return {
      success: true,
      // Named pdfBase64 for the existing callers; it holds the Excel when format is "xlsx" (see mimeType).
      pdfBase64: pdfBuffer.toString("base64"),
      mimeType,
      fileName,
      docketNo: finalRowData.docketNo,
      driveUrl,
    };
  } catch (error: any) {
    console.error(`Error generating PDF for docket ${rowData.docketNo}:`, error);
    return {
      success: false,
      error: error.message || "Failed to generate PDF on server",
    };
  }
}
