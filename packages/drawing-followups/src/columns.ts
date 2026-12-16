import type { ColumnKind } from "@gmd/ui/components/data-table/types";

// Per-column rules of the two tables. The server reads key/kind/filter/sortable and the page builds its form from `field`.

export type TabKey = "contracts" | "log";
export type FieldKind = "text" | "long" | "date" | "number" | "yesno";

export interface DfColumn {
  key: string;
  label: string;
  kind: ColumnKind;
  filter?: boolean;
  sortable: boolean;
  width: number;
  /** Input in the edit form; absent = read-only. */
  field?: FieldKind;
  hint?: string;
}

export const CONTRACT_COLUMNS: DfColumn[] = [
  { key: "contractNo", label: "Contract no", kind: "text", sortable: true, width: 130 },
  { key: "state", label: "Status", kind: "text", filter: true, sortable: true, width: 230 },
  { key: "party", label: "Party", kind: "text", filter: true, sortable: true, width: 230 },
  { key: "poNo", label: "PO no", kind: "text", sortable: true, width: 190 },
  { key: "project", label: "Project", kind: "text", filter: true, sortable: true, width: 190 },
  { key: "lines", label: "Lines without drawing", kind: "number", sortable: true, width: 190 },
  { key: "balance", label: "Balance qty", kind: "number", sortable: true, width: 130 },
  { key: "approvalNeeded", label: "Drawing approval needed?", kind: "text", filter: true, sortable: true, width: 230, field: "yesno", hint: "No = supplied straight to the standard; the client is never reminded." },
  { key: "hold", label: "On hold?", kind: "text", filter: true, sortable: true, width: 130, field: "yesno", hint: "Yes = no mail until this is set back to No." },
  { key: "drawingNo", label: "Drawing no", kind: "text", sortable: true, width: 170, field: "text" },
  { key: "submittedOn", label: "Submitted to client on", kind: "date", sortable: true, width: 200, field: "date", hint: "No reminder goes out while this is blank. After a revised drawing, also set Reminders sent back to 0." },
  { key: "contactName", label: "Contact person", kind: "text", sortable: true, width: 160, field: "text" },
  { key: "toEmail", label: "Client email", kind: "text", sortable: true, width: 240, field: "text", hint: "More than one: separate with a comma." },
  { key: "ccEmail", label: "Copy to", kind: "text", sortable: false, width: 220, field: "text" },
  { key: "remindersSent", label: "Reminders sent", kind: "number", sortable: true, width: 150, field: "number" },
  { key: "lastReminderOn", label: "Last reminder on", kind: "date", sortable: true, width: 160, field: "date" },
  { key: "remarks", label: "Remarks", kind: "text", sortable: false, width: 300, field: "long" },
];

export const LOG_COLUMNS: DfColumn[] = [
  { key: "day", label: "Date", kind: "date", sortable: true, width: 120 },
  { key: "status", label: "Status", kind: "text", filter: true, sortable: true, width: 110 },
  { key: "toEmail", label: "To", kind: "text", sortable: true, width: 260 },
  { key: "contracts", label: "Contracts", kind: "text", sortable: false, width: 200 },
  { key: "subject", label: "Subject", kind: "text", sortable: false, width: 300 },
  { key: "error", label: "Error", kind: "text", sortable: false, width: 260 },
  { key: "body", label: "Mail", kind: "text", sortable: false, width: 460 },
];

export const COLUMNS: Record<TabKey, DfColumn[]> = { contracts: CONTRACT_COLUMNS, log: LOG_COLUMNS };
