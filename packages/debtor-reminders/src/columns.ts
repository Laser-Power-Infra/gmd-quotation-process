import type { ColumnKind } from "@gmd/ui/components/data-table/types";

// Per-column rules of the Held reminders and Send log tables. The server reads key/kind/filter/sortable;
// the page adds renderers. Every value is computed in SQL (dates as yyyy-mm-dd text).

export type TabKey = "held" | "log";

export interface ReminderColumn {
  key: string;
  label: string;
  kind: ColumnKind;
  filter?: boolean;
  sortable: boolean;
  width?: number;
}

const t = (key: string, label: string, filter = false, width = 140): ReminderColumn => ({ key, label, kind: "text", filter, sortable: true, width });
const d = (key: string, label: string): ReminderColumn => ({ key, label, kind: "date", sortable: true, width: 120 });
const n = (key: string, label: string, filter = false, width = 120): ReminderColumn => ({ key, label, kind: "number", filter, sortable: true, width });

export const HELD_COLUMNS: ReminderColumn[] = [
  d("day", "Planned on"),
  t("accName", "Party", true, 240),
  t("invoiceNo", "Invoice", false, 150),
  t("contractNo", "Contract", false, 150),
  n("stage", "Stage", true, 80),
  n("amount", "Balance"),
  t("status", "Status", true, 100),
  t("holdReason", "Held because", false, 320),
  t("mode", "Mode", true, 80),
];

export const LOG_COLUMNS: ReminderColumn[] = [
  d("day", "Date"),
  t("accName", "Party", true, 240),
  t("invoiceNo", "Invoice", false, 150),
  n("stage", "Stage", true, 80),
  t("channel", "Channel", true, 100),
  t("status", "Status", true, 100),
  t("mode", "Mode", true, 80),
  t("mailbox", "Sent from", true, 200),
  t("threadId", "Mail thread", false, 180),
  t("textSent", "Text", false, 360),
  t("replyNote", "Reply note", false, 240),
];

export const COLUMNS: Record<TabKey, ReminderColumn[]> = { held: HELD_COLUMNS, log: LOG_COLUMNS };
