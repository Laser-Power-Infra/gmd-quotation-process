import type { TablePage, TableQuery } from "@gmd/ui/components/data-table/types";
import type { TabKey } from "./columns";

export type ActionResult<T> = { success: true; data: T } | { success: false; error: string };

export const REMINDER_STATUSES = ["Planned", "Held", "Sent", "Failed", "Stopped"] as const;
export type ReminderStatus = (typeof REMINDER_STATUSES)[number];

/** Why a reminder is held (needs a person) or stopped (nothing more to chase). */
export const HOLD_REASONS = {
  status_hold: "Follow-up status is HOLD / WAIT",
  legal: "Under litigation",
  disputed: "Disputed",
  promise_pending: "Promised date not passed",
  old_dues_unconfirmed: "Old dues not yet confirmed (OK - correct)",
  bank_receipt_unmapped: "Receipt in bank, not in ERP",
  no_thread: "No invoice mail thread to reply into",
  debtors_stale: "Debtor ledger not re-synced recently",
  unallocated_credit: "Unallocated receipt / advance / credit note on the party",
  no_email: "No mail address for the party",
} as const;
export type HoldReason = keyof typeof HOLD_REASONS;

export const STOP_REASONS = {
  not_open: "Invoice no longer open",
  brs_matched: "Receipt matched in the BRS (paid)",
} as const;
export type StopReason = keyof typeof STOP_REASONS;

export type ReminderMode = "dry" | "test" | "live";

/** A row of the Held / Send log tables: dates yyyy-mm-dd text, amounts numbers. */
export type ReminderRow = { id: string } & Record<string, string | number | null>;
export type ReminderPageData = TablePage<ReminderRow>;

/** Server Actions the host passes in; the host owns auth and feature flags. */
export interface DebtorRemindersActions {
  loadPage: (tab: TabKey, query: TableQuery) => Promise<ActionResult<ReminderPageData>>;
  loadFacet: (tab: TabKey, field: string, query: TableQuery) => Promise<ActionResult<string[]>>;
}
