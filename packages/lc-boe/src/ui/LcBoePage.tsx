"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@gmd/ui/components/button";
import { DataTable } from "@gmd/ui/components/data-table/DataTable";
import { FilterChips, type FilterChip } from "@gmd/ui/components/data-table/FilterChips";
import { Pagination } from "@gmd/ui/components/data-table/Pagination";
import { SearchField } from "@gmd/ui/components/data-table/SearchField";
import { useServerTable } from "@gmd/ui/components/data-table/useServerTable";
import { formatCell } from "@gmd/ui/components/data-table/format";
import type { DataColumn } from "@gmd/ui/components/data-table/types";
import { Segmented } from "@gmd/ui/components/segmented";
import { cn } from "@gmd/ui/lib/utils";
import { COLUMNS, type TabKey } from "../columns";
import { lcBoeActions, queryOf, selectLcTable, TABS, VIEWS } from "../state/slices";
import type { LcBoeActions, LcBoePageData, LcBoeRow } from "../types";
import { BoeForm, LcForm } from "./forms";

export interface LcBoePageProps {
  actions: LcBoeActions;
  /** Host header (title); rendered above the tabs. */
  header?: ReactNode;
}

const money = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const COUNTS = new Set(["lcCount", "boeCount", "pendingDays", "boes"]);
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export function LcBoePage({ actions, header }: LcBoePageProps) {
  const [tab, setTab] = useState<TabKey>("boe");
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-6">
      {header}
      <Segmented label="LC and BOE section" options={TABS.map((t) => ({ value: t.key, label: t.label }))} value={tab} onChange={setTab} className="self-start" />
      <TabTable key={tab} tab={tab} actions={actions} />
    </div>
  );
}

