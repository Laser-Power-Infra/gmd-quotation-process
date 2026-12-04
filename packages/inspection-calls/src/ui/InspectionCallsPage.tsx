"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useDispatch, useSelector } from "react-redux";
import { toast } from "sonner";
import { Button } from "@gmd/ui/components/button";
import { DataTable } from "@gmd/ui/components/data-table/DataTable";
import { FilterChips, type FilterChip } from "@gmd/ui/components/data-table/FilterChips";
import { Pagination } from "@gmd/ui/components/data-table/Pagination";
import { SearchField } from "@gmd/ui/components/data-table/SearchField";
import { useServerTable } from "@gmd/ui/components/data-table/useServerTable";
import { formatCell } from "@gmd/ui/components/data-table/format";
import type { DataColumn } from "@gmd/ui/components/data-table/types";
import { Input } from "@gmd/ui/components/input";
import { Label } from "@gmd/ui/components/label";
import { Segmented } from "@gmd/ui/components/segmented";
import { cn } from "@gmd/ui/lib/utils";
import { COLUMNS, type TabKey } from "../columns";
import { callsActions, queryOf, selectCallsTable, TABS, VIEWS } from "../state/slices";
import { PEOPLE, SETTING_DEFAULTS, SETTING_LABELS, type CallRow, type CallsActions, type CallsPageData, type SettingKey, type SettingsView, type TileRow } from "../types";

export interface InspectionCallsPageProps {
  actions: CallsActions;
  /** Host header (title); rendered above the tile. */
  header?: ReactNode;
}

type Tab = TabKey | "settings";

export function InspectionCallsPage({ actions, header }: InspectionCallsPageProps) {
  const [tab, setTab] = useState<Tab>("calls");
  const [tick, setTick] = useState(0); // bumps the tile after a change in a table
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-6">
      {header}
      <CallsDueTile actions={actions} tick={tick} />
      <Segmented label="Inspection calls section" options={[...TABS.map((t) => ({ value: t.key as Tab, label: t.label })), { value: "settings" as Tab, label: "Settings" }]} value={tab} onChange={setTab} className="self-start" />
      {tab === "settings" ? <SettingsPanel actions={actions} /> : <TabTable key={tab} tab={tab} actions={actions} onChanged={() => setTick((n) => n + 1)} />}
    </div>
  );
}

