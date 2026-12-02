import type { ColumnKind } from "@gmd/ui/components/data-table/types";

// Per-column rules of the "Top parties" table (debtors or creditors, one row per party). Values are computed in SQL.

export interface PartyColumn {
  key: string;
  label: string;
  kind: ColumnKind;
  sortable: boolean;
  width?: number;
}

const n = (key: string, label: string): PartyColumn => ({ key, label, kind: "number", sortable: true, width: 130 });

export const PARTY_COLUMNS: PartyColumn[] = [
  { key: "accName", label: "Party", kind: "text", sortable: true, width: 260 },
  n("totalDues", "Total dues"),
  n("overdue", "Overdue"),
  n("b0_30", "0-30 days"),
  n("b31_60", "31-60 days"),
  n("b61_90", "61-90 days"),
  n("over90", "Over 90 days"),
  n("credits", "Credits / advances"),
  n("net", "Net"),
];

export const VIEWS: [string, string][] = [["creditor", "Creditors (to pay)"], ["debtor", "Debtors (to collect)"]];
