/**
 * Which mail conversation a docket belongs to when no thread names the docket number: the client's own
 * enquiry mail, found by the client's address, the mail's first date and its subject line. Pure; the
 * database side is in docketThreadLink-server.ts.
 */

export interface ThreadOption {
  threadId: string;
  subject: string;
  /** First mail of the conversation. */
  startedAt: Date;
  lastAt: Date | null;
  msgCount: number;
  /** The client is the sender or a recipient of the mail itself, not only quoted in a forwarded text. */
  direct: boolean;
  /** Dockets already recorded on the thread ("" when none). */
  docketNo: string;
}

const DAY = 86_400_000;
/** The enquiry mail comes before the docket, at most this long. */
export const RFQ_LOOKBACK_DAYS = 30;

/** A Gmail thread id carries the time of its first mail (milliseconds in the top bits). Null when it is not one. */
export function threadStartedAt(threadId: string): Date | null {
  if (!/^[0-9a-f]{16}$/i.test(threadId)) return null;
  const ms = Number(BigInt(`0x${threadId}`) >> BigInt(20));
  return ms > Date.UTC(2010, 0, 1) && ms < Date.UTC(2100, 0, 1) ? new Date(ms) : null;
}

/** Subject line without Re:/Fwd: and spacing, so the copies of one conversation compare equal. */
export function subjectKey(subject: string | null | undefined): string {
  return String(subject ?? "").replace(/^(\s*(re|fw|fwd)\s*(\[\d+\])?\s*:)+/i, "").replace(/\s+/g, " ").trim().toLowerCase();
}

/** Our own offer and reminder mails are never the client's enquiry. */
export function isOwnOfferSubject(subject: string | null | undefined): boolean {
  return /^(revised |reverse auction )?offer\b.*\bGMD\b/i.test(subjectKey(subject)) || /\bGMD\/\d{2,4}-\d{2}\/\d+/i.test(subject ?? "");
}

/** Best copy of one conversation: the client on the mail itself, then the longest, then the newest. */
function better(a: ThreadOption, b: ThreadOption): number {
  return Number(b.direct) - Number(a.direct) || b.msgCount - a.msgCount || b.startedAt.getTime() - a.startedAt.getTime();
}

/**
 * The enquiry thread of a docket, only when there is no doubt: exactly one subject line of that client, started
 * in the 30 days before the docket, on no other docket. Two different subjects: null, a person picks.
 */
export function pickEnquiryThread(options: ThreadOption[], docketCreatedAt: Date): ThreadOption | null {
  const to = docketCreatedAt.getTime() + 3_600_000;
  const from = docketCreatedAt.getTime() - RFQ_LOOKBACK_DAYS * DAY;
  const fit = options.filter((o) => !o.docketNo && !isOwnOfferSubject(o.subject) && subjectKey(o.subject) !== ""
    && o.startedAt.getTime() >= from && o.startedAt.getTime() <= to);
  if (new Set(fit.map((o) => subjectKey(o.subject))).size !== 1) return null;
  return [...fit].sort(better)[0];
}

/** One conversation as the n8n mail service returns it; the header is that of the newest mail. */
export interface GmailThread {
  threadId: string; subject: string; sender: string; to: string; cc: string; date: string; msgCount: number; files: string[]; body: string;
}

/** Columns of DocketQuotationThread. The docket is filled only when the whole conversation names exactly one. */
export function enquiryThreadFields(t: GmailThread) {
  const text = `${t.subject}\n${t.files.join("\n").replace(/GMD_(\d{4})_(\d{2})_(\d+)/gi, "GMD/$1-$2/$3")}\n${t.body}`;
  const dockets = new Set([...text.matchAll(/(?<![A-Za-z])GMD\/(20\d{2}-\d{2})\/0*(\d{1,5})\b/gi)].map((m) => `GMD/${m[1]}/${m[2]}`));
  return {
    subject: t.subject, sender: t.sender.slice(0, 500), toDetails: [t.to], ccDetails: [t.cc], date: new Date(t.date), msgCount: t.msgCount,
    body: t.body, bodyPreview: t.body.slice(0, 2000),
    attachNames: t.files.length ? t.files : ["[No Attachments]"], attachLinks: t.files.length ? t.files.map(() => "[No Links]") : ["[No Links]"],
    docketNo: dockets.size === 1 ? [...dockets][0] : null,
  };
}

/** Our offer sent as its own mail and never answered: not the conversation to go on with when another one exists. */
export function isUnansweredOffer(t: { subject: string | null; msgCount: number }): boolean {
  return t.msgCount <= 1 && isOwnOfferSubject(t.subject);
}
