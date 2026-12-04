import type { HoldReason, StopReason } from "./types";

// Verification gate: every reminder passes this before it can be sent. Pure. `stopped` means there is nothing left to
// chase (paid); `held` means a person must look (shown on the Held reminders screen); `ok` is allowed.

export interface GateInput {
  now: Date;
  /** Latest Debtor.syncedAt (ISO), null when the ledger was never synced. */
  debtorsSyncedAt: string | null;
  /** Invoice still has a positive open balance in the re-synced ledger. */
  invoiceOpen: boolean;
  /** Party has an unallocated receipt, advance or credit note that may cover the invoice. */
  unallocatedCredit: boolean;
  /** LedgerFollowUp.status, free text: HOLD / WAIT / LEGAL / DISPUTED are read, anything else is ignored. */
  followUpStatus: string | null;
  underLitigation: boolean;
  disputed: boolean;
  promisedDate: string | null; // yyyy-mm-dd
  today: string; // yyyy-mm-dd, India
  /** Invoice is an old due that Pritha / Koushal must first mark "OK - correct". */
  oldDue: boolean;
  oldDueConfirmed: boolean;
  /** BRS: a receipt for this party sits in the bank statement but not in the ERP. */
  bankReceiptUnmapped: boolean;
  /** BRS: a receipt for this very invoice was matched. */
  brsReceiptMatched: boolean;
  hasThread: boolean;
}

export type GateResult = { outcome: "ok" } | { outcome: "stopped"; reasons: StopReason[] } | { outcome: "held"; reasons: HoldReason[] };

/** The ledger syncs nightly (01:55); older than this and the open balance cannot be trusted. */
export const MAX_LEDGER_AGE_HOURS = 30;

export function verifyForSend(i: GateInput): GateResult {
  const stop: StopReason[] = [];
  if (!i.invoiceOpen) stop.push("not_open");
  if (i.brsReceiptMatched) stop.push("brs_matched");
  if (stop.length) return { outcome: "stopped", reasons: stop };

  const status = (i.followUpStatus ?? "").trim().toUpperCase();
  const held: HoldReason[] = [];
  const stale = !i.debtorsSyncedAt || i.now.getTime() - new Date(i.debtorsSyncedAt).getTime() > MAX_LEDGER_AGE_HOURS * 3_600_000;
  if (stale) held.push("debtors_stale");
  if (i.unallocatedCredit) held.push("unallocated_credit");
  if (status === "HOLD" || status === "WAIT") held.push("status_hold");
  if (i.underLitigation || status === "LEGAL") held.push("legal");
  if (i.disputed || status === "DISPUTED") held.push("disputed");
  // a promise for today or later is still running; only a passed date releases the reminder
  if (i.promisedDate && i.promisedDate >= i.today) held.push("promise_pending");
  if (i.oldDue && !i.oldDueConfirmed) held.push("old_dues_unconfirmed");
  if (i.bankReceiptUnmapped) held.push("bank_receipt_unmapped");
  if (!i.hasThread) held.push("no_thread");
  return held.length ? { outcome: "held", reasons: held } : { outcome: "ok" };
}
