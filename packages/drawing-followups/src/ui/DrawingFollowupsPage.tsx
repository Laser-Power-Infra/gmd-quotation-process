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
import type { DataColumn } from "@gmd/ui/components/data-table/types";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@gmd/ui/components/dialog";
import { Input } from "@gmd/ui/components/input";
import { Label } from "@gmd/ui/components/label";
import { Segmented } from "@gmd/ui/components/segmented";
import { Textarea } from "@gmd/ui/components/textarea";
import { cn } from "@gmd/ui/lib/utils";
import { COLUMNS, CONTRACT_COLUMNS, type DfColumn, type TabKey } from "../columns";
import { MAX_REMINDERS, REMINDER_GAP_DAYS, type FollowUpMail } from "../rules";
import { dfActions, queryOf, selectDfTable, TABS } from "../state/slices";
import type { DfActions, DfPageData, DfRow, SettingsView } from "../types";

export interface DrawingFollowupsPageProps {
  actions: DfActions;
  /** Host header (title). */
  header?: ReactNode;
}

type Tab = TabKey | "settings";

const RED = "font-semibold text-red-700 dark:text-red-400";
const AMBER = "font-semibold text-amber-700 dark:text-amber-400";
const GREEN = "text-green-700 dark:text-green-400";
const FLAG: Record<string, string> = {
  "Reminder due": AMBER, "Drawing not submitted": RED, "Client email missing": RED, "Reminders over - call client": RED,
  "Approval mail received - attach it": GREEN, "On hold": "text-muted-foreground", "Approval not needed": "text-muted-foreground", SENT: GREEN, FAILED: RED,
};
const FIELDS = CONTRACT_COLUMNS.filter((c) => c.field);

export function DrawingFollowupsPage({ actions, header }: DrawingFollowupsPageProps) {
  const [tab, setTab] = useState<Tab>("contracts");
  const [settings, setSettings] = useState<SettingsView | null>(null);
  const [mails, setMails] = useState<FollowUpMail[] | null>(null);
  const [busy, setBusy] = useState(false);
  const loadSettings = useCallback(() => void actions.loadSettings().then((r) => (r.success ? setSettings(r.data) : toast.error(r.error))), [actions]);
  useEffect(loadSettings, [loadSettings]);
  const preview = async () => {
    setBusy(true);
    const res = await actions.previewMails();
    setBusy(false);
    if (res.success) setMails(res.data);
    else toast.error(res.error);
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-6">
      <div className="flex flex-wrap items-center gap-3">
        {header}
        {settings && <span className={cn("text-sm", settings.live ? AMBER : "text-muted-foreground")}>{settings.live ? "Client mails are ON" : "Client mails are OFF"}</span>}
        <Button size="sm" variant="outline" className="ml-auto" disabled={busy} onClick={() => void preview()}>{busy ? "Loading..." : "Preview due mails"}</Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Live contracts with balance quantity and no approved drawing. A client is mailed every {REMINDER_GAP_DAYS} days, up to {MAX_REMINDERS}{" "}times, only after the drawing&apos;s submission date and the client&apos;s email are filled in. It stops when the approved drawing is attached.
      </p>
      {settings && !settings.ready && <p className={cn("text-sm", RED)}>The database update for this page is not applied on the server yet: the list shows, but details cannot be saved.</p>}
      <Segmented label="Drawing follow-ups section" options={[...TABS.map((t) => ({ value: t.key as Tab, label: t.label })), { value: "settings" as Tab, label: "Settings" }]} value={tab} onChange={setTab} className="self-start" />
      {tab === "settings" ? settings && <SettingsPanel key={JSON.stringify(settings)} view={settings} actions={actions} onSaved={loadSettings} /> : <TabTable key={tab} tab={tab} actions={actions} />}
      {mails && <PreviewDialog mails={mails} live={settings?.live ?? false} onClose={() => setMails(null)} />}
    </div>
  );
}

