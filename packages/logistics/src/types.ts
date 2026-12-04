import type { TablePage, TableQuery } from "@gmd/ui/components/data-table/types";
import type { Row, TabKey } from "./columns";

export type Result<T> = { success: true; data: T } | { success: false; error: string };

/** Tile figures of the tab, aggregated in SQL over the filtered set. */
export type LogisticsPageData = TablePage<Row, Record<string, number>>;

/** Server actions the host passes in; the host owns auth. */
export interface LogisticsActions {
  loadPage: (tab: TabKey, query: TableQuery) => Promise<Result<LogisticsPageData>>;
  loadFacet: (tab: TabKey, field: string, query: TableQuery) => Promise<Result<string[]>>;
}
