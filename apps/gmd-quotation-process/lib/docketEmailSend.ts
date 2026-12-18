import "server-only";
import { prisma } from "@/lib/prisma";
import { serializeEnquiry } from "@/lib/costCalculator";
import { getOfferOtherTerm } from "@/lib/offerOtherTerm";
import { buildDocketEmailHtml, buildDocketEmailSubject, buildItemsClause, DOCKET_EMAIL_SENDING_STALE_MS } from "@/lib/docketEmailTemplate";
import { isBlockedPartyEmail, mergeMandatoryCc } from "@/lib/enquiryEmailParty";
import { DOCKET_EMAIL_ALWAYS_CC, sendDocketEmailViaN8n } from "@/lib/services/n8nEmail";
import type { OfferLetterTemplateData } from "@/types/offer-lettter";

export interface SendDocketOptions {
  userId: string;
  allowNoThread?: boolean;
  /** Mail thread picked in the Send dialog; the docket is linked to it and the offer goes there. */
  threadId?: string;
  revised?: boolean;
  reverseAuction?: boolean;
  /** Only these lines go in the offer (auto quotation); all of them when left out. */
  itemIds?: string[];
  /** Names of the lines left out, told to the client in the mail. */
  leftOut?: string[];
}

type NamedItem = { id: string; itemName: string; size?: string | null; itemType?: string | null };

/** Unpriced lines to name in the mail; companion-flange sets are part of their valve and not named. */
export function unpricedNames(all: NamedItem[], priced: { id: string }[]): string[] {
  const ok = new Set(priced.map((i) => i.id));
  const names = all
    .filter((i) => !ok.has(i.id) && !/^CF\s*SET/i.test(i.itemType ?? "") && !/^CF set for/i.test(i.itemName))
    .map((i) => [i.itemName, i.size && !i.itemName.includes(i.size) ? i.size : ""].filter(Boolean).join(" ").trim());
  return [...new Set(names)];
}

