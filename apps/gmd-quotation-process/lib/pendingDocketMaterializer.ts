/**
 * Pure helpers for turning a `DocketQuotationThread` into a new docket
 * (`Enquiry`). The party name is resolved by matching the thread's external
 * emails against the addresses of previously created dockets, falling back to
 * the thread's own `sub_category` (when it holds a real party), then "Unknown".
 */

import {
  extractEmailsFromValue,
  isExternalEmail,
  isInternalEmail,
  isSpamOrBotEmail,
  PARTY_SENTINELS,
} from "./enquiryEmailParty";

// Sender / cc split helpers live with the other pure email helpers; re-exported
// here so scheduled-job code has a single import surface.
export {
  threadSenderEmails,
  threadCcEmails,
  splitThreadEmails,
  threadEmailLists,
  partyKey,
} from "./enquiryEmailParty";
export type {
  ThreadEmailFields,
  EmailListEntry,
  EmailSplitSource,
  ThreadEmailSplit,
} from "./enquiryEmailParty";

export type PartyNameSource = "email" | "partyName" | "subCategory" | "mailText" | "unknown";

export interface ThreadPartyFields {
  subCategory: string | null;
  /** The thread's own party column, usually more specific than `sub_category`. */
  partyName?: string | null;
  sender: string | null;
  toDetails: unknown;
  ccDetails: unknown;
}

/**
 * Our own group companies. A mail forwarded by our staff often carries our own
 * company as its "party", so these are never taken as the client of an
 * automatically made docket. A hand-made docket can still name them.
 */
const OWN_GROUP_COMPANY = /\b(laser\s*power|g\.?\s*m\.?\s*dalui|gmd\s*(?:&|and)?\s*sons|uic\s*(?:udyog|wires)|ceebuild|dailmer)\b/i;

export function isOwnGroupCompany(name: string | null | undefined): boolean {
  return OWN_GROUP_COMPANY.test(String(name ?? ""));
}

export function isRealPartyName(subCategory: string | null | undefined): boolean {
  const value = String(subCategory ?? "").trim();
  if (!value) return false;
  if (isOwnGroupCompany(value)) return false;
  return !PARTY_SENTINELS.has(value.toUpperCase());
}

/** External emails mentioned by a thread, lower-cased and de-duplicated. */
export function threadExternalEmails(thread: ThreadPartyFields): string[] {
  const emails = [
    ...extractEmailsFromValue(thread.sender),
    ...extractEmailsFromValue(thread.toDetails),
    ...extractEmailsFromValue(thread.ccDetails),
  ].filter(isExternalEmail);
  return Array.from(new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean)));
}

/** Internal (GMD / Laser) addresses mentioned by a thread, de-duplicated. */
export function threadInternalEmails(thread: ThreadPartyFields): string[] {
  const emails = [
    ...extractEmailsFromValue(thread.sender),
    ...extractEmailsFromValue(thread.toDetails),
    ...extractEmailsFromValue(thread.ccDetails),
  ].filter((e) => isInternalEmail(e) && !isSpamOrBotEmail(e));
  return Array.from(new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean)));
}

/**
 * Emails to store on the new docket: the thread's external addresses, or its
 * internal (GMD / Laser) ones when the mail is internal-only. Internal values
 * are shown with an "Internal" tag in the quotation table.
 */
export function threadPreferredEmails(thread: ThreadPartyFields): string[] {
  const external = threadExternalEmails(thread);
  return external.length > 0 ? external : threadInternalEmails(thread);
}

/**
 * Builds an `email -> partyName` map from the addresses of previous dockets:
 * existing enquiries (`emailAddress` + `partyName`) and already-assigned threads
 * (`docketNo` set, `sub_category` holding a real party name). First writer wins.
 */
export function buildEmailPartyMap(input: {
  enquiries: { emailAddress: string | null; senderEmail?: string | null; partyName: string }[];
  assignedThreads: ThreadPartyFields[];
}): Map<string, string> {
  const map = new Map<string, string>();

  const put = (email: string, partyName: string) => {
    const key = email.trim().toLowerCase();
    if (!key || !partyName) return;
    if (!map.has(key)) map.set(key, partyName);
  };

  for (const enq of input.enquiries) {
    const party = String(enq.partyName ?? "").trim();
    if (!isRealPartyName(party)) continue;
    const emails = [
      ...extractEmailsFromValue(enq.emailAddress),
      ...extractEmailsFromValue(enq.senderEmail),
    ];
    for (const email of emails) put(email, party);
  }

  for (const thread of input.assignedThreads) {
    const party = String(thread.partyName ?? "").trim() || String(thread.subCategory ?? "").trim();
    if (!isRealPartyName(party)) continue;
    for (const email of threadExternalEmails(thread)) put(email, party);
  }

  return map;
}

export interface DuplicateGuardInput {
  duplicate: string | null | undefined;
  duplicateOfDocket: string | null | undefined;
}

/**
 * A docket may be deleted as a duplicate only when it is flagged
 * `duplicate = Yes` and linked to an original docket. Any items it carries are
 * deleted with it (Prisma cascade); the mail thread is re-pointed at the
 * original by the caller.
 */
export function isDeletableDuplicate(input: DuplicateGuardInput): boolean {
  const dup = String(input.duplicate ?? "").trim().toUpperCase();
  const target = String(input.duplicateOfDocket ?? "").trim();
  return dup === "YES" && target !== "";
}

/**
 * Resolves the party name for a pending thread: first email match against the
 * previous-docket map, then `sub_category` when it is a real party, else
 * "Unknown".
 */
export function resolvePartyForThread(
  thread: ThreadPartyFields,
  emailPartyMap: Map<string, string>,
  matchMailText?: () => string | null,
): { partyName: string; source: PartyNameSource } {
  for (const email of threadExternalEmails(thread)) {
    const found = emailPartyMap.get(email);
    if (found) return { partyName: found, source: "email" };
  }

  const ownParty = String(thread.partyName ?? "").trim();
  if (isRealPartyName(ownParty)) {
    return { partyName: ownParty, source: "partyName" };
  }

  const subCategory = String(thread.subCategory ?? "").trim();
  if (isRealPartyName(subCategory)) {
    return { partyName: subCategory, source: "subCategory" };
  }

  // Last resort before "Unknown": a known party named in the mail subject/body.
  const fromText = matchMailText?.();
  if (fromText) return { partyName: fromText, source: "mailText" };

  return { partyName: "Unknown", source: "unknown" };
}