function TabTable({ tab, actions }: { tab: TabKey; actions: LcBoeActions }) {
  const dispatch = useDispatch();
  const a = lcBoeActions(tab);
  const state = useSelector(selectLcTable(tab));
  const query = useMemo(() => queryOf(state), [state]);
  const queryKey = JSON.stringify(query);
  const filterKey = JSON.stringify({ ...query, page: 0, pageSize: 0, sort: null });
  const facetKey = useCallback(
    (key: string) => {
      const omit = <T,>(o: Record<string, T> | undefined) => Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => k !== key));
      return JSON.stringify({ filters: omit(query.filters), dateRanges: omit(query.dateRanges), columnSearch: omit(query.columnSearch), search: query.search, extra: query.extra });
    },
    [query],
  );

  const table = useServerTable<LcBoePageData>({
    queryKey,
    filterKey,
    facetKey,
    fetchPage: async () => {
      const res = await actions.loadPage(tab, query);
      if (!res.success) throw new Error(res.error || "Failed to load.");
      return res.data;
    },
    fetchFacet: async (key) => {
      const res = await actions.loadFacet(tab, key, query);
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
  });
  const { data, refresh } = table;
  useEffect(() => {
    if (table.error) toast.error(table.error);
  }, [table.error]);

  const columns = useMemo<DataColumn<LcBoeRow>[]>(
    () =>
      COLUMNS[tab].map((c) => {
        const base: DataColumn<LcBoeRow> = { key: c.key, label: c.label, kind: c.kind, filter: c.filter, sortable: c.sortable, width: c.width, align: c.kind === "number" ? "right" : undefined };
        if (c.key === (tab === "boe" ? "boeNo" : "accName")) return { ...base, sticky: true };
        if (c.kind === "number") {
          return {
            ...base,
            render: (r) => {
              const v = num(r[c.key]);
              if (v === null) return "-";
              if (COUNTS.has(c.key)) return String(v);
              // Variance and a negative present value are information, never blocked: flagged, not hidden.
              const warn = (c.key.toLowerCase().includes("variance") && v !== 0) || (c.key === "presentValue" && v < 0);
              return <span className={cn(warn && "font-semibold text-amber-700 dark:text-amber-400")}>{money.format(v)}</span>;
            },
          };
        }
        if (c.kind === "date") return { ...base, render: (r) => (r[c.key] ? formatCell(r[c.key], "date") : "-") };
        if (c.key === "status") return { ...base, render: (r) => <span className={cn(r.status === "Realised" ? "text-green-700 dark:text-green-400" : r.status === "Lodged" ? "text-amber-700 dark:text-amber-400" : "")}>{String(r.status)}</span> };
        if (c.key === "lcApplicable") return { ...base, render: (r) => <span className={cn(r.lcApplicable === "Yes" && "font-semibold text-green-700 dark:text-green-400")}>{String(r.lcApplicable)}</span> };
        return base;
      }),
    [tab],
  );

  const chips = useMemo<FilterChip[]>(() => {
    const label = (key: string) => columns.find((c) => c.key === key)?.label ?? key;
    return [
      ...Object.entries(state.filters).flatMap(([key, values]) => values.map((value) => ({ key, label: label(key), value }))),
      ...Object.entries(state.columnSearch).map(([key, value]) => ({ key, label: label(key), value: `contains “${value}”`, search: true })),
      ...Object.entries(state.dateRanges).map(([key, r]) => ({ key, label: label(key), value: `${r.from || "start"} to ${r.to || "today"}`, date: true })),
    ];
  }, [state.filters, state.columnSearch, state.dateRanges, columns]);
  const defaultView = VIEWS[tab]?.[0][0] ?? "";
  const hasFilters = chips.length > 0 || Boolean(state.search) || state.view !== defaultView;

  const total = data?.total ?? 0;
  const selected = data?.rows.find((r) => r.id === state.selectedId) ?? null;
  const [form, setForm] = useState<"new" | "edit" | null>(null);
  const saved = () => {
    setForm(null);
    void refresh();
  };

  const flag = async (value: boolean) => {
    if (!selected) return;
    const res = await actions.setClientFlag(String(selected.accCode), String(selected.accName), value);
    if (!res.success) return void toast.error(res.error);
    toast.success(value ? "Marked as LC client" : "Marked as not an LC client");
    void refresh();
  };

  const views = VIEWS[tab];
  return (
    <>
      {form && tab === "lc" && <LcForm actions={actions} row={form === "edit" ? selected : null} onClose={() => setForm(null)} onSaved={saved} />}
      {form && tab === "boe" && <BoeForm actions={actions} row={form === "edit" ? selected : null} onClose={() => setForm(null)} onSaved={saved} />}
      <div className="flex flex-wrap items-center gap-2">
        <SearchField value={state.search} onCommit={(v) => dispatch(a.setSearch(v))} busy={table.refreshing} placeholder="Search" />
        {views && <Segmented label="View" options={views.map(([value, label]) => ({ value, label }))} value={state.view} onChange={(v) => dispatch(a.setView(v))} />}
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
        <div className="ml-auto flex items-center gap-2">
          {tab === "clients" && (
            <>
              <Button size="sm" disabled={!selected} onClick={() => void flag(true)}>Confirm LC applicable</Button>
              <Button variant="outline" size="sm" disabled={!selected} onClick={() => void flag(false)}>Not an LC client</Button>
            </>
          )}
          {(tab === "lc" || tab === "boe") && (
            <>
              <Button variant="outline" size="sm" disabled={!selected} onClick={() => setForm("edit")}>Edit selected</Button>
              <Button size="sm" onClick={() => setForm("new")}><Plus />{tab === "lc" ? "New LC" : "New BOE"}</Button>
            </>
          )}
        </div>
      </div>
      <DataTable
        columns={columns}
        rows={data?.rows ?? []}
        rowId={(r) => r.id}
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
        selectedId={state.selectedId}
        onSelect={(id) => dispatch(a.select(id))}
        loading={table.loading}
        refreshing={table.refreshing}
        error={table.error}
        onRetry={() => void refresh()}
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