function TabTable({ tab, actions }: { tab: TabKey; actions: DfActions }) {
  const dispatch = useDispatch();
  const a = dfActions(tab);
  const state = useSelector(selectDfTable(tab));
  const query = useMemo(() => queryOf(state), [state]);
  const facetKey = useCallback(
    (key: string) => {
      const omit = <T,>(o: Record<string, T> | undefined) => Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => k !== key));
      return JSON.stringify({ filters: omit(query.filters), dateRanges: omit(query.dateRanges), columnSearch: omit(query.columnSearch), search: query.search });
    },
    [query],
  );
  const table = useServerTable<DfPageData>({
    queryKey: JSON.stringify(query),
    filterKey: JSON.stringify({ ...query, page: 0, pageSize: 0, sort: null }),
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

  const columns = useMemo<DataColumn<DfRow>[]>(
    () =>
      COLUMNS[tab].map((c) => ({
        key: c.key, label: c.label, kind: c.kind, filter: c.filter, sortable: c.sortable, width: c.width,
        align: c.kind === "number" ? "right" : undefined,
        ...(c.key === "state" || c.key === "status" ? { render: (r: DfRow) => <span className={FLAG[String(r[c.key])]}>{String(r[c.key] ?? "")}</span> } : {}),
      })),
    [tab],
  );
  const chips = useMemo<FilterChip[]>(() => {
    const label = (key: string) => COLUMNS[tab].find((c) => c.key === key)?.label ?? key;
    return [
      ...Object.entries(state.filters).flatMap(([key, values]) => values.map((value) => ({ key, label: label(key), value }))),
      ...Object.entries(state.columnSearch).map(([key, value]) => ({ key, label: label(key), value: `contains “${value}”`, search: true })),
      ...Object.entries(state.dateRanges).map(([key, r]) => ({ key, label: label(key), value: `${r.from || "start"} to ${r.to || "today"}`, date: true })),
    ];
  }, [tab, state.filters, state.columnSearch, state.dateRanges]);
  const total = data?.total ?? 0;
  const selected = data?.rows.find((r) => r.id === state.selectedId) ?? null;
  const [editing, setEditing] = useState<DfRow | null>(null);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <SearchField value={state.search} onCommit={(v) => dispatch(a.setSearch(v))} busy={table.refreshing} placeholder="Search" />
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
        {tab === "contracts" && <Button size="sm" className="ml-auto" disabled={!selected || !data?.meta?.ready} onClick={() => setEditing(selected)}>Edit selected</Button>}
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
        hasFilters={chips.length > 0 || Boolean(state.search)}
        onClearFilters={() => dispatch(a.clearFilters())}
        onPageStep={(d) => {
          const next = state.page + d;
          if (next >= 1 && next <= Math.ceil(total / state.pageSize)) dispatch(a.setPage(next));
        }}
      />
      <Pagination page={state.page} pageSize={state.pageSize} total={total} onPageChange={(p) => dispatch(a.setPage(p))} onPageSizeChange={(n) => dispatch(a.setPageSize(n))} />
      {editing && <EditDialog row={editing} actions={actions} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void refresh(); }} />}
    </>
  );
}

