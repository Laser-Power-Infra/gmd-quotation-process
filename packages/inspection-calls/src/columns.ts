import type { ColumnKind } from "@gmd/ui/components/data-table/types";

// Per-column rules of the three inspection-call tables. The server reads key/kind/filter/sortable
// (sortable keys are real DB columns); the page adds renderers.

export type TabKey = "calls" | "plans" | "log";

export interface CallColumn {
  key: string;
  label: string;
  kind: ColumnKind;
  filter?: boolean;
  sortable: boolean;
  width?: number;
}

const t = (key: string, label: string, filter = false, width = 140, sortable = true): CallColumn => ({ key, label, kind: "text", filter, sortable, width });
const d = (key: string, label: string): CallColumn => ({ key, label, kind: "date", sortable: true, width: 120 });
const n = (key: string, label: string, width = 100): CallColumn => ({ key, label, kind: "number", sortable: true, width });

/** Dashboard buckets of an open trigger, in the order the tile shows them. */
export const BUCKETS = ["Due today", "Overdue", "Upcoming", "Not ready"] as const;
export type Bucket = (typeof BUCKETS)[number];

export const CALL_COLUMNS: CallColumn[] = [
  t("person", "Person", true, 110),
  t("bucket", "Status", true, 120, false),
  t("type", "Trigger", true, 110),
  t("contractNo", "Contract", false, 150),
  t("itemCode", "Item code", false, 140),
  n("qty", "Qty"),
  t("basis", "Basis", false, 220),
  d("openedOn", "Due from"),
  d("lastSentOn", "Last message"),
  t("notReadyReason", "Not ready - reason", false, 220),
];

export const PLAN_COLUMNS: CallColumn[] = [
  t("contractNo", "Contract", false, 160),
  t("lotNo", "Lot no.", false, 100),
  n("qty", "Qty"),
  d("windowStart", "Window start"),
  d("windowEnd", "Window end"),
  t("createdBy", "Added by", true, 200),
];

export const LOG_COLUMNS: CallColumn[] = [
  d("day", "Date"),
  t("person", "Person", true, 110),
  t("contractNo", "Contract", false, 150),
  t("itemCode", "Item code", false, 140),
  t("triggerType", "Trigger", true, 110),
  t("status", "Status", true, 120),
  t("error", "Error", false, 240),
];

export const COLUMNS: Record<TabKey, CallColumn[]> = { calls: CALL_COLUMNS, plans: PLAN_COLUMNS, log: LOG_COLUMNS };
