/**
 * HTML body for the docket quotation email sent through n8n.
 *
 * Kept dependency-free so it can run inside the `sendDocketEmail` server action.
 * The markup is table-based and inline-styled for email-client compatibility;
 * swap the visual format here without touching the send pipeline.
 */

/**
 * A docket's `emailSendingAt` claim older than this is treated as abandoned (server crash or restart
 * mid-send) and may be re-claimed. Longer than any real send (PDF build + Drive + n8n).
 */
export const DOCKET_EMAIL_SENDING_STALE_MS = 10 * 60 * 1000;

/** True while a send claimed at `sendingAt` is still in flight (not yet stale). */
export function isDocketEmailSending(sendingAt: string | Date | null | undefined, now = Date.now()): boolean {
  if (!sendingAt) return false;
  const t = new Date(sendingAt).getTime();
  return Number.isFinite(t) && now - t < DOCKET_EMAIL_SENDING_STALE_MS;
}

export interface DocketEmailData {
  docketNumber: string;
  /** Mail revises the prices of an earlier offer. */
  revised?: boolean;
  /** Project / reference shown in the opening sentence (optional). */
  projectName?: string;
  /**
   * Final clause of the offer sentence, built by `buildItemsClause` so a long
   * docket points at the attached BOQ instead of listing every item (optional).
   */
  itemsClause?: string;
  paymentTerms?: string;
  freight?: string;
  deliverySchedule?: string;
  /** The docket's own extra term, as term 8 of the PDF. */
  otherTerms?: string;
  /** Enquired items this offer does not cover yet (no cost); named so the client does not read the offer as complete. */
  leftOut?: string[];
  /** Public URL of the Offer PDF (Drive "anyone with link" link). */
  pdfUrl: string;
  /** Attachment file name, used as the fallback link label. */
  fileName: string;
}

function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** "Reverse " repeated once per reverse-auction round, then "Auction"; "" for round 0. */
export function reverseAuctionPrefix(round = 0): string {
  return round > 0 ? `${"Reverse ".repeat(round)}Auction ` : "";
}

export function buildDocketEmailSubject(
  data: Pick<DocketEmailData, "docketNumber" | "revised"> & { raRound?: number },
): string {
  return `${reverseAuctionPrefix(data.raRound)}${data.revised ? "Revised Offer" : "Offer"} - ${data.docketNumber}`;
}

/**
 * Clause after the quotation reference in the offer sentence.
 *
 * One item is named; several would make the sentence a long list, so it points
 * at the attached BOQ instead. Duplicates collapse, so two sizes of the same
 * item still count as one.
 */
export function buildItemsClause(itemNames: string[]): string {
  const names = [...new Set(itemNames.map((name) => name.trim()).filter(Boolean))];
  if (names.length === 1) return `for the requested ${names[0]}`;
  if (names.length > 1) {
    return "for the items required for the said project as per the attached BOQ";
  }
  return "";
}

function termRow(label: string, value: string | undefined): string {
  const v = (value ?? "").trim();
  if (!v) return "";
  return `<tr>
                <td width="25%" style="padding:9px 0; color:#666666; border-bottom:1px solid #dddddd;">${esc(label)}</td>
                <td style="padding:9px 0; border-bottom:1px solid #dddddd;">${esc(v)}</td>
              </tr>`;
}

export function buildDocketEmailHtml(data: DocketEmailData): string {
  const docket = data.docketNumber;
  const project = (data.projectName ?? "").trim();
  const itemsClause = (data.itemsClause ?? "").trim();

  const projectSentence = project
    ? `<p style="margin:0 0 16px 0;">Thank you for sending the RFQ for the ${esc(project)} project.</p>`
    : "";

  const itemClause = itemsClause ? ` ${esc(itemsClause)}` : "";

  // The mail subject is the thread's when we reply into a thread, so repeat the
  // offer subject in the body.
  const subject = buildDocketEmailSubject(data);

  const terms = [
    termRow("Quotation Reference", docket),
    termRow("Payment Terms", data.paymentTerms),
    termRow("Freight", data.freight),
    termRow("Taxes/GST", "AS PER OFFER"),
    termRow("Delivery Schedule", data.deliverySchedule),
    termRow("Validity of Offer", "60 days"), // same as the price term of the offer PDF
    termRow("Other Terms", data.otherTerms),
  ].join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(subject)}</title>
</head>
<body style="margin:0; padding:0; background:#ffffff; font-family:Arial, Helvetica, sans-serif; color:#222222;">

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;">
  <tr>
    <td align="left" valign="top" style="padding:24px 28px;">

      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;">

        <!-- Greeting & intro -->
        <tr>
          <td style="font-size:15px; line-height:1.7; color:#222222;">
            <p style="margin:0 0 16px 0;">Dear Sir,</p>
            <p style="margin:0 0 16px 0;"><strong>Subject:</strong> ${esc(subject)}</p>
            ${projectSentence}
            <p style="margin:0;">
              Please find our detailed ${data.revised ? "<strong>revised</strong> " : ""}offer below as per reference <strong>${esc(docket)}</strong>${itemClause}.
            </p>${
              data.revised
                ? `
            <p style="margin:16px 0 0 0;">This mail is sent revising the prices of our earlier offer.</p>`
                : ""
            }${
              data.leftOut?.length
                ? `
            <p style="margin:16px 0 0 0;">Our offer for the following item${data.leftOut.length > 1 ? "s" : ""} will be sent separately: ${data.leftOut.map(esc).join("; ")}.</p>`
                : ""
            }
          </td>
        </tr>

        <!-- View Quotation button -->
        <tr>
          <td align="left" style="padding:22px 0;">
            <a href="${esc(data.pdfUrl)}" target="_blank"
               style="display:inline-block; background:#222222; color:#ffffff; font-size:14px; font-weight:bold; text-decoration:none; padding:12px 40px; border-radius:4px;">
              View Quotation
            </a>
          </td>
        </tr>

        <!-- Commercial terms -->
        <tr>
          <td style="font-size:15px; font-weight:bold; color:#222222; padding-bottom:8px;">
            Commercial Terms &amp; Conditions
          </td>
        </tr>
        <tr>
          <td style="padding-bottom:20px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:14px; border-top:1px solid #dddddd;">
              ${terms}
            </table>
          </td>
        </tr>

        <!-- Closing -->
        <tr>
          <td style="font-size:15px; line-height:1.7; color:#222222;">
            <p style="margin:0 0 16px 0;">Please let us know if you require any further clarification or technical specifications.</p>
            <p style="margin:0 0 20px 0; font-style:italic;">Please feel free to contact for any clarifications.</p>
          </td>
        </tr>

        <!-- Signature -->
        <tr>
          <td style="padding-top:16px; border-top:1px solid #dddddd; font-size:15px; line-height:1.7; color:#222222;">
            <div>Thanks &amp; Regards,</div>
            <div style="font-weight:bold; padding-top:6px;">Puja Agarwal</div>
            <div>Director</div>
            <div>GM Dalui and sons Pvt Ltd.</div>
            <div style="font-size:14px; padding-top:2px;">+91 88200 44755</div>
          </td>
        </tr>

      </table>

    </td>
  </tr>
</table>

</body>
</html>`;
}
