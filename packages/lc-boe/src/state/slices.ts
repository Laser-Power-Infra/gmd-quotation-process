import { combineReducers, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { DateRange, TableQuery, TableSort } from "@gmd/ui/components/data-table/types";
import type { TabKey } from "../columns";

// Query state of the four LC / BOE tables (clients, LC register, BOE register, interest report).
// The host adds the combined reducer under `lcBoe`; each tab keeps its own filters, sort and page.

export const TABS: { key: TabKey; label: string }[] = [
  { key: "clients", label: "LC clients" },
  { key: "lc", label: "LC register" },
  { key: "boe", label: "BOE register" },
  { key: "interest", label: "Interest deducted" },
];

/** Views (server predicates) per tab; the first one is the default. */
export const VIEWS: Partial<Record<TabKey, [string, string][]>> = {
  clients: [["lc", "LC clients and suggestions"], ["all", "All ledger accounts"]],
  boe: [["all", "All BOEs"], ["notAccepted", "Lodged, not accepted"], ["notRealised", "Accepted, not realised"]],
};

export interface LcTableState {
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

const initial = (view: string): LcTableState => ({ page: 1, pageSize: 50, sort: null, search: "", filters: {}, dateRanges: {}, columnSearch: {}, view, selectedId: null });

const make = (name: TabKey) =>
  createSlice({
    name: `lcBoe/${name}`,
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

const slices = { clients: make("clients"), lc: make("lc"), boe: make("boe"), interest: make("interest") };
export const lcBoeActions = (tab: TabKey) => slices[tab].actions;

export default combineReducers({ clients: slices.clients.reducer, lc: slices.lc.reducer, boe: slices.boe.reducer, interest: slices.interest.reducer });

export const selectLcTable = (tab: TabKey) => (s: { lcBoe: Record<TabKey, LcTableState> }) => s.lcBoe[tab];

export const queryOf = (s: LcTableState): TableQuery => ({
  page: s.page,
  pageSize: s.pageSize,
  sort: s.sort,
  search: s.search,
  filters: s.filters,
  dateRanges: s.dateRanges,
  columnSearch: s.columnSearch,
  extra: { view: s.view },
});