function CallsDueTile({ actions, tick }: { actions: CallsActions; tick: number }) {
  const [rows, setRows] = useState<TileRow[]>([]);
  useEffect(() => {
    void actions.loadTile().then((r) => (r.success ? setRows(r.data) : toast.error(r.error)));
  }, [actions, tick]);
  const cell = "px-3 py-1 text-right tabular-nums";
  return (
    <div className="rounded-lg border p-3">
      <div className="mb-2 text-sm font-semibold">Calls due</div>
      <table className="text-sm">
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th className="px-3 py-1 text-left font-normal">Person</th>
            {["Due today", "Overdue", "Upcoming / prepared", "Not ready"].map((h) => <th key={h} className={cn(cell, "font-normal")}>{h}</th>)}
            <th className="px-3 py-1 text-left font-normal">Not ready - reasons</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.person}>
              <td className="px-3 py-1">{r.person}</td>
              <td className={cell}>{r.dueToday}</td>
              <td className={cn(cell, r.overdue > 0 && "font-semibold text-red-700 dark:text-red-400")}>{r.overdue}</td>
              <td className={cell}>{r.upcoming}</td>
              <td className={cell}>{r.notReady}</td>
              <td className="px-3 py-1 text-xs text-muted-foreground">{r.notReadyReasons.join("; ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TabTable({ tab, actions, onChanged }: { tab: TabKey; actions: CallsActions; onChanged: () => void }) {
  const dispatch = useDispatch();
  const a = callsActions(tab);
  const state = useSelector(selectCallsTable(tab));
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
  const table = useServerTable<CallsPageData>({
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

  const columns = useMemo<DataColumn<CallRow>[]>(
    () =>
      COLUMNS[tab].map((c) => {
        const base: DataColumn<CallRow> = { key: c.key, label: c.label, kind: c.kind, filter: c.filter, sortable: c.sortable, width: c.width, align: c.kind === "number" ? "right" : undefined };
        if (c.kind === "date") return { ...base, render: (r) => (r[c.key] ? formatCell(r[c.key], "date") : "-") };
        if (c.key === "bucket") return { ...base, render: (r) => <span className={cn(r.bucket === "Overdue" && "font-semibold text-red-700 dark:text-red-400", r.bucket === "Not ready" && "text-amber-700 dark:text-amber-400")}>{String(r.bucket ?? "")}</span> };
        if (c.key === "status" && tab === "log") return { ...base, render: (r) => <span className={cn(r.status === "FAILED" && "font-semibold text-red-700 dark:text-red-400", r.status === "SENT" && "text-green-700 dark:text-green-400")}>{String(r.status)}</span> };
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
  const views = VIEWS[tab];
  const hasFilters = chips.length > 0 || Boolean(state.search) || state.view !== (views?.[0][0] ?? "");
  const total = data?.total ?? 0;
  const selected = data?.rows.find((r) => r.id === state.selectedId) ?? null;
  const changed = () => {
    void refresh();
    onChanged();
  };
  const run = async (p: Promise<{ success: boolean; error?: string }>, done: string) => {
    const res = await p;
    if (!res.success) return void toast.error(res.error ?? "Failed.");
    toast.success(done);
    changed();
  };
  const [reason, setReason] = useState("");
  const [test, setTest] = useState("");

  return (
    <>
      {tab === "plans" && <PlanForm actions={actions} onSaved={changed} />}
      <div className="flex flex-wrap items-center gap-2">
        <SearchField value={state.search} onCommit={(v) => dispatch(a.setSearch(v))} busy={table.refreshing} placeholder="Search contract or item" />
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
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {tab === "calls" && (
            <>
              <Input className="h-8 w-52" placeholder="Not ready - reason" value={reason} onChange={(e) => setReason(e.target.value)} />
              <Button variant="outline" size="sm" disabled={!selected || state.view !== "open" || !reason.trim()} onClick={() => selected && void run(actions.markNotReady(selected.id, reason), "Paused for 3 working days").then(() => setReason(""))}>Not ready</Button>
              <Button variant="outline" size="sm" disabled={!selected || selected.type !== "ASSEMBLY" || state.view !== "open"} onClick={() => selected && void run(actions.markReady(selected.id), "Marked Ready")}>Washim: Ready</Button>
              <Input className="h-8 w-40" placeholder="Contract no." value={test} onChange={(e) => setTest(e.target.value)} />
              <Button size="sm" disabled={!test.trim()} onClick={() => void actions.sendTest(test).then((r) => (r.success ? toast.success(r.data) : toast.error(r.error)))}>Send test for one contract</Button>
            </>
          )}
          {tab === "plans" && <Button variant="outline" size="sm" disabled={!selected} onClick={() => selected && void run(actions.deletePlan(selected.id), "Plan removed")}>Remove selected</Button>}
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

function PlanForm({ actions, onSaved }: { actions: CallsActions; onSaved: () => void }) {
  const [f, setF] = useState({ contractNo: "", lotNo: "", qty: "", windowStart: "", windowEnd: "" });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));
  const save = async () => {
    const res = await actions.savePlan({ ...f, qty: Number(f.qty) });
    if (!res.success) return void toast.error(res.error);
    toast.success("Call plan saved");
    setF({ contractNo: f.contractNo, lotNo: "", qty: "", windowStart: "", windowEnd: "" });
    onSaved();
  };
  return (
    <div className="flex flex-wrap items-end gap-2">
      {([["contractNo", "Contract", "text"], ["lotNo", "Lot no.", "text"], ["qty", "Qty", "number"], ["windowStart", "Window start", "date"], ["windowEnd", "Window end", "date"]] as const).map(([k, label, type]) => (
        <div key={k}>
          <Label className="mb-1 block text-xs text-muted-foreground">{label}</Label>
          <Input className="h-8 w-40" type={type} value={f[k]} onChange={set(k)} />
        </div>
      ))}
      <Button size="sm" onClick={() => void save()}>Add / update lot</Button>
    </div>
  );
}

function SettingsPanel({ actions }: { actions: CallsActions }) {
  const [view, setView] = useState<SettingsView | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [lot, setLot] = useState({ contractNo: "", size: "" });
  const load = useCallback(() => void actions.loadSettings().then((r) => (r.success ? setView(r.data) : toast.error(r.error))), [actions]);
  useEffect(load, [load]);
  const save = async (key: string, value: string) => {
    const res = await actions.saveSetting(key, value);
    if (!res.success) return void toast.error(res.error);
    toast.success("Saved");
    setDraft((d) => Object.fromEntries(Object.entries(d).filter(([k]) => k !== key)));
    load();
  };
  if (!view) return null;
  const keys = Object.keys(SETTING_DEFAULTS) as SettingKey[];
  const lotKeys = Object.keys(view.values).filter((k) => k.startsWith("lotSize:"));
  const who = (k: string) => (view.meta[k] ? `${view.meta[k].by}, ${view.meta[k].at.slice(0, 10)}` : "default");
  return (
    <div className="flex min-h-0 flex-col gap-4 overflow-auto">
      <p className="text-sm text-muted-foreground">
        {view.values.live === "true" ? "Sending is ON: messages go to the numbers below." : "Sending is OFF: messages are built and logged but not sent."}
        {!view.queueConfigured && " The WhatsApp queue (RABBITMQ_URL and WHATSAPP_QUEUE) is not set on the server."} People: {PEOPLE.join(", ")}.
      </p>
      <div className="grid max-w-3xl grid-cols-[18rem_12rem_auto_auto] items-center gap-x-3 gap-y-2">
        {[...keys, ...lotKeys].map((k) => {
          const value = draft[k] ?? view.values[k];
          return (
            <div key={k} className="contents">
              <Label className="text-sm">{k.startsWith("lotSize:") ? `Lot size for ${k.slice(8)}` : SETTING_LABELS[k as SettingKey]}</Label>
              {k === "live" ? (
                <Button size="sm" variant={value === "true" ? "default" : "outline"} onClick={() => void save(k, value === "true" ? "false" : "true")}>{value === "true" ? "ON - click to turn off" : "OFF - click to turn on"}</Button>
              ) : (
                <>
                  <Input className="h-8" value={value} onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))} />
                </>
              )}
              {k === "live" ? <span /> : <Button size="sm" variant="outline" disabled={draft[k] === undefined} onClick={() => void save(k, draft[k])}>Save</Button>}
              <span className="text-xs text-muted-foreground">{who(k)}</span>
            </div>
          );
        })}
      </div>
      <div className="flex items-end gap-2">
        <div><Label className="mb-1 block text-xs text-muted-foreground">Lot size for one contract</Label><Input className="h-8 w-40" placeholder="Contract no." value={lot.contractNo} onChange={(e) => setLot({ ...lot, contractNo: e.target.value })} /></div>
        <Input className="h-8 w-24" placeholder="Nos" value={lot.size} onChange={(e) => setLot({ ...lot, size: e.target.value })} />
        <Button size="sm" variant="outline" onClick={() => void save(`lotSize:${lot.contractNo.trim().toUpperCase()}`, lot.size)}>Save</Button>
      </div>
      <div>
        <div className="mb-1 text-sm font-semibold">Recent changes</div>
        {view.log.map((l, i) => <div key={i} className="text-xs text-muted-foreground">{l.at.slice(0, 16).replace("T", " ")} - {l.by}: {l.key} {l.key.startsWith("phone:") ? "changed" : `${l.oldValue ?? "-"} to ${l.newValue}`}</div>)}
      </div>
    </div>
  );
}
