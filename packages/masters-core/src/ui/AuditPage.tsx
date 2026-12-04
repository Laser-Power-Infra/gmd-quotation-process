"use client";

import { useCallback, useEffect, useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";
import { toast } from "sonner";
import { DataTable } from "@gmd/ui/components/data-table/DataTable";
import { FilterChips, type FilterChip } from "@gmd/ui/components/data-table/FilterChips";
import { Pagination } from "@gmd/ui/components/data-table/Pagination";
import { SearchField } from "@gmd/ui/components/data-table/SearchField";
import type { DataColumn, TablePage, TableQuery } from "@gmd/ui/components/data-table/types";
import { useServerTable } from "@gmd/ui/components/data-table/useServerTable";
import { clearFilters, queryOf, select, selectAuditTable, setDateRange, setFilter, setPage, setPageSize, setSearch, setSort } from "../state/auditSlice";
import type { ActionResult, AuditRow } from "../types";

export interface AuditActions {
  loadPage(query: TableQuery): Promise<ActionResult<TablePage<AuditRow>>>;
  loadFacet(field: string, query: TableQuery): Promise<ActionResult<string[]>>;
}

const count = new Intl.NumberFormat("en-IN");
const stamp = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

const COLUMNS: DataColumn<AuditRow>[] = [
  { key: "at", label: "When", kind: "date", sortable: true, width: 160, render: (r) => stamp(r.at) },
  { key: "master", label: "Master", kind: "text", filter: true, sortable: true, width: 130 },
  { key: "recordKey", label: "Record", kind: "text", sortable: true, width: 200 },
  { key: "action", label: "Action", kind: "text", filter: true, sortable: true, width: 110 },
  { key: "field", label: "Field", kind: "text", sortable: true, width: 150 },
  { key: "oldValue", label: "Old value", kind: "text", width: 240 },
  { key: "newValue", label: "New value", kind: "text", width: 240 },
  { key: "by", label: "By", kind: "text", filter: true, sortable: true, width: 200 },
];

/** Every master change in one list: who, when, which master and record, old and new value. */
export function AuditPage({ actions }: { actions: AuditActions }) {
  const dispatch = useDispatch();
  const state = useSelector(selectAuditTable);
  const query = useMemo(() => queryOf(state), [state]);
  const queryKey = JSON.stringify(query);
  const filterKey = JSON.stringify({ filters: query.filters, dateRanges: query.dateRanges, search: query.search });
  // A facet ignores its own column's filter (the server skips it too), so picking a value keeps its list.
  const facetKey = useCallback(
    (key: string) => JSON.stringify({ filters: Object.fromEntries(Object.entries(query.filters).filter(([k]) => k !== key)), dateRanges: query.dateRanges, search: query.search }),
    [query],
  );

  const table = useServerTable<TablePage<AuditRow>>({
    queryKey,
    filterKey,
    facetKey,
    fetchPage: async () => {
      const res = await actions.loadPage(query);
      if (!res.success) throw new Error(res.error || "Failed to load the audit log.");
      return res.data;
    },
    fetchFacet: async (key) => {
      const res = await actions.loadFacet(key, query);
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
  });
  useEffect(() => {
    if (table.error) toast.error(table.error);
  }, [table.error]);

  const label = (key: string) => COLUMNS.find((c) => c.key === key)?.label ?? key;
  const chips = useMemo<FilterChip[]>(
    () => [
      ...Object.entries(state.filters).flatMap(([key, values]) => values.map((value) => ({ key, label: label(key), value }))),
      ...Object.entries(state.dateRanges).map(([key, r]) => ({ key, label: label(key), value: `${r.from || "start"} to ${r.to || "today"}`, date: true })),
    ],
    [state.filters, state.dateRanges],
  );
  const hasFilters = chips.length > 0 || Boolean(state.search);
  const total = table.data?.total ?? 0;

  return (
    <main className="flex h-[calc(100vh-64px)] flex-col overflow-hidden bg-background">
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-6">
        <header className="flex items-baseline gap-3">
          <h1 className="text-lg font-semibold tracking-tight">Master audit log</h1>
          <span className="text-sm tabular-nums text-muted-foreground">{table.data ? `${count.format(total)} changes` : ""}</span>
        </header>
        <div className="flex flex-wrap items-center gap-2">
          <SearchField value={state.search} onCommit={(v) => dispatch(setSearch(v))} busy={table.refreshing} placeholder="Search record, field or value" />
          <FilterChips
            chips={chips}
            onRemove={(chip) =>
              chip.date
                ? dispatch(setDateRange({ key: chip.key, range: undefined }))
                : dispatch(setFilter({ key: chip.key, values: (state.filters[chip.key] ?? []).filter((v) => v !== chip.value) }))
            }
            onClear={() => dispatch(clearFilters())}
          />
        </div>
        <DataTable
          columns={COLUMNS}
          rows={table.data?.rows ?? []}
          rowId={(r) => r.id}
          sort={state.sort}
          onSortChange={(s) => dispatch(setSort(s))}
          filters={state.filters}
          onFilterChange={(key, values) => dispatch(setFilter({ key, values }))}
          dateRanges={state.dateRanges}
          onDateRangeChange={(key, range) => dispatch(setDateRange({ key, range }))}
          facetOptions={table.getFacetOptions}
          onFacetOpen={(key) => void table.requestFacet(key)}
          selectedId={state.selectedId}
          onSelect={(id) => dispatch(select(id))}
          loading={table.loading}
          refreshing={table.refreshing}
          error={table.error}
          onRetry={() => void table.refresh()}
          hasFilters={hasFilters}
          onClearFilters={() => dispatch(clearFilters())}
          onPageStep={(d) => {
            const next = state.page + d;
            if (next >= 1 && next <= Math.ceil(total / state.pageSize)) dispatch(setPage(next));
          }}
        />
        <Pagination page={state.page} pageSize={state.pageSize} total={total} onPageChange={(p) => dispatch(setPage(p))} onPageSizeChange={(s) => dispatch(setPageSize(s))} />
      </div>
    </main>
  );
}
