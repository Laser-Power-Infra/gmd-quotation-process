"use client";

import { useCallback, useEffect, useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";
import { toast } from "sonner";
import { DataTable } from "@gmd/ui/components/data-table/DataTable";
import { FilterChips, type FilterChip } from "@gmd/ui/components/data-table/FilterChips";
import { Pagination } from "@gmd/ui/components/data-table/Pagination";
import { SearchField } from "@gmd/ui/components/data-table/SearchField";
import { useServerTable } from "@gmd/ui/components/data-table/useServerTable";
import { Segmented } from "@gmd/ui/components/segmented";
import { Tile } from "@gmd/ui/components/plain-table";
import { formatIndianNumber } from "@gmd/ui/lib/format";
import { COLUMNS, TABS, type TabKey } from "../columns";
import { queryOf, selectTab, selectTable, setTab, tableActions } from "../state/slice";
import type { LogisticsActions, LogisticsPageData } from "../types";

export interface LogisticsPageProps {
  actions: LogisticsActions;
}

const TILES: Record<TabKey, { key: string; label: string; hint: string }[]> = {
  toDispatch: [
    { key: "atDispatch", label: "DI received, not yet billed", hint: "Lines with a DI (dispatch instruction) that are not fully billed" },
    { key: "toDispatchQty", label: "DI not yet billed (qty)", hint: "DI qty minus billed qty, over the lines shown by the other filters" },
  ],
  dispatched: [
    { key: "invoices", label: "Invoices", hint: "Sale invoices under the filters" },
    { key: "withTruck", label: "With truck no", hint: "Invoices that have a truck number" },
  ],
};

/** Lines still to dispatch, and the vehicles already sent, one server page at a time. */
export function LogisticsPage({ actions }: LogisticsPageProps) {
  const dispatch = useDispatch();
  const tab = useSelector(selectTab);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-6">
      <h1 className="text-lg font-semibold tracking-tight">Logistics</h1>
      <Segmented label="Logistics section" options={TABS.map((t) => ({ value: t.key, label: t.label }))} value={tab} onChange={(t) => dispatch(setTab(t))} className="self-start" />
      <TabTable key={tab} tab={tab} actions={actions} />
    </div>
  );
}

function TabTable({ tab, actions }: { tab: TabKey; actions: LogisticsActions }) {
  const dispatch = useDispatch();
  const a = tableActions(tab);
  const state = useSelector(selectTable(tab));
  const query = useMemo(() => queryOf(state), [state]);
  const queryKey = JSON.stringify(query);
  const filterKey = JSON.stringify({ ...query, page: 0, pageSize: 0, sort: null });
  // A key's facet ignores that key's own filters (the server skips them too), so picking a value keeps its list.
  const facetKey = useCallback(
    (key: string) => {
      const omit = <T,>(o: Record<string, T> | undefined) => Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => k !== key));
      return JSON.stringify({ filters: omit(query.filters), dateRanges: omit(query.dateRanges), columnSearch: omit(query.columnSearch), search: query.search });
    },
    [query],
  );
  const table = useServerTable<LogisticsPageData>({
    queryKey,
    filterKey,
    facetKey,
    fetchPage: async () => {
      const res = await actions.loadPage(tab, query);
      if (!res.success) throw new Error(res.error || "Failed to load Logistics.");
      return res.data;
    },
    fetchFacet: async (key) => {
      const res = await actions.loadFacet(tab, key, query);
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
  });
  const { data } = table;
  const total = data?.total ?? 0;
  useEffect(() => {
    if (table.error) toast.error(table.error);
  }, [table.error]);

  const columns = COLUMNS[tab];
  const chips = useMemo<FilterChip[]>(() => {
    const label = (key: string) => columns.find((c) => c.key === key)?.label ?? key;
    return [
      ...Object.entries(state.filters).flatMap(([key, values]) => values.map((value) => ({ key, label: label(key), value }))),
      ...Object.entries(state.columnSearch).map(([key, value]) => ({ key, label: label(key), value: `contains “${value}”`, search: true })),
      ...Object.entries(state.dateRanges).map(([key, r]) => ({ key, label: label(key), value: `${r.from || "start"} to ${r.to || "today"}`, date: true })),
    ];
  }, [state.filters, state.columnSearch, state.dateRanges, columns]);
  const hasFilters = chips.length > 0 || Boolean(state.search);

  return (
    <>
      <div className="flex shrink-0 flex-wrap gap-3">
        {TILES[tab].map((t) => (
          <Tile key={t.key} label={t.label} hint={t.hint} value={data?.meta ? formatIndianNumber(data.meta[t.key]) : "–"} />
        ))}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <SearchField
          value={state.search}
          onCommit={(v) => dispatch(a.setSearch(v))}
          busy={table.refreshing}
          placeholder={tab === "toDispatch" ? "Search contract, customer or item" : "Search invoice, customer, truck, LR or contract"}
        />
        <FilterChips
          chips={chips}
          onRemove={(chip) =>
            chip.date
              ? dispatch(a.setDateRange({ key: chip.key, range: undefined }))
              : chip.search
                ? dispatch(a.setColumnSearch({ key: chip.key, value: "" }))
                : dispatch(a.setFilter({ key: chip.key, values: (state.filters[chip.key] ?? []).filter((v) => !(chip.values ?? [chip.value]).includes(v)) }))
          }
          onClear={() => dispatch(a.clearFilters())}
        />
      </div>
      <DataTable
        columns={columns}
        rows={data?.rows ?? []}
        rowId={(r) => r.id}
        selectedId={null}
        onSelect={() => {}}
        sort={state.sort}
        onSortChange={(s) => dispatch(a.setSort(s))}
        filters={state.filters}
        onFilterChange={(key, values) => dispatch(a.setFilter({ key, values }))}
        dateRanges={state.dateRanges}
        onDateRangeChange={(key, range) => dispatch(a.setDateRange({ key, range }))}
        columnSearch={state.columnSearch}
        onColumnSearchChange={(key, value) => dispatch(a.setColumnSearch({ key, value }))}
        facetOptions={table.getFacetOptions}
        onFacetOpen={(key) => void table.requestFacet(key)}
        loading={table.loading}
        refreshing={table.refreshing}
        error={table.error}
        onRetry={() => void table.refresh()}
        hasFilters={hasFilters}
        onClearFilters={() => dispatch(a.clearFilters())}
        onPageStep={(d) => {
          const next = state.page + d;
          if (next >= 1 && next <= Math.ceil(total / state.pageSize)) dispatch(a.setPage(next));
        }}
      />
      <Pagination page={state.page} pageSize={state.pageSize} total={total} onPageChange={(p) => dispatch(a.setPage(p))} onPageSizeChange={(sz) => dispatch(a.setPageSize(sz))} />
    </>
  );
}
