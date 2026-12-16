import { combineReducers, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { DateRange, TableQuery, TableSort } from "@gmd/ui/components/data-table/types";
import type { TabKey } from "../columns";

// Query state of the Drawing Follow-ups tables. The host adds the combined reducer under `drawingFollowups`.

export const TABS: { key: TabKey; label: string }[] = [
  { key: "contracts", label: "Pending approvals" },
  { key: "log", label: "Mail log" },
];

export interface DfTableState {
  page: number;
  pageSize: number;
  sort: TableSort | null;
  search: string;
  filters: Record<string, string[]>;
  dateRanges: Record<string, DateRange>;
  columnSearch: Record<string, string>;
  selectedId: string | null;
}

const initial = (): DfTableState => ({ page: 1, pageSize: 50, sort: null, search: "", filters: {}, dateRanges: {}, columnSearch: {}, selectedId: null });

const make = (name: TabKey) =>
  createSlice({
    name: `drawingFollowups/${name}`,
    initialState: initial(),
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

const slices = { contracts: make("contracts"), log: make("log") };
export const dfActions = (tab: TabKey) => slices[tab].actions;

export default combineReducers({ contracts: slices.contracts.reducer, log: slices.log.reducer });

export const selectDfTable = (tab: TabKey) => (s: { drawingFollowups: Record<TabKey, DfTableState> }) => s.drawingFollowups[tab];

export const queryOf = (s: DfTableState): TableQuery => ({
  page: s.page,
  pageSize: s.pageSize,
  sort: s.sort,
  search: s.search,
  filters: s.filters,
  dateRanges: s.dateRanges,
  columnSearch: s.columnSearch,
});
