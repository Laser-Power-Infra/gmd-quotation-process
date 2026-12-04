import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { TableQuery, TableSort } from "@gmd/ui/components/data-table/types";
import { VIEWS } from "../columns";

// Query state of the Top parties table. The host adds the reducer under `accountsSummary`.

export interface SummaryTableState {
  page: number;
  pageSize: number;
  sort: TableSort | null;
  search: string;
  view: string;
  selectedId: string | null;
}

const initial: SummaryTableState = { page: 1, pageSize: 25, sort: null, search: "", view: VIEWS[0][0], selectedId: null };

const slice = createSlice({
  name: "accountsSummary",
  initialState: initial,
  reducers: {
    setSearch(s, a: PayloadAction<string>) {
      s.search = a.payload;
      s.page = 1;
    },
    setView(s, a: PayloadAction<string>) {
      s.view = a.payload;
      s.page = 1;
      s.selectedId = null;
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

export const summaryActions = slice.actions;
export default slice.reducer;

export const selectSummaryTable = (s: { accountsSummary: SummaryTableState }) => s.accountsSummary;

export const queryOf = (s: SummaryTableState): TableQuery => ({ page: s.page, pageSize: s.pageSize, sort: s.sort, search: s.search, filters: {}, extra: { view: s.view } });
