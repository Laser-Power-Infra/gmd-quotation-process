import { combineReducers, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { DateRange, TableQuery, TableSort } from "@gmd/ui/components/data-table/types";
import type { TabKey } from "../columns";

// Query state of the three inspection-call tables (calls, call plans, message log).
// The host adds the combined reducer under `inspectionCalls`; each tab keeps its own filters, sort and page.

export const TABS: { key: TabKey; label: string }[] = [
  { key: "calls", label: "Calls" },
  { key: "plans", label: "Call plans" },
  { key: "log", label: "Message log" },
];

/** Views (server predicates) per tab; the first one is the default. */
export const VIEWS: Partial<Record<TabKey, [string, string][]>> = {
  calls: [["open", "Open calls"], ["closed", "Closed calls"]],
};

export interface CallsTableState {
  page: number;
  pageSize: number;
  sort: TableSort | null;
  search: string;
  filters: Record<string, string[]>;
  dateRanges: Record<string, DateRange>;
  columnSearch: Record<string, string>;
  view: string;
  selectedId: string | null;
}

const initial = (view: string): CallsTableState => ({ page: 1, pageSize: 50, sort: null, search: "", filters: {}, dateRanges: {}, columnSearch: {}, view, selectedId: null });

const make = (name: TabKey) =>
  createSlice({
    name: `inspectionCalls/${name}`,
    initialState: initial(VIEWS[name]?.[0][0] ?? ""),
    reducers: {
      setFilter(s, a: PayloadAction<{ key: string; values: string[] }>) {
        if (a.payload.values.length) s.filters[a.payload.key] = a.payload.values;
        else delete s.filters[a.payload.key];
        s.page = 1;
      },
      setDateRange(s, a: PayloadAction<{ key: string; range: DateRange | undefined }>) {
        if (a.payload.range) s.dateRanges[a.payload.key] = a.payload.range;
        else delete s.dateRanges[a.payload.key];
        s.page = 1;
      },
      setColumnSearch(s, a: PayloadAction<{ key: string; value: string }>) {
        if (a.payload.value.trim()) s.columnSearch[a.payload.key] = a.payload.value.trim();
        else delete s.columnSearch[a.payload.key];
        s.page = 1;
      },
      setSearch(s, a: PayloadAction<string>) {
        s.search = a.payload;
        s.page = 1;
      },
      clearFilters(s) {
        s.filters = {};
        s.dateRanges = {};
        s.columnSearch = {};
        s.search = "";
        s.view = VIEWS[name]?.[0][0] ?? "";
        s.page = 1;
      },
      setView(s, a: PayloadAction<string>) {
        s.view = a.payload;
        s.page = 1;
      },
      setSort(s, a: PayloadAction<TableSort | null>) {
        s.sort = a.payload;
        s.page = 1;
      },
      setPage(s, a: PayloadAction<number>) {
        s.page = a.payload;
      },
      setPageSize(s, a: PayloadAction<number>) {
        s.pageSize = a.payload;
        s.page = 1;
      },
      select(s, a: PayloadAction<string | null>) {
        s.selectedId = a.payload;
      },
    },
  });

const slices = { calls: make("calls"), plans: make("plans"), log: make("log") };
export const callsActions = (tab: TabKey) => slices[tab].actions;

export default combineReducers({ calls: slices.calls.reducer, plans: slices.plans.reducer, log: slices.log.reducer });

export const selectCallsTable = (tab: TabKey) => (s: { inspectionCalls: Record<TabKey, CallsTableState> }) => s.inspectionCalls[tab];

export const queryOf = (s: CallsTableState): TableQuery => ({
  page: s.page,
  pageSize: s.pageSize,
  sort: s.sort,
  search: s.search,
  filters: s.filters,
  dateRanges: s.dateRanges,
  columnSearch: s.columnSearch,
  extra: { view: s.view },
});
