"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import GMDUpdateHeader from "@gmd/dashboard/components/GMDUpdateHeader";
import { Button } from "@gmd/ui/components/button";
import { Input } from "@gmd/ui/components/input";
import { downloadCsv, toCsv } from "@gmd/ui/lib/csv";
import { formatIndianNumber } from "@gmd/ui/lib/format";
import { syncLedgerAction } from "@/app/actions/ledgerSync";
import { KIND_LABEL, type CheckLine, type PendingLine } from "@/lib/accountsPending";
import type { AccountsPending } from "@/lib/accountsPending-server";
import { loadAccountsPendingAction } from "./actions";

const TABS = { vendors: "Vendors", clients: "Clients", checks: "Bill checks" } as const;
type Tab = keyof typeof TABS;
const HELP: Record<Tab, string> = {
  vendors: "Payment and bill are both open in the ERP. Adjust them against each other there; the line goes away after the next sync.",
  clients: "Receipt and invoice are both open in the ERP. Adjust them against each other there; the line goes away after the next sync.",
  checks: "Bills and payments to look at before anything more is paid.",
};
const money = (n: number) => formatIndianNumber(Math.round(n));
const day = (d: string | null) => (d ? d.split("-").reverse().join("-") : "");
const PENDING_HEAD = ["Party", "Pending (₹)", "Days", "Bill voucher", "Bill no.", "Bill date", "Payment voucher", "Payment date", "Match", "Payment note"];
const CHECK_HEAD = ["Party", "Check", "Amount (₹)", "Bill no.", "Detail"];
const pendingCells = (l: PendingLine) => [l.party, money(l.amount), l.days ?? "", l.billVr, l.billNo, day(l.billDate), l.payVr, day(l.payDate), KIND_LABEL[l.kind], l.note];
const checkCells = (l: CheckLine) => [l.party, l.check, money(l.amount), l.ref, l.detail];

export default function Page() {
  const [data, setData] = useState<AccountsPending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [tab, setTab] = useState<Tab>("vendors");
  const [search, setSearch] = useState("");

  const load = useCallback(() => loadAccountsPendingAction().then((r) => { if (r.success) { setData(r.data); setError(null); } else setError(r.error); }), []);
  useEffect(() => { void load(); }, [load]);
  const sync = async () => {
    setSyncing(true);
    const r = await syncLedgerAction();
    if (r.success) await load(); else setError(r.error);
    setSyncing(false);
  };

  const head = tab === "checks" ? CHECK_HEAD : PENDING_HEAD;
  const { rows, total, parties } = useMemo(() => {
    const q = search.trim().toLowerCase();
    const all = data ? (data[tab] as (PendingLine | CheckLine)[]) : [];
    const kept = all.map((l) => ({ l, cells: "kind" in l ? pendingCells(l) : checkCells(l) })).filter((r) => !q || r.cells.join(" ").toLowerCase().includes(q));
    return { rows: kept.map((r) => r.cells), total: kept.reduce((s, r) => s + r.l.amount, 0), parties: new Set(kept.map((r) => r.l.accCode)).size };
  }, [data, tab, search]);
  const right = (h: string) => /₹|Days/.test(h);

  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background">
      <GMDUpdateHeader title="ADJUSTMENT ENTRIES PENDING" totalRows={data ? data.vendors.length + data.clients.length : 0} syncedAt={data ? data.syncedAt : undefined} onSync={sync} syncing={syncing} warnIfStale />
      {error && <p className="px-6 py-3 text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap items-center gap-2 px-6 py-3">
        {(Object.keys(TABS) as Tab[]).map((t) => (
          <Button key={t} size="sm" variant={tab === t ? "default" : "outline"} aria-pressed={tab === t} onClick={() => setTab(t)}>{TABS[t]}{data ? ` (${data[t].length})` : ""}</Button>
        ))}
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search party, voucher or bill no." aria-label="Search" className="ml-auto w-72" />
        <Button size="sm" variant="outline" disabled={!rows.length} onClick={() => downloadCsv(`${tab === "checks" ? "bill-checks" : `adjustment-pending-${tab}`}.csv`, toCsv(head, rows))}>Export</Button>
      </div>
      <p className="px-6 pb-3 text-sm text-muted-foreground">
        {data && tab !== "checks" && <span className="font-medium text-foreground">₹{money(total)} pending, {parties} parties. </span>}{HELP[tab]}
      </p>
      <div className="min-h-0 flex-1 overflow-auto px-6 pb-6">
        {!data && !error && <p className="text-sm text-muted-foreground">Loading...</p>}
        {data && !rows.length && <p className="text-sm text-muted-foreground">Nothing pending.</p>}
        {rows.length > 0 && (
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-background">
              <tr>{head.map((h) => <th key={h} className={`whitespace-nowrap border-b px-3 py-2 font-medium ${right(h) ? "text-right" : "text-left"}`}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-b align-top">
                  {r.map((c, j) => <td key={j} className={`px-3 py-2 ${right(head[j]) ? "whitespace-nowrap text-right tabular-nums" : ""}`}>{c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </main>
  );
}
