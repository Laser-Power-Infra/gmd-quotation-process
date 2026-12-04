"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useDispatch, useSelector } from "react-redux";
import { toast } from "sonner";
import { DataTable } from "@gmd/ui/components/data-table/DataTable";
import { FilterChips, type FilterChip } from "@gmd/ui/components/data-table/FilterChips";
import { Pagination } from "@gmd/ui/components/data-table/Pagination";
import { SearchField } from "@gmd/ui/components/data-table/SearchField";
import { useServerTable } from "@gmd/ui/components/data-table/useServerTable";
import { formatCell } from "@gmd/ui/components/data-table/format";
import type { DataColumn } from "@gmd/ui/components/data-table/types";
import { Segmented } from "@gmd/ui/components/segmented";
import { COLUMNS, type TabKey } from "../columns";
import { reminderActions, queryOf, selectReminderTable, TABS, VIEWS } from "../state/slices";
import { HOLD_REASONS, STOP_REASONS, type DebtorRemindersActions, type ReminderPageData, type ReminderRow } from "../types";

export interface DebtorRemindersPageProps {
  actions: DebtorRemindersActions;
  /** Host header (title); rendered above the tabs. */
  header?: ReactNode;
}

const money = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const REASONS: Record<string, string> = { ...HOLD_REASONS, ...STOP_REASONS };
const reasonText = (v: unknown) => String(v ?? "").split(",").filter(Boolean).map((k) => REASONS[k.trim()] ?? k).join("; ");

export function DebtorRemindersPage({ actions, header }: DebtorRemindersPageProps) {
  const [tab, setTab] = useState<TabKey>("held");
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-6">
      {header}
      <Segmented label="Reminders section" options={TABS.map((t) => ({ value: t.key, label: t.label }))} value={tab} onChange={setTab} className="self-start" />
      <p className="text-sm text-muted-foreground">Dry run: reminders are planned and checked here, nothing is sent from the app yet.</p>
      <TabTable key={tab} tab={tab} actions={actions} />
    </div>
  );
}

function TabTable({ tab, actions }: { tab: TabKey; actions: DebtorRemindersActions }) {
  const dispatch = useDispatch();
  const a = reminderActions(tab);
  const state = useSelector(selectReminderTable(tab));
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

  const table = useServerTable<ReminderPageData>({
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

  const columns = useMemo<DataColumn<ReminderRow>[]>(
    () =>
      COLUMNS[tab].map((c) => {
        const base: DataColumn<ReminderRow> = { key: c.key, label: c.label, kind: c.kind, filter: c.filter, sortable: c.sortable, width: c.width, align: c.kind === "number" ? "right" : undefined };
        if (c.key === "accName") return { ...base, sticky: true };
        if (c.key === "holdReason") return { ...base, render: (r) => reasonText(r.holdReason) || "-" };
        if (c.key === "amount") return { ...base, render: (r) => (r.amount === null || r.amount === undefined ? "-" : money.format(Number(r.amount))) };
        if (c.kind === "date") return { ...base, render: (r) => (r[c.key] ? formatCell(r[c.key], "date") : "-") };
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
  const hasFilters = chips.length > 0 || Boolean(state.search) || state.view !== VIEWS[tab][0][0];
  const total = data?.total ?? 0;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <SearchField value={state.search} onCommit={(v) => dispatch(a.setSearch(v))} busy={table.refreshing} placeholder="Search" />
        <Segmented label="View" options={VIEWS[tab].map(([value, label]) => ({ value, label }))} value={state.view} onChange={(v) => dispatch(a.setView(v))} />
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