function EditDialog({ row, actions, onClose, onSaved }: { row: DfRow; actions: DfActions; onClose: () => void; onSaved: () => void }) {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS.map((c) => [c.key, row[c.key] == null ? "" : String(row[c.key])])));
  const [saving, setSaving] = useState(false);
  const set = (key: string, value: string) => setValues((v) => ({ ...v, [key]: value }));
  const save = async () => {
    setSaving(true);
    const res = await actions.saveRow(row.id, values);
    setSaving(false);
    if (!res.success) return void toast.error(res.error);
    toast.success("Saved");
    onSaved();
  };
  const input = (c: DfColumn) => {
    const id = `df-${c.key}`;
    if (c.field === "yesno") return <Segmented label={c.label} options={["Yes", "No"].map((o) => ({ value: o, label: o }))} value={values[c.key]} onChange={(v) => set(c.key, v)} className="self-start" />;
    if (c.field === "long") return <Textarea id={id} rows={2} value={values[c.key]} onChange={(e) => set(c.key, e.target.value)} />;
    return <Input id={id} className="h-8" type={c.field === "date" ? "date" : c.field === "number" ? "number" : "text"} min={c.field === "number" ? 0 : undefined} value={values[c.key]} onChange={(e) => set(c.key, e.target.value)} />;
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{row.id}</DialogTitle>
          <DialogDescription>{[row.party, row.poNo && `PO ${row.poNo}`].filter(Boolean).join(" - ")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {FIELDS.map((c) => (
            <div key={c.key} className={cn("flex flex-col gap-1", c.field === "long" && "sm:col-span-2")}>
              <Label htmlFor={`df-${c.key}`} className="text-xs text-muted-foreground">{c.label}</Label>
              {input(c)}
              {c.hint && <span className="text-xs text-muted-foreground">{c.hint}</span>}
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
          <Button size="sm" disabled={saving} onClick={() => void save()}>{saving ? "Saving..." : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PreviewDialog({ mails, live, onClose }: { mails: FollowUpMail[]; live: boolean; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{mails.length ? `${mails.length} mail${mails.length > 1 ? "s" : ""} due` : "No mail is due"}</DialogTitle>
          <DialogDescription>{live ? "The next weekly run sends these." : "Client mails are OFF: the next weekly run only logs these."} Nothing is sent from this window.</DialogDescription>
        </DialogHeader>
        {mails.map((m) => (
          <div key={m.contracts.join()} className="rounded-lg border p-3 text-sm">
            <div><span className="text-muted-foreground">To:</span> {m.to.join(", ")}</div>
            {m.cc.length > 0 && <div><span className="text-muted-foreground">Copy:</span> {m.cc.join(", ")}</div>}
            <div className="mb-2 font-semibold">{m.subject}</div>
            <div className="whitespace-pre-wrap">{m.text}</div>
          </div>
        ))}
      </DialogContent>
    </Dialog>
  );
}

function SettingsPanel({ view, actions, onSaved }: { view: SettingsView; actions: DfActions; onSaved: () => void }) {
  const [cc, setCc] = useState(view.cc);
  const [replyTo, setReplyTo] = useState(view.replyTo);
  const save = async (key: string, value: string) => {
    const res = await actions.saveSetting(key, value);
    if (!res.success) return void toast.error(res.error);
    toast.success("Saved");
    onSaved();
  };
  const field = (key: string, value: string, set: (v: string) => void, saved: string) => (
    <div className="flex items-center gap-1">
      <Input id={`df-set-${key}`} className="h-8 w-96" value={value} onChange={(e) => set(e.target.value)} />
      <Button size="sm" variant="outline" disabled={!view.ready || value === saved} onClick={() => void save(key, value)}>Save</Button>
    </div>
  );
  return (
    <div className="grid max-w-3xl grid-cols-[16rem_auto] items-center gap-x-3 gap-y-3 text-sm">
      <Label>Client mails</Label>
      <Button size="sm" className="justify-self-start" variant={view.live ? "default" : "outline"} disabled={!view.ready || (!view.live && !view.mailFrom)} onClick={() => void save("live", view.live ? "false" : "true")}>
        {view.live ? "ON - click to turn off" : "OFF - click to turn on"}
      </Button>
      <span>Mails go out from</span>
      <span className={view.mailFrom ? "" : RED}>{view.mailFrom ?? "Mail is not set up on the server"}</span>
      <Label htmlFor="df-set-replyTo">Replies go to (blank = the sending address)</Label>
      {field("replyTo", replyTo, setReplyTo, view.replyTo)}
      <Label htmlFor="df-set-cc">Copy every mail to</Label>
      {field("cc", cc, setCc, view.cc)}
    </div>
  );
}
