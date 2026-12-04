import type { TablePage, TableQuery } from "@gmd/ui/components/data-table/types";

export type ActionResult<T> = { success: true; data: T } | { success: false; error: string };

/** A party row: amounts numbers, `id` = account code. */
export type PartyRow = { id: string } & Record<string, string | number | null>;
export type PartyPageData = TablePage<PartyRow>;

/** The debtor / creditor half of the Daily Accounts Summary, all aggregated in SQL. Bank balance and available funds are not here yet. */
export interface SummaryTiles {
  date: string; // yyyy-mm-dd
  debtors: { totalDues: number; overdue: number; over90: number; credits: number; net: number };
  creditors: { totalDues: number; advances: number; net: number; overdue: number; dueToday: number; dueNext7: number };
}

export interface AccountsSummaryActions {
  loadTiles: () => Promise<ActionResult<SummaryTiles>>;
  loadPage: (query: TableQuery) => Promise<ActionResult<PartyPageData>>;
}
