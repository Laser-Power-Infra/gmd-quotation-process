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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@gmd/ui/components/dialog";
import { Input } from "@gmd/ui/components/input";
import { Label } from "@gmd/ui/components/label";
import { Segmented } from "@gmd/ui/components/segmented";
import { Textarea } from "@gmd/ui/components/textarea";
import { cn } from "@gmd/ui/lib/utils";
import { COLUMNS, type EditTab, type TabKey, type UaColumn } from "../columns";
import { RENEWAL_WINDOW_DAYS, type Counts } from "../rules";
import { queryOf, selectUaTable, TABS, uaActions, VIEWS } from "../state/slices";
import { PUJA, type HistoryEntry, type RowInput, type SettingsView, type UaActions, type UaPageData, type UaRow } from "../types";

export interface UtilityApprovalsPageProps {
  actions: UaActions;
  /** Host header (title); rendered above the counts. */
  header?: ReactNode;
}

type Tab = TabKey | "settings";

const RED = "font-semibold text-red-700 dark:text-red-400";
const AMBER = "font-semibold text-amber-700 dark:text-amber-400";
const GREEN = "text-green-700 dark:text-green-400";
const VALIDITY_FLAG: Record<string, string> = { Expired: RED, "Renewal due": AMBER, Valid: GREEN, "No validity on record": "text-muted-foreground" };
const STATUS_FLAG: Record<string, string> = { "Waiting on Puja": AMBER, Done: GREEN, SENT: GREEN, FAILED: RED, "Applied - awaiting": AMBER, Approved: GREEN, Rejected: RED };

const NOUN: Record<EditTab, string> = { master: "approval", projects: "project approval", followups: "follow-up", puja: "action" };

/** Text with its URLs as links (approval letters, Drive copies). */
function Linked({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https?:\/\/\S+)/).map((part, i) =>
        /^https?:\/\//.test(part) ? <a key={i} href={part} target="_blank" rel="noreferrer" className="text-primary underline" onClick={(e) => e.stopPropagation()}>link</a> : part,
      )}
    </>
  );
}

export function UtilityApprovalsPage({ actions, header }: UtilityApprovalsPageProps) {
  const dispatch = useDispatch();
  const [tab, setTab] = useState<Tab>("master");
  const [tick, setTick] = useState(0); // bumps the counts after a change in a table
  const [counts, setCounts] = useState<Counts | null>(null);
  const [folder, setFolder] = useState("");
  useEffect(() => {
    void actions.loadCounts().then((r) => (r.success ? setCounts(r.data) : toast.error(r.error)));
  }, [actions, tick]);
  useEffect(() => {
    void actions.loadSettings().then((r) => r.success && setFolder(r.data.values.lettersFolderUrl ?? ""));
  }, [actions, tab]);

  const show = (to: TabKey, key: string, value: string) => {
    dispatch(uaActions(to).showOnly({ key, value }));
    setTab(to);
  };
  const tiles: [label: string, n: number | undefined, flag: string, go: () => void][] = [
    ["Expired", counts?.expired, RED, () => show("master", "validity", "Expired")],
    [`Renewal due in ${RENEWAL_WINDOW_DAYS} days`, counts?.renewalDue, AMBER, () => show("master", "validity", "Renewal due")],
    ["Applied, awaiting", counts?.applied, "", () => show("master", "applicationStatus", "Applied - awaiting")],
    ["Waiting on Puja", counts?.waitingOnPuja, AMBER, () => show("followups", "status", "Waiting on Puja")],
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-6">
      <div className="flex flex-wrap items-center gap-3">
        {header}
        {folder && <a href={folder} target="_blank" rel="noreferrer" className="ml-auto text-sm text-primary underline">Approval letters folder (Drive)</a>}
      </div>
      <div className="flex flex-wrap gap-3">
        {tiles.map(([label, n, flag, go]) => (
          <button key={label} type="button" onClick={go} className="min-w-44 rounded-lg border p-3 text-left outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className={cn("text-2xl tabular-nums", n ? flag : "text-muted-foreground")}>{n ?? "-"}</div>
          </button>
        ))}
      </div>
      <Segmented label="Utility approvals section" options={[...TABS.map((t) => ({ value: t.key as Tab, label: t.label })), { value: "settings" as Tab, label: "Settings" }]} value={tab} onChange={setTab} className="self-start" />
      {tab === "settings" ? <SettingsPanel actions={actions} /> : <TabTable key={tab} tab={tab} actions={actions} onChanged={() => setTick((n) => n + 1)} />}
    </div>
  );
}

