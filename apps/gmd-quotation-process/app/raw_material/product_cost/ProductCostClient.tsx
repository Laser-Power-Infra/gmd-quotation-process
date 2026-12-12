"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import type { ApplyResult } from "@/lib/productCost/run";
import type { SettingDef } from "@/lib/productCost/settings";
import { applyDryRun, getSettings, listRuns, loadRows, startDryRun, updateSettings, type RowFilter, type RowsPage, type RunHead } from "./actions";

const money = (n: number | null) => (n == null ? "–" : `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`);
const when = (s: string | null) => (s ? new Date(s).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "–");
const FILTERS: { key: RowFilter; label: string }[] = [
  { key: "CHANGE", label: "Will change" }, { key: "FLAGGED", label: "Flagged" }, { key: "NO_RATE", label: "No rate" }, { key: "KEPT", label: "Kept (not in scope)" }, { key: "ALL", label: "All" },
];
const STATUS: Record<string, string> = { CHANGE: "bg-blue-50 text-blue-700", KEPT: "bg-gray-100 text-gray-600", NO_RATE: "bg-amber-50 text-amber-700" };

export default function ProductCostClient({ initialRunId }: { initialRunId: string | null }) {
  const [runId, setRunId] = useState<string | null>(initialRunId);
  const [filter, setFilter] = useState<RowFilter>("CHANGE");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [data, setData] = useState<RowsPage | null>(null);
  const [runs, setRuns] = useState<RunHead[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [applied, setApplied] = useState<ApplyResult | null>(null);
  const [tab, setTab] = useState<"run" | "settings" | "history">("run");
  const [busy, start] = useTransition();

  const refresh = useCallback(() => {
    start(async () => {
      const [r, h] = await Promise.all([loadRows(runId, filter, q, page), listRuns()]);
      if (r.success) setData(r.data); else setMsg({ kind: "err", text: r.error });
      if (h.success) setRuns(h.data);
    });
  }, [runId, filter, q, page]);
  useEffect(() => { refresh(); }, [refresh]);

  const dryRun = () => start(async () => {
    setMsg({ kind: "ok", text: "Dry run running – reading CONSOLIDATED_VALVES, Tina's list and the actuator master…" });
    const r = await startDryRun();
    if (!r.success) return setMsg({ kind: "err", text: r.error });
    setApplied(null); setPicked(new Set()); setPage(0); setFilter("CHANGE"); setRunId(r.data.runId);
    setMsg({ kind: "ok", text: "Dry run finished. Nothing was changed – check the list, then Apply." });
  });

  const apply = () => {
    if (!data) return;
    const codes = picked.size ? [...picked] : null;
    const n = codes ? codes.length : data.counts.CHANGE;
    if (!window.confirm(`Write ${n} cost change(s) to the Raw Material page${data.writeBacks ? ` and up to ${data.writeBacks} RM code(s) into CONSOLIDATED_VALVES column U` : ""}?`)) return;
    start(async () => {
      const r = await applyDryRun(data.head.id, codes);
      if (!r.success) return setMsg({ kind: "err", text: r.error });
      setApplied(r.data);
      setMsg({ kind: r.data.sheetError ? "err" : "ok", text: `Applied: ${r.data.written} cost(s) written, ${r.data.skipped.length} skipped, ${r.data.writeBacks} RM code(s) written to the sheet.${r.data.sheetError ? ` ${r.data.sheetError}` : ""}` });
      refresh();
    });
  };

  const head = data?.head;
  const s = head?.summary as Record<string, number | string[]> | null | undefined;
  const maxAge = data?.maxAgeHours ?? 24;
  const stale = head?.ageHours != null && head.ageHours > maxAge;
  const canApply = !!head && head.mode === "DRY" && !head.appliedAt && !head.error && (data?.counts.CHANGE ?? 0) > 0;

  return (
    <div className="p-4 space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-lg font-semibold">Product cost update</h1>
        <span className="text-gray-500">CONSOLIDATED_VALVES + Tina&apos;s rate list → Raw Material COST / USD COST</span>
        <div className="ml-auto flex gap-2">
          {(["run", "settings", "history"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`px-3 py-1 rounded border ${tab === t ? "bg-gray-900 text-white" : "bg-white"}`}>{t === "run" ? "Dry run" : t === "settings" ? "Settings" : "History"}</button>
          ))}
        </div>
      </div>

      {msg && <div className={`rounded px-3 py-2 ${msg.kind === "ok" ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}>{msg.text}</div>}

      {tab === "settings" && <SettingsForm onSaved={(t) => setMsg({ kind: "ok", text: t })} onError={(t) => setMsg({ kind: "err", text: t })} />}

      {tab === "history" && (
        <table className="w-full border text-xs">
          <thead className="bg-gray-50"><tr><th className="p-1 text-left">When</th><th className="p-1 text-left">Run</th><th className="p-1 text-left">By</th><th className="p-1 text-left">Result</th><th /></tr></thead>
          <tbody>{runs.map((r) => (
            <tr key={r.id} className="border-t">
              <td className="p-1">{when(r.startedAt)}</td>
              <td className="p-1">{r.mode === "DRY" ? `Dry run (${r.trigger.toLowerCase()})` : "Apply"}</td>
              <td className="p-1">{r.by}</td>
              <td className="p-1">{r.error ? <span className="text-red-700">{r.error}</span> : r.mode === "DRY"
                ? `${r.summary?.changes ?? 0} changes · ${r.summary?.flagged ?? 0} flagged${r.appliedAt ? ` · applied ${when(r.appliedAt)} by ${r.appliedBy}` : ""}`
                : `${r.summary?.written ?? 0} written · ${Array.isArray(r.summary?.skipped) ? (r.summary!.skipped as unknown[]).length : 0} skipped · ${r.summary?.writeBacks ?? 0} RM codes to sheet`}</td>
              <td className="p-1">{r.mode === "DRY" && !r.error && <button className="underline" onClick={() => { setRunId(r.id); setPage(0); setTab("run"); }}>Open</button>}</td>
            </tr>))}</tbody>
        </table>
      )}

      {tab === "run" && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button disabled={busy} onClick={dryRun} className="px-3 py-1.5 rounded bg-gray-900 text-white disabled:opacity-50">Run dry run</button>
            <button disabled={busy || !canApply || stale} onClick={apply} className="px-3 py-1.5 rounded bg-blue-600 text-white disabled:opacity-40">
              Apply {picked.size ? `${picked.size} ticked` : `all ${data?.counts.CHANGE ?? 0}`} change(s)
            </button>
            {busy && <span className="text-gray-500">Working…</span>}
            {head && (
              <span className="text-gray-600">
                {head.trigger === "NIGHTLY" ? "Nightly" : "Manual"} dry run {when(head.finishedAt)} by {head.by}
                {head.appliedAt && <b className="text-green-700"> · applied {when(head.appliedAt)} by {head.appliedBy}</b>}
                {stale && !head.appliedAt && <b className="text-amber-700"> · older than {maxAge} h – run a new dry run to apply</b>}
              </span>
            )}
          </div>

          {!data && !busy && <p className="text-gray-500">No dry run yet. Click “Run dry run”: nothing is changed until you Apply.</p>}

          {head?.error && <div className="rounded bg-red-50 px-3 py-2 text-red-800">Dry run failed: {head.error}</div>}

          {s && (
            <div className="flex flex-wrap gap-2 text-xs">
              {[["Quotes read", s.quotesRead], ["Quotes used", s.quotesUsed], ["Excluded suppliers", s.excluded], ["Same cost", s.unchanged], ["RM codes for col U", s.writeBacks], ["Sheet rows not used", s.issues]].map(([l, v]) => (
                <span key={String(l)} className="rounded border px-2 py-1">{l}: <b>{String(v ?? 0)}</b></span>
              ))}
              {Array.isArray(s.settingsNote) && <span className="rounded border px-2 py-1 text-gray-600">{(s.settingsNote as string[]).join(" · ")}</span>}
            </div>
          )}

          {applied && applied.skipped.length > 0 && (
            <details className="rounded border p-2"><summary>{applied.skipped.length} skipped on Apply</summary>
              <ul className="mt-1 list-disc pl-5 text-xs">{applied.skipped.map((x) => <li key={x.code}>{x.code}: {x.reason}</li>)}</ul></details>
          )}

          {data && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {FILTERS.map((f) => (
                  <button key={f.key} onClick={() => { setFilter(f.key); setPage(0); }} className={`px-2 py-1 rounded-full border text-xs ${filter === f.key ? "bg-gray-900 text-white" : "bg-white"}`}>
                    {f.label} ({data.counts[f.key]})
                  </button>
                ))}
                <input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search code, item, flag…" className="ml-auto rounded border px-2 py-1 text-xs w-64" />
              </div>

              <div className="overflow-auto border rounded">
                <table className="w-full text-xs">
                  <thead className="bg-gray-50 sticky top-0">
                    <tr>
                      <th className="p-1 w-6" />
                      <th className="p-1 text-left">RM code</th><th className="p-1 text-left">Item</th>
                      <th className="p-1 text-right">Old cost</th><th className="p-1 text-right">New cost</th>
                      <th className="p-1 text-right">Old USD</th><th className="p-1 text-right">New USD</th>
                      <th className="p-1 text-left">Status</th><th className="p-1 text-left">Basis</th><th className="p-1 text-left">Flags</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r) => (
                      <tr key={r.code} className="border-t align-top">
                        <td className="p-1">{r.status === "CHANGE" && !head?.appliedAt && (
                          <input type="checkbox" checked={picked.has(r.code)} onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(r.code); else n.delete(r.code); return n; })} />
                        )}</td>
                        <td className="p-1 font-mono">{r.code}</td>
                        <td className="p-1 max-w-[260px]">{r.name}</td>
                        <td className="p-1 text-right">{money(r.oldCost)}</td>
                        <td className={`p-1 text-right font-semibold ${r.newCost != null && r.oldCost != null && r.newCost > r.oldCost ? "text-red-700" : ""}`}>{money(r.newCost)}</td>
                        <td className="p-1 text-right">{r.oldUsd ?? "–"}</td>
                        <td className="p-1 text-right">{r.newUsd ?? "–"}</td>
                        <td className="p-1"><span className={`rounded px-1.5 py-0.5 ${STATUS[r.status]}`}>{r.status === "CHANGE" ? "Will change" : r.status === "KEPT" ? "Kept" : "No rate"}</span>{r.reason && <div className="text-gray-500">{r.reason}</div>}</td>
                        <td className="p-1 max-w-[340px] text-gray-600">{r.basis}</td>
                        <td className="p-1 max-w-[340px]">{r.flags.map((f, i) => <div key={i} className="text-amber-800">⚑ {f}</div>)}</td>
                      </tr>
                    ))}
                    {!data.rows.length && <tr><td colSpan={10} className="p-3 text-center text-gray-500">Nothing in this list.</td></tr>}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <button disabled={page === 0} onClick={() => setPage(page - 1)} className="px-2 py-1 border rounded disabled:opacity-40">‹ Prev</button>
                <span>{data.total ? `${page * data.pageSize + 1}–${Math.min((page + 1) * data.pageSize, data.total)} of ${data.total}` : "0"}</span>
                <button disabled={(page + 1) * data.pageSize >= data.total} onClick={() => setPage(page + 1)} className="px-2 py-1 border rounded disabled:opacity-40">Next ›</button>
              </div>

              {data.issues.length > 0 && (
                <details className="rounded border p-2">
                  <summary>{data.issues.length} sheet rows not used (why)</summary>
                  <ul className="mt-1 max-h-80 overflow-auto list-disc pl-5 text-xs">
                    {data.issues.map((i, k) => <li key={k}>{i.source === "CV" ? "CONSOLIDATED_VALVES" : i.source === "TINA" ? "Tina's list" : i.source}{i.row ? ` row ${i.row}` : ""}: {i.reason}</li>)}
                  </ul>
                </details>
              )}
            </>
          )}
        </>
      )}
    </div>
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
      <table className="w-full text-xs border">
        <tbody>{defs.map((d) => (
          <tr key={d.key} className="border-t align-top">
            <td className="p-1.5 w-72 font-medium">{d.label}<div className="font-mono text-[10px] text-gray-400">{d.key}</div></td>
            <td className="p-1.5 w-96"><input value={values[d.key] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [d.key]: e.target.value }))} className="w-full rounded border px-2 py-1 font-mono" /></td>
            <td className="p-1.5 text-gray-500">{d.help}{d.def && <div className="text-gray-400">Default: {d.def}</div>}</td>
          </tr>))}</tbody>
      </table>
      <button disabled={busy} onClick={save} className="px-3 py-1.5 rounded bg-gray-900 text-white disabled:opacity-50">Save settings</button>
    </div>
  );
}
