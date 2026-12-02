import { combineReducers, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { DateRange, TableQuery, TableSort } from "@gmd/ui/components/data-table/types";
import type { TabKey } from "../columns";

// Query state of the two reminder tables. The host adds the combined reducer under `debtorReminders`.

export const TABS: { key: TabKey; label: string }[] = [
  { key: "held", label: "Held reminders" },
  { key: "log", label: "Send log" },
];

/** Views (server predicates) per tab; the first one is the default. */
export const VIEWS: Record<TabKey, [string, string][]> = {
  held: [["held", "Held"], ["planned", "Planned (dry run)"], ["all", "Both"]],
  log: [["all", "All"], ["sent", "Sent"], ["failed", "Failed"], ["stopped", "Stopped"]],
};

export interface ReminderTableState {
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

const initial = (view: string): ReminderTableState => ({ page: 1, pageSize: 50, sort: null, search: "", filters: {}, dateRanges: {}, columnSearch: {}, view, selectedId: null });

const make = (name: TabKey) =>
  createSlice({
    name: `debtorReminders/${name}`,
    initialState: initial(VIEWS[name][0][0]),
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
        s.view = VIEWS[name][0][0];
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

const slices = { held: make("held"), log: make("log") };
export const reminderActions = (tab: TabKey) => slices[tab].actions;

export default combineReducers({ held: slices.held.reducer, log: slices.log.reducer });

export const selectReminderTable = (tab: TabKey) => (s: { debtorReminders: Record<TabKey, ReminderTableState> }) => s.debtorReminders[tab];

export const queryOf = (s: ReminderTableState): TableQuery => ({
  page: s.page,
  pageSize: s.pageSize,
  sort: s.sort,
  search: s.search,
  filters: s.filters,
  dateRanges: s.dateRanges,
  columnSearch: s.columnSearch,
  extra: { view: s.view },
});
