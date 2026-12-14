"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { Button } from "@gmd/ui/components/button";
import { DataTable } from "@gmd/ui/components/data-table/DataTable";
import { Pagination } from "@gmd/ui/components/data-table/Pagination";
import type { DataColumn, TableSort } from "@gmd/ui/components/data-table/types";
import type { ApplyResult } from "@/lib/productCost/run";
import { keptWithRate, type PlanRow } from "@/lib/productCost/engine";
import type { SettingDef } from "@/lib/productCost/settings";
import { applyDryRun, applyReady,syncQuotationLines, getSettings, listRuns, loadRows, startDryRun, updateSettings, type RowFilter, type RowsPage, type RunHead } from "./actions";

const money = (n: number | null) => (n == null ? "–" : `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`);
const when = (s: string | null) => (s ? new Date(s).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "–");
const FILTERS: { key: RowFilter; label: string }[] = [
  { key: "CHANGE", label: "Will change" }, { key: "READY", label: "Ready to apply (no flag)" }, { key: "FLAGGED", label: "Flagged" }, { key: "NO_RATE", label: "No rate" }, { key: "KEPT", label: "Kept (not in scope)" }, { key: "ALL", label: "All" },
];
const STATUS_LABEL: Record<string, string> = { CHANGE: "Will change", KEPT: "Kept", NO_RATE: "No rate" };
const STATUS_CLASS: Record<string, string> = { CHANGE: "bg-blue-50 text-blue-700", KEPT: "bg-muted text-muted-foreground", NO_RATE: "bg-amber-50 text-amber-700" };
const NO_FILTERS: Record<string, string[]> = {};
const one = (t: string) => <span className="block truncate" title={t}>{t}</span>;