function TabTable({ tab, actions, onChanged }: { tab: TabKey; actions: UaActions; onChanged: () => void }) {
  const dispatch = useDispatch();
  const a = uaActions(tab);
  const state = useSelector(selectUaTable(tab));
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
  const table = useServerTable<UaPageData>({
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
  const today = data?.meta?.today ?? "";

  const columns = useMemo<DataColumn<UaRow>[]>(
    () =>
      COLUMNS[tab].map((c) => {
        const base: DataColumn<UaRow> = { key: c.key, label: c.label, kind: c.kind, filter: c.filter, sortable: c.sortable, width: c.width, align: c.kind === "number" ? "right" : undefined };
        if (c.links) return { ...base, render: (r) => <Linked text={String(r[c.key] ?? "")} /> };
        if (c.key === "validity") return { ...base, render: (r) => <span className={VALIDITY_FLAG[String(r.validity)]}>{String(r.validity ?? "")}</span> };
        if (c.key === "daysToExpiry") return { ...base, render: (r) => (r.daysToExpiry === null ? "-" : <span className={cn(Number(r.daysToExpiry) < 0 ? RED : Number(r.daysToExpiry) <= RENEWAL_WINDOW_DAYS && AMBER)}>{r.daysToExpiry}</span>) };
        if (c.key === "status" || c.key === "applicationStatus") return { ...base, render: (r) => <span className={STATUS_FLAG[String(r[c.key])]}>{String(r[c.key] ?? "")}</span> };
        // A date already passed on a row that is still open is flagged red.
        if (c.kind === "date") {
          const flag = c.key === "nextFollowUp" || c.key === "dueDate" || c.key === "dueBy" || c.key === "nextFollowUpDate";
          return { ...base, render: (r) => (r[c.key] ? <span className={cn(flag && today && String(r[c.key]) < today && r.status !== "Done" && RED)}>{formatCell(r[c.key], "date")}</span> : "-") };
        }
        return base;
      }),
    [tab, today],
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
  /** The row in the form: a row to edit, "new" for a blank form, null when closed. */
  const [editing, setEditing] = useState<UaRow | "new" | null>(null);

  return (
    <>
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
        {tab !== "log" && (
          <div className="ml-auto flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={!selected} onClick={() => setEditing(selected)}>{tab === "puja" ? "Reply / edit selected" : tab === "followups" ? "Update selected" : "Edit selected"}</Button>
            <Button size="sm" onClick={() => setEditing("new")}>Add {NOUN[tab]}</Button>
          </div>
        )}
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
      {tab !== "log" && editing && (
        <RowDialog
          tab={tab}
          row={editing === "new" ? null : editing}
          actions={actions}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void refresh();
            onChanged();
          }}
        />
      )}
    </>
  );
}

/** Add / edit form built from the tab's column rules, with the follow-up history under it. */
function RowDialog({ tab, row, actions, onClose, onSaved }: { tab: EditTab; row: UaRow | null; actions: UaActions; onClose: () => void; onSaved: () => void }) {
  const fields = COLUMNS[tab].filter((c) => c.field);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((c) => [c.key, row ? (row[c.key] == null ? "" : String(row[c.key])) : c.field === "select" && c.required ? (c.options?.[0] ?? "") : ""])));
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const hasHistory = row !== null && (tab === "followups" || tab === "master");
  useEffect(() => {
    if (hasHistory) void actions.loadHistory(tab, row.id).then((r) => r.success && setHistory(r.data));
  }, [actions, tab, row, hasHistory]);
  const set = (key: string, value: string) => setValues((v) => ({ ...v, [key]: value }));
  const save = async () => {
    setSaving(true);
    const res = await actions.saveRow(tab, row?.id ?? null, values as RowInput);
    setSaving(false);
    if (!res.success) return void toast.error(res.error);
    toast.success("Saved");
    onSaved();
  };
  const input = (c: UaColumn) => {
    const id = `ua-${c.key}`;
    if (c.field === "select") return <Segmented label={c.label} options={[...(c.required ? [] : [{ value: "", label: "-" }]), ...(c.options ?? []).map((o) => ({ value: o, label: o }))]} value={values[c.key]} onChange={(v) => set(c.key, v)} className="self-start" />;
    if (c.field === "long") return <Textarea id={id} rows={2} value={values[c.key]} onChange={(e) => set(c.key, e.target.value)} />;
    return <Input id={id} className="h-8" type={c.field === "date" ? "date" : c.field === "number" ? "number" : "text"} value={values[c.key]} onChange={(e) => set(c.key, e.target.value)} />;
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{row ? `Edit ${NOUN[tab]}` : `Add ${NOUN[tab]}`}</DialogTitle>
          <DialogDescription>{row ? String(row.utilityName ?? row.scheme ?? row.ref ?? row.what ?? "") : "Fields marked * are required."}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {fields.map((c) => (
            <div key={c.key} className={cn("flex flex-col gap-1", c.field === "long" && "sm:col-span-2")}>
              <Label htmlFor={`ua-${c.key}`} className="text-xs text-muted-foreground">{c.label}{c.required ? " *" : ""}</Label>
              {input(c)}
            </div>
          ))}
        </div>
        {hasHistory && (
          <div>
            <div className="mb-1 text-sm font-semibold">Follow-up history</div>
            {history.length === 0 && <div className="text-xs text-muted-foreground">No follow-up saved yet.</div>}
            {history.map((h, i) => (
              <div key={i} className="border-t py-1 text-xs">
                <span className="text-muted-foreground">{new Date(h.at).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })} - {h.by} - {h.ref}: </span>
                <span className={STATUS_FLAG[h.status]}>{h.status}</span>
                {h.nextFollowUp && <span className="text-muted-foreground"> - next {formatCell(h.nextFollowUp, "date")}</span>}
                {h.lastUpdate && <div><Linked text={h.lastUpdate} /></div>}
                {h.remarks && <div className="text-muted-foreground">{h.remarks}</div>}
              </div>
            ))}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
          <Button size="sm" disabled={saving} onClick={() => void save()}>{saving ? "Saving..." : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SettingsPanel({ actions }: { actions: UaActions }) {
  const [view, setView] = useState<SettingsView | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [name, setName] = useState("");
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
  const live = view.values.live === "true";
  const people = [...new Set([...view.people, ...(name.trim() ? [name.trim()] : [])])];
  const field = (key: string, placeholder: string, className = "w-56") => (
    <div className="flex items-center gap-1">
      <Input aria-label={key} className={cn("h-8", className)} placeholder={placeholder} value={draft[key] ?? view.values[key] ?? ""} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} />
      <Button size="sm" variant="outline" disabled={draft[key] === undefined} onClick={() => void save(key, draft[key])}>Save</Button>
    </div>
  );
  return (
    <div className="flex min-h-0 flex-col gap-4 overflow-auto">
      <p className="text-sm text-muted-foreground">
        {live ? "Sending is ON: reminders go to the people below." : "Sending is OFF: reminders are built and logged (Message log) but not sent."}
        {!view.queueConfigured && " The WhatsApp queue (RABBITMQ_URL and WHATSAPP_QUEUE) is not set on the server."} {PUJA} gets the daily counts and her action list; everyone else gets the follow-ups due that name them. A person is matched by name in the Who / Follow-up owner text.
      </p>
      <div className="grid max-w-3xl grid-cols-[16rem_auto] items-center gap-x-3 gap-y-2">
        <Label className="text-sm">Sending</Label>
        <Button size="sm" className="justify-self-start" variant={live ? "default" : "outline"} onClick={() => void save("live", live ? "false" : "true")}>{live ? "ON - click to turn off" : "OFF - click to turn on"}</Button>
        <Label className="text-sm">WhatsApp sender number (never messaged)</Label>
        {field("sender", "918820044755")}
        <Label className="text-sm">Approval letters folder (Drive link)</Label>
        {field("lettersFolderUrl", "https://drive.google.com/drive/folders/...", "w-96")}
      </div>
      <div>
        <div className="mb-2 text-sm font-semibold">People</div>
        <div className="grid max-w-3xl grid-cols-[10rem_auto_auto] items-center gap-x-3 gap-y-2">
          {people.map((p) => (
            <div key={p} className="contents">
              <Label className="text-sm">{p}</Label>
              {field(`phone:${p}`, "WhatsApp, e.g. 919674755238", "w-52")}
              {field(`email:${p}`, "Email", "w-64")}
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-end gap-2">
          <div>
            <Label htmlFor="ua-person" className="mb-1 block text-xs text-muted-foreground">Add a person (name as written in Who / Follow-up owner)</Label>
            <Input id="ua-person" className="h-8 w-56" placeholder="e.g. Tridip" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        </div>
      </div>
    </div>
  );
}