/** The one send path of a docket's offer mail: the Send button (sendDocketEmailAction) and the auto quotation job. Callers check access. */
export async function sendDocketEmail(enquiryId: string, opts: SendDocketOptions) {
    const { userId, allowNoThread = false, revised = false, reverseAuction = false } = opts;
    const enquiry = await prisma.enquiry.findUnique({
      where: { id: enquiryId },
      include: { items: { orderBy: { position: "asc" } } },
    });
    if (!enquiry) return { success: false, error: "Docket not found." };
    if (!enquiry.emailApproved) {
      return { success: false, error: "Approve this docket (tick) before sending." };
    }
    if (enquiry.emailSentBy) {
      return { success: false, error: "This docket email has already been sent." };
    }
    // Send button: offers are never held for a missing cost (Puja, 18 Dec 2026). Only priced lines go;
    // the rest are named in the mail as following separately.
    if (!opts.itemIds) {
      const priced = enquiry.items.filter((i) => (parseFloat(String(i.quotedRate ?? "").replace(/[^0-9.-]/g, "")) || 0) > 0);
      if (priced.length === 0) return { success: false, error: "No item has a quoted rate yet." };
      if (priced.length < enquiry.items.length) {
        opts = {
          ...opts,
          itemIds: priced.map((i) => i.id),
          leftOut: opts.leftOut ?? unpricedNames(enquiry.items, priced),
        };
      }
    }
    const to = (enquiry.senderEmail || "").trim();
    if (!to || isBlockedPartyEmail(to)) {
      return { success: false, error: "No recipient (sender email) on this docket." };
    }

    // The quotation should go back as a reply in the thread the RFQ arrived on.
    // Resolve the latest thread linked to this docket number. When there is
    // none, refuse (code NO_THREAD) unless the caller opted into a plain new
    // email via allowNoThread.
    const { findLatestLinkedThread } = await import("@/lib/docketThreadResolver");
    if (opts.threadId) {
      const { linkDocketThread } = await import("@/lib/docketThreadLink-server");
      await linkDocketThread(enquiry, opts.threadId, userId);
    }
    let linkedThread = await findLatestLinkedThread(enquiry.docketNumber);
    if (!linkedThread) {
      const { autoLinkDocketThreads } = await import("@/lib/docketThreadLink-server");
      await autoLinkDocketThreads({ enquiryId });
      linkedThread = await findLatestLinkedThread(enquiry.docketNumber);
    }
    if (!linkedThread && !allowNoThread) {
      return {
        success: false,
        error: "Linked email thread not found",
        // Lets the client offer "send as a new mail" instead of failing.
        code: "NO_THREAD" as const,
      };
    }

    // Claim the send in one conditional write so two clicks (or a refresh mid-send) cannot both pass the
    // "not sent" check above. A claim older than the stale window is treated as abandoned (crash/restart).
    const claimedAt = new Date();
    const claim = await prisma.enquiry.updateMany({
      where: {
        id: enquiryId,
        emailSentBy: null,
        OR: [
          { emailSendingAt: null },
          { emailSendingAt: { lt: new Date(claimedAt.getTime() - DOCKET_EMAIL_SENDING_STALE_MS) } },
        ],
      },
      data: { emailSendingAt: claimedAt },
    });
    if (claim.count === 0) {
      return { success: false, error: "This docket email is already being sent (or was just sent). Refresh to see its status." };
    }
    try {
    // Always Cc the fixed address, merged with the docket's other emails and
    // de-duplicated case-insensitively. Blocked addresses are dropped and the
    // party's mandatory Cc is (re)added.
    const ccEmails = mergeMandatoryCc(
      enquiry.partyName,
      (enquiry.emailAddress || "")
        .split(",")
        .map((e) => e.trim())
        .filter(Boolean),
    );
    if (!ccEmails.some((e) => e.toLowerCase() === DOCKET_EMAIL_ALWAYS_CC)) {
      ccEmails.push(DOCKET_EMAIL_ALWAYS_CC);
    }
    const cc = ccEmails.join(", ");

    const raRound = reverseAuction ? enquiry.reverseAuctionCount + 1 : 0;
    // Reuse the Offer PDF pipeline for the attachment.
    const { buildOfferPdf } = await import("@/lib/offerPdf");
    const pdfRes = await buildOfferPdf(
      { docketNo: enquiry.docketNumber } as unknown as OfferLetterTemplateData,
      enquiryId,
      { bypassFreeze: true, raRound, itemIds: opts.itemIds },
    );
    if (!pdfRes.success || !pdfRes.pdfBase64) {
      return { success: false, error: pdfRes.error || "Failed to generate the offer PDF." };
    }
    const pdfBuffer = Buffer.from(pdfRes.pdfBase64, "base64");

    // Project sentence source: project reference, else utility, else state.
    const offered = opts.itemIds ? enquiry.items.filter((i) => opts.itemIds!.includes(i.id)) : enquiry.items;
    const projectName =
      (enquiry.projectReference || "").trim() ||
      (enquiry.utility || "").trim() ||
      (enquiry.state || "").trim();

    // One item is named in the mail; several point at the attached BOQ rather
    // than re-listing every line the Offer PDF already carries.
    const itemsClause = buildItemsClause(
      offered.map((item) => item.itemNameMerge || item.itemName || ""),
    );

    // Items with different schedules: the offer states each one, so the mail must not promise a single date for all.
    const schedules = [...new Set(offered.map((i) => (i.deliverySchedule || "").trim()).filter(Boolean))];
    const deliverySchedule = schedules.length > 1 ? "Item-wise, as per offer" : schedules[0] || "READY STOCK";

    const state = (enquiry.state || "").trim();
    const subject = buildDocketEmailSubject({ docketNumber: enquiry.docketNumber, revised, raRound });
    const html = buildDocketEmailHtml({
      docketNumber: enquiry.docketNumber,
      revised,
      projectName,
      itemsClause,
      paymentTerms: enquiry.paymentTerms || "",
      freight: `F.O.R. Site${state ? ` (${state})` : ""}`,
      deliverySchedule,
      otherTerms: await getOfferOtherTerm(enquiryId),
      leftOut: opts.leftOut,
      pdfUrl: pdfRes.driveUrl ?? "",
      fileName: pdfRes.fileName || `${enquiry.docketNumber}.pdf`,
    });

    const send = await sendDocketEmailViaN8n({
      to,
      cc,
      subject,
      html,
      docketNumber: enquiry.docketNumber,
      fileName: pdfRes.fileName || `${enquiry.docketNumber}.pdf`,
      pdfBuffer,
      threadId: linkedThread?.threadId,
    });
    if (!send.success) {
      return { success: false, error: send.error || "Email sending failed." };
    }

    const [updated] = await prisma.$transaction([
      prisma.enquiry.update({
        where: { id: enquiryId },
        data: {
          emailSentBy: userId,
          emailSendingAt: null,
          offerRevised: false,
          ...(raRound ? { reverseAuctionCount: raRound, reverseAuctionStatus: "Yes" } : {}),
        },
        include: { items: { orderBy: { position: "asc" } } },
      }),
      ...(raRound
        ? [prisma.reverseAuctionSend.create({ data: { enquiryId, round: raRound, sentBy: userId } })]
        : []),
    ]);
    // WhatsApp to the client that the quotation is in their mail. Never throws: the mail has already gone.
    const { queueOfferMessage } = await import("@/lib/waMessages-server");
    await queueOfferMessage({
      docketNumber: enquiry.docketNumber, contactNo: enquiry.contactNo, contactPerson: enquiry.contactPerson,
      projectReference: enquiry.projectReference, email: to, revised: revised || raRound > 0,
    });
    return { success: true, data: serializeEnquiry(updated) };
    } finally {
      // Success already cleared the flag with the sent marker; this only releases a failed or thrown send.
      await prisma.enquiry
        .updateMany({ where: { id: enquiryId, emailSendingAt: claimedAt }, data: { emailSendingAt: null } })
        .catch((e: unknown) => console.error("[send-docket-email] failed to release sending flag", e));
    }
}