export default function ProductCostClient({ initialRunId }: { initialRunId: string | null }) {
  const [runId, setRunId] = useState<string | null>(initialRunId);
  const [filter, setFilter] = useState<RowFilter>("CHANGE");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(100);
  const [sort, setSort] = useState<TableSort | null>(null);
  const [data, setData] = useState<RowsPage | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [runs, setRuns] = useState<RunHead[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [applied, setApplied] = useState<ApplyResult | null>(null);
  const [lineSync, setLineSync] = useState<ApplyResult["lines"] | null>(null);
  const lineText = (l: ApplyResult["lines"]) => `${l.updated} quotation line(s) updated${l.left.length ? `, ${l.left.length} left (typed by hand)` : ""}${l.failed.length ? `, ${l.failed.length} failed` : ""}`;
  const syncLines = () => {
    if (!window.confirm("Put the applied product costs on the quotation lines of pending dockets (offer not sent, not frozen, line not validated) that still carry the old cost? The line's rate is recalculated as usual.")) return;
    start(async () => {
      const r = await syncQuotationLines();
      if (!r.success) return setMsg({ kind: "err", text: r.error });
      setLineSync(r.data);
      setMsg({ kind: r.data.failed.length ? "err" : "ok", text: `Quotation lines (${r.data.codes} RM codes): ${lineText(r.data)}.` });
    });
  };
  const [tab, setTab] = useState<"run" | "settings" | "history">("run");
  const [busy, start] = useTransition();
  const refresh = useCallback(() => {
    start(async () => {
      const [r, h] = await Promise.all([loadRows(runId, filter, q, page - 1, pageSize, sort), listRuns()]);
      if (r.success) setData(r.data); else setMsg({ kind: "err", text: r.error });
      if (h.success) setRuns(h.data);
      setLoaded(true);
    });
  }, [runId, filter, q, page, pageSize, sort]);
  useEffect(() => { refresh(); }, [refresh]);

  const dryRun = () => start(async () => {
    setMsg({ kind: "ok", text: "Dry run running – reading CONSOLIDATED_VALVES, Tina's list and the actuator master…" });
    const r = await startDryRun();
    if (!r.success) return setMsg({ kind: "err", text: r.error });
    setApplied(null); setPicked(new Set()); setPage(1); setFilter("CHANGE"); setRunId(r.data.runId);
    setMsg({ kind: "ok", text: "Dry run finished. Nothing was changed – check the list, then Apply." });
  });

  // mode: "ready" = Will change with no flag; "ticked" = only the ticked rows (Will change and / or Kept); "change" = all Will change; "withKept" = Will change + Kept with a new rate.
  const apply = (mode: "ticked" | "change" | "withKept" | "ready") => {
    if (!data) return;
    const codes = mode === "ticked" ? [...picked] : null;
    const keptTicked = mode === "ticked" ? data.rows.filter((r) => picked.has(r.code) && r.status === "KEPT").length : 0;
    const n = mode === "ready" ? data.counts.READY : mode === "ticked" ? picked.size : mode === "change" ? data.counts.CHANGE : data.counts.CHANGE + data.keptWithRate;
    const kept = mode === "withKept" ? data.keptWithRate : keptTicked;
    const warn = kept ? `\n\n${kept} of them are Kept items (cost on file, not on a pending docket). They will be changed too and logged as out of scope.` : "";
    const rest = mode === "ready" && data.counts.CHANGE > n ? `\n\nThe other ${data.counts.CHANGE - n} flagged Will change row(s) are not written. This dry run is then closed: run a new dry run to apply them.` : "";
    if (!window.confirm(`Write ${n} cost change(s) to the Raw Material page${data.writeBacks ? ` and up to ${data.writeBacks} RM code(s) into CONSOLIDATED_VALVES column U` : ""}?${warn}${rest}`)) return;
    start(async () => {
      const r = mode === "ready" ? await applyReady(data.head.id) : await applyDryRun(data.head.id, codes, mode === "withKept");
      if (!r.success) return setMsg({ kind: "err", text: r.error });
      setApplied(r.data); setLineSync(r.data.lines); setPicked(new Set());
      setMsg({ kind: r.data.sheetError ? "err" : "ok", text: `Applied: ${r.data.written} cost(s) written, ${r.data.skipped.length} skipped, ${r.data.writeBacks} RM code(s) written to the sheet, ${lineText(r.data.lines)}.${r.data.sheetError ? ` ${r.data.sheetError}` : ""}` });
      refresh();
    });
  };

  const head = data?.head;
  const s = head?.summary as Record<string, number | string[]> | null | undefined;
  const maxAge = data?.maxAgeHours ?? 24;
  const stale = head?.ageHours != null && head.ageHours > maxAge;
  const canPick = !!head && head.mode === "DRY" && !head.appliedAt;
  const canApply = canPick && !head?.error && !stale;

  const columns = useMemo<DataColumn<PlanRow>[]>(() => [
    {
      key: "pick", label: "", kind: "boolean", width: 40,
      render: (r) => (r.status === "CHANGE" || keptWithRate(r)) && canPick ? (
        <input type="checkbox" aria-label={`Tick ${r.code}`} checked={picked.has(r.code)} onClick={(e) => e.stopPropagation()}
          onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(r.code); else n.delete(r.code); return n; })} />
      ) : null,
    },
    { key: "code", label: "RM code", kind: "text", width: 120, sticky: true, sortable: true, render: (r) => <span className="font-mono">{r.code}</span> },
    { key: "name", label: "Item", kind: "text", width: 340, sortable: true, render: (r) => one(r.name) },
    { key: "oldCost", label: "Old cost", kind: "number", width: 110, align: "right", sortable: true, render: (r) => money(r.oldCost) },
    {
      key: "newCost", label: "New cost", kind: "number", width: 120, align: "right", sortable: true,
      render: (r) => <span className={`font-semibold ${r.newCost != null && r.oldCost != null && r.newCost > r.oldCost ? "text-red-700" : ""}`}>{money(r.newCost)}</span>,
    },
    { key: "oldUsd", label: "Old USD", kind: "number", width: 90, align: "right", sortable: true, render: (r) => r.oldUsd ?? "–" },
    { key: "newUsd", label: "New USD", kind: "number", width: 90, align: "right", sortable: true, render: (r) => r.newUsd ?? "–" },
    {
      key: "status", label: "Status", kind: "text", width: 120, sortable: true,
      render: (r) => <span title={r.reason ?? undefined} className={`rounded px-1.5 py-0.5 text-xs ${STATUS_CLASS[r.status]}`}>{STATUS_LABEL[r.status]}</span>,
    },
    { key: "flags", label: "Flags", kind: "text", width: 360, render: (r) => (r.flags.length ? <span className="block truncate text-amber-800" title={r.flags.join("\n")}>⚑ {r.flags.length > 1 ? `(${r.flags.length}) ` : ""}{r.flags[0]}</span> : null) },
    { key: "basis", label: "Basis", kind: "text", width: 420, render: (r) => one(r.basis) },
  ], [canPick, picked]);

  const detail = (r: PlanRow) => (
    <div className="space-y-1 text-xs max-w-[1100px]">
      <div><b>{r.code}</b> {r.name}</div>
      {r.reason && <div className="text-muted-foreground">Why kept: {r.reason}</div>}
      {r.basis && <div>Basis: {r.basis}</div>}
      {r.flags.map((f, i) => <div key={i} className="text-amber-800">⚑ {f}</div>)}
    </div>
  );

  return (
    <main className="flex h-[calc(100vh-64px)] flex-col overflow-hidden bg-background">
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-6 text-sm">
        <header className="flex flex-wrap items-baseline gap-3">
          <h1 className="text-lg font-semibold tracking-tight">Product cost update</h1>
          <span className="text-muted-foreground">CONSOLIDATED_VALVES + Tina&apos;s rate list → Raw Material COST / USD COST</span>
          <div className="ml-auto flex gap-2">
            {(["run", "settings", "history"] as const).map((t) => (
              <Button key={t} size="sm" variant={tab === t ? "default" : "outline"} onClick={() => setTab(t)}>{t === "run" ? "Dry run" : t === "settings" ? "Settings" : "History"}</Button>
            ))}
          </div>
        </header>

        {msg && <div className={`rounded-md px-3 py-2 ${msg.kind === "ok" ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}>{msg.text}</div>}

        {tab === "settings" && <div className="min-h-0 flex-1 overflow-auto"><SettingsForm onSaved={(t) => setMsg({ kind: "ok", text: t })} onError={(t) => setMsg({ kind: "err", text: t })} /></div>}

        {tab === "history" && (
          <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-border">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-muted"><tr><th className="p-2 text-left">When</th><th className="p-2 text-left">Run</th><th className="p-2 text-left">By</th><th className="p-2 text-left">Result</th><th /></tr></thead>
              <tbody>{runs.map((r) => (
                <tr key={r.id} className="border-t border-border">
                  <td className="p-2 whitespace-nowrap">{when(r.startedAt)}</td>
                  <td className="p-2">{r.mode === "DRY" ? `Dry run (${r.trigger.toLowerCase()})` : "Apply"}</td>
                  <td className="p-2">{r.by}</td>
                  <td className="p-2">{r.error ? <span className="text-red-700">{r.error}</span> : r.mode === "DRY"
                    ? `${r.summary?.changes ?? 0} changes · ${r.summary?.flagged ?? 0} flagged${r.appliedAt ? ` · applied ${when(r.appliedAt)} by ${r.appliedBy}` : ""}`
                    : `${r.summary?.written ?? 0} written · ${Array.isArray(r.summary?.skipped) ? (r.summary!.skipped as unknown[]).length : 0} skipped · ${r.summary?.writeBacks ?? 0} RM codes to sheet`}</td>
                  <td className="p-2">{r.mode === "DRY" && !r.error && <button className="underline" onClick={() => { setRunId(r.id); setPage(1); setTab("run"); }}>Open</button>}</td>
                </tr>))}</tbody>
            </table>
          </div>
        )}

        {tab === "run" && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" disabled={busy} onClick={dryRun}>Run dry run</Button>
              <Button size="sm" variant="outline" disabled={busy || !canApply || !data?.counts.CHANGE} onClick={() => apply("change")}>
                Apply {data?.counts.CHANGE ?? 0} “Will change”
              </Button>
              <Button size="sm" variant="outline" disabled={busy || !canApply || !data?.counts.READY} onClick={() => apply("ready")} title="Only Will change rows with nothing in the Flags column">
                Apply {data?.counts.READY ?? 0} “Ready to apply”
              </Button>
              <Button size="sm" variant="outline" disabled={busy || !canApply || !data?.keptWithRate} onClick={() => apply("withKept")} title="Also changes Kept items that have a new rate (cost on file, not on a pending docket)">
                Apply incl. kept ({(data?.counts.CHANGE ?? 0) + (data?.keptWithRate ?? 0)})
              </Button>
              <Button size="sm" variant="outline" disabled={busy || !canApply || !picked.size} onClick={() => apply("ticked")}>
                Apply {picked.size} ticked
              </Button>
              {picked.size > 0 && <button className="text-xs underline text-muted-foreground" onClick={() => setPicked(new Set())}>clear ticks</button>}
              <button className="ml-auto h-8 rounded-md border border-border px-3 text-xs disabled:opacity-50" disabled={busy} onClick={syncLines} title="Applied costs onto pending quotation lines (done by Apply too)">Update quotation lines</button>
              {head && (
                <span className="text-muted-foreground">
                  {head.trigger === "NIGHTLY" ? "Nightly" : "Manual"} dry run {when(head.finishedAt)} by {head.by}
                  {head.appliedAt && <b className="text-green-700"> · applied {when(head.appliedAt)} by {head.appliedBy}</b>}
                  {stale && !head.appliedAt && <b className="text-amber-700"> · older than {maxAge} h – run a new dry run to apply</b>}
                </span>
              )}
            </div>

            {s && (
              <div className="flex flex-wrap gap-1.5 text-xs">
                {[["Quotes read", s.quotesRead], ["Quotes used", s.quotesUsed], ["Excluded suppliers", s.excluded], ["Same cost", s.unchanged], ["RM codes for col U", s.writeBacks], ["Sheet rows not used", s.issues], ["Reviewed prices (sheet)", s.reviewed], ["Not checked (no quotation / BOM)", s.notChecked]].map(([l, v]) => (
                  <span key={String(l)} className="rounded-md border border-border px-2 py-0.5">{l}: <b>{String(v ?? 0)}</b></span>
                ))}
                {Array.isArray(s.settingsNote) && <span className="rounded-md border border-border px-2 py-0.5 text-muted-foreground">{(s.settingsNote as string[]).join(" · ")}</span>}
              </div>
            )}

            {head?.error && <div className="rounded-md bg-red-50 px-3 py-2 text-red-800">Dry run failed: {head.error}</div>}
            {applied && applied.skipped.length > 0 && (
              <details className="rounded-md border border-border px-2 py-1 text-xs"><summary>{applied.skipped.length} skipped on Apply</summary>
                <ul className="mt-1 max-h-32 overflow-auto list-disc pl-5">{applied.skipped.map((x) => <li key={x.code}>{x.code}: {x.reason}</li>)}</ul></details>
            )}
            {lineSync && lineSync.left.length + lineSync.failed.length > 0 && (
              <details className="rounded-md border border-border px-2 py-1 text-xs"><summary>Quotation lines not changed: {lineSync.left.length} typed by hand, {lineSync.failed.length} failed</summary>
                <ul className="mt-1 max-h-32 overflow-auto list-disc pl-5">{[...lineSync.failed, ...lineSync.left].map((x, i) => <li key={i}>{x.docket ?? "–"} · {x.code} · {x.itemName}: {x.reason}</li>)}</ul></details>
            )}
            {data && data.issues.length > 0 && (
              <details className="rounded-md border border-border px-2 py-1 text-xs">
                <summary>{data.issues.length} sheet rows not used (why)</summary>
                <ul className="mt-1 max-h-40 overflow-auto list-disc pl-5">
                  {data.issues.map((i, k) => <li key={k}>{i.source === "CV" ? "CONSOLIDATED_VALVES" : i.source === "TINA" ? "Tina's list" : i.source}{i.row ? ` row ${i.row}` : ""}: {i.reason}</li>)}
                </ul>
              </details>
            )}

            {loaded && !data && <p className="text-muted-foreground">No dry run yet. Click “Run dry run”: nothing is changed until you Apply.</p>}

            {data && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  {FILTERS.map((f) => (
                    <Button key={f.key} size="sm" variant={filter === f.key ? "default" : "outline"} className="h-7 rounded-full text-xs" onClick={() => { setFilter(f.key); setPage(1); setSelected(null); }}>
                      {f.label} ({data.counts[f.key]})
                    </Button>
                  ))}
                  <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search code, item, flag…" className="ml-auto h-8 w-64 rounded-md border border-border bg-background px-2 text-xs" />
                </div>
                <DataTable
                  columns={columns}
                  rows={data.rows}
                  rowId={(r) => r.code}
                  sort={sort}
                  onSortChange={(x) => { setSort(x); setPage(1); }}
                  filters={NO_FILTERS}
                  onFilterChange={() => {}}
                  facetOptions={() => null}
                  onFacetOpen={() => {}}
                  selectedId={selected}
                  onSelect={setSelected}
                  renderDetail={detail}
                  rowClassName={(r) => (r.status === "KEPT" ? "text-muted-foreground" : undefined)}
                  loading={!loaded}
                  refreshing={busy}
                  hasFilters={filter !== "ALL" || !!q}
                  onClearFilters={() => { setFilter("ALL"); setQ(""); setPage(1); }}
                  onPageStep={(d) => { const next = page + d; if (next >= 1 && next <= Math.ceil(data.total / pageSize)) setPage(next); }}
                />
                <Pagination page={page} pageSize={pageSize} total={data.total} onPageChange={setPage} onPageSizeChange={(n) => { setPageSize(n); setPage(1); }} />
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}

function SettingsForm({ onSaved, onError }: { onSaved: (t: string) => void; onError: (t: string) => void }) {
  const [defs, setDefs] = useState<SettingDef[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, start] = useTransition();
  useEffect(() => { start(async () => { const r = await getSettings(); if (r.success) { setDefs(r.data.defs); setValues(r.data.values); } else onError(r.error); }); }, [onError]);
  const save = () => start(async () => {
    const r = await updateSettings(values);
    if (!r.success) return onError(r.error);
    if (r.data.errors.length) return onError(r.data.errors.join(" · "));
    onSaved(`${r.data.saved} setting(s) saved. They apply from the next dry run.`);
  });
  return (
    <div className="space-y-2">
      <table className="w-full text-xs rounded-xl border border-border">
        <tbody>{defs.map((d) => (
          <tr key={d.key} className="border-t border-border align-top">
            <td className="p-2 w-72 font-medium">{d.label}<div className="font-mono text-[10px] text-muted-foreground">{d.key}</div></td>
            <td className="p-2 w-96"><input value={values[d.key] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [d.key]: e.target.value }))} className="w-full rounded-md border border-border bg-background px-2 py-1 font-mono" /></td>
            <td className="p-2 text-muted-foreground">{d.help}{d.def && <div>Default: {d.def}</div>}</td>
          </tr>))}</tbody>
      </table>
      <Button size="sm" disabled={busy} onClick={save}>Save settings</Button>
    </div>
  );
}
