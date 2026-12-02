"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useDispatch, useSelector } from "react-redux";
import { toast } from "sonner";
import { DataTable } from "@gmd/ui/components/data-table/DataTable";
import { Pagination } from "@gmd/ui/components/data-table/Pagination";
import { SearchField } from "@gmd/ui/components/data-table/SearchField";
import { useServerTable } from "@gmd/ui/components/data-table/useServerTable";
import type { DataColumn } from "@gmd/ui/components/data-table/types";
import { Segmented } from "@gmd/ui/components/segmented";
import { formatLakh } from "@gmd/ui/lib/format";
import { PARTY_COLUMNS, VIEWS } from "../columns";
import { queryOf, selectSummaryTable, summaryActions } from "../state/slice";
import type { AccountsSummaryActions, PartyPageData, PartyRow, SummaryTiles } from "../types";

export interface AccountsSummaryPageProps {
  actions: AccountsSummaryActions;
  header?: ReactNode;
}

const money = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-lg border bg-card px-4 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold tabular-nums">{value}</div>
      {note && <div className="text-xs text-muted-foreground">{note}</div>}
    </div>
  );
}

export function AccountsSummaryPage({ actions, header }: AccountsSummaryPageProps) {
  const dispatch = useDispatch();
  const state = useSelector(selectSummaryTable);
  const [tiles, setTiles] = useState<SummaryTiles | null>(null);
  useEffect(() => {
    void actions.loadTiles().then((r) => (r.success ? setTiles(r.data) : toast.error(r.error)));
  }, [actions]);

  const query = useMemo(() => queryOf(state), [state]);
  const key = JSON.stringify(query);
  const table = useServerTable<PartyPageData>({
    queryKey: key,
    filterKey: JSON.stringify({ search: query.search, extra: query.extra }),
    fetchPage: async () => {
      const res = await actions.loadPage(query);
      if (!res.success) throw new Error(res.error || "Failed to load.");
      return res.data;
    },
    fetchFacet: async () => [],
  });
  useEffect(() => {
    if (table.error) toast.error(table.error);
  }, [table.error]);

  const columns = useMemo<DataColumn<PartyRow>[]>(
    () =>
      PARTY_COLUMNS.map((c) => ({
        key: c.key,
        label: c.label,
        kind: c.kind,
        sortable: c.sortable,
        width: c.width,
        align: c.kind === "number" ? "right" : undefined,
        sticky: c.key === "accName",
        render: c.kind === "number" ? (r: PartyRow) => (r[c.key] === null ? "-" : money.format(Number(r[c.key]))) : undefined,
      })),
    [],
  );
  const total = table.data?.total ?? 0;
  const d = tiles?.debtors;
  const c = tiles?.creditors;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-6">
      {header}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">
        <Tile label="Debtors: total dues" value={d ? formatLakh(d.totalDues) : "-"} note={d ? `net of credits ${formatLakh(d.net)}` : undefined} />
        <Tile label="Debtors: overdue" value={d ? formatLakh(d.overdue) : "-"} note={d ? `over 90 days ${formatLakh(d.over90)}` : undefined} />
        <Tile label="Creditors: net payable" value={c ? formatLakh(c.net) : "-"} note={c ? `bills ${formatLakh(c.totalDues)} less advances ${formatLakh(c.advances)}` : undefined} />
        <Tile label="Creditors: overdue" value={c ? formatLakh(c.overdue) : "-"} />
        <Tile label="Creditor bills due today" value={c ? formatLakh(c.dueToday) : "-"} />
        <Tile label="Due in the next 7 days" value={c ? formatLakh(c.dueNext7) : "-"} />
        <Tile label="Bank balance and available funds" value="Waiting" note="needs the ERP bank ledger" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="Side" options={VIEWS.map(([value, label]) => ({ value, label }))} value={state.view} onChange={(v) => dispatch(summaryActions.setView(v))} />
        <SearchField value={state.search} onCommit={(v) => dispatch(summaryActions.setSearch(v))} busy={table.refreshing} placeholder="Search party" />
      </div>
      <DataTable
        columns={columns}
        rows={table.data?.rows ?? []}
        rowId={(r) => r.id}
        sort={state.sort}
        onSortChange={(s) => dispatch(summaryActions.setSort(s))}
        filters={{}}
        onFilterChange={() => {}}
        facetOptions={() => null}
        onFacetOpen={() => {}}
        selectedId={state.selectedId}
        onSelect={(id) => dispatch(summaryActions.select(id))}
        loading={table.loading}
        refreshing={table.refreshing}
        error={table.error}
        onRetry={() => void table.refresh()}
        hasFilters={Boolean(state.search)}
        onClearFilters={() => dispatch(summaryActions.setSearch(""))}
        onPageStep={(step) => {
          const next = state.page + step;
          if (next >= 1 && next <= Math.ceil(total / state.pageSize)) dispatch(summaryActions.setPage(next));
        }}
      />
      <Pagination page={state.page} pageSize={state.pageSize} total={total} onPageChange={(p) => dispatch(summaryActions.setPage(p))} onPageSizeChange={(sz) => dispatch(summaryActions.setPageSize(sz))} />
    </div>
  );
}
