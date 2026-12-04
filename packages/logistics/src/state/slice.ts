import { combineReducers, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { DateRange, TableQuery, TableSort } from "@gmd/ui/components/data-table/types";
import { STAGE_FILTER_DEFAULT, type TabKey } from "../columns";

// Query state of the two Logistics tables plus the open tab. The host adds the combined reducer under `logistics`.

export interface TableState {
  page: number;
  pageSize: number;
  sort: TableSort | null;
  search: string;
  filters: Record<string, string[]>;
  dateRanges: Record<string, DateRange>;
  columnSearch: Record<string, string>;
}

const initial = (filters: Record<string, string[]>): TableState => ({ page: 1, pageSize: 50, sort: null, search: "", filters, dateRanges: {}, columnSearch: {} });

const make = (name: TabKey, filters: Record<string, string[]>) =>
  createSlice({
    name: `logistics/${name}`,
    initialState: initial(filters),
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
        Object.assign(s, { filters: {}, dateRanges: {}, columnSearch: {}, search: "", page: 1 });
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
    },
  });

const tab = createSlice({ name: "logistics/tab", initialState: "toDispatch" as TabKey, reducers: { setTab: (_s, a: PayloadAction<TabKey>) => a.payload } });
export const { setTab } = tab.actions;

// The To dispatch tab opens on the Dispatch stage; the user can clear it.
const slices = { toDispatch: make("toDispatch", { stage: STAGE_FILTER_DEFAULT }), dispatched: make("dispatched", {}) };
export const tableActions = (t: TabKey) => slices[t].actions;

export default combineReducers({ tab: tab.reducer, toDispatch: slices.toDispatch.reducer, dispatched: slices.dispatched.reducer });

type Root = { logistics: { tab: TabKey } & Record<TabKey, TableState> };
export const selectTab = (s: Root) => s.logistics.tab;
export const selectTable = (t: TabKey) => (s: Root) => s.logistics[t];

export const queryOf = (s: TableState): TableQuery => ({
  page: s.page,
  pageSize: s.pageSize,
  sort: s.sort,
  search: s.search,
  filters: s.filters,
  dateRanges: s.dateRanges,
  columnSearch: s.columnSearch,
});
