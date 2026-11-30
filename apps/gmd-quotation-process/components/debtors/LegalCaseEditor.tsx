"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { addTrailEntryAction, saveCaseInvoicesAction, saveLegalCaseAction } from "@/app/actions/partyLegalCase";
import type { LegalCaseDetail } from "@/app/actions/partyLegalCase";
import { LEGAL_STAGES, LEGAL_STATUSES } from "@/lib/legalStatus";
import type { LegalCaseView } from "@/lib/legalStatus";
import { TRAIL_LABELS, TRAIL_TYPES } from "@/lib/legalCase";

const BLANK: LegalCaseView = { status: null, stage: null, forum: null, caseNo: null, filingDate: null, nextHearingDate: null, advocate: null, claimAmount: null, interestClaimed: null, provisionPct: null, provisionAmount: null, documentLink: null, lastUpdate: null };
const FIELDS: [keyof LegalCaseView, string, "text" | "date" | "number"][] = [
  ["caseNo", "MSEFC reference / case no.", "text"], ["forum", "Forum", "text"], ["filingDate", "Filing date", "date"], ["nextHearingDate", "Next hearing date", "date"],
  ["advocate", "Counsel", "text"], ["claimAmount", "Claim amount", "number"], ["interestClaimed", "Interest claimed", "number"],
  ["provisionPct", "Provision %", "number"], ["provisionAmount", "Provision amount", "number"], ["documentLink", "Attachments folder link (application, notices, orders, award)", "text"], ["lastUpdate", "Latest update", "text"],
];
const INPUT = "w-full rounded border bg-background px-2 py-1 text-sm";

export default function LegalCaseEditor({ accCode, accName, detail, openBills }: { accCode: string; accName: string; detail: LegalCaseDetail; openBills: string[] }) {
  const router = useRouter();
  const [c, setC] = useState<LegalCaseView>(detail.case ?? { ...BLANK, status: "None" });
  const [inv, setInv] = useState(detail.invoices.length ? detail.invoices : [{ vrNo: "", principalClaimed: "" }]);
  const [entry, setEntry] = useState({ entryType: "notice", entryDate: new Date().toISOString().slice(0, 10), note: "", link: "" });
  const [msg, setMsg] = useState<string | null>(null);
  const run = async (fn: () => Promise<{ success: boolean; error?: string }>, ok: string) => {
    const r = await fn();
    setMsg(r.success ? ok : (r.error ?? "Failed."));
    if (r.success) router.refresh();
    return r.success;
  };

  return (
    <main className="flex-1 min-h-0 overflow-auto bg-background p-6 flex flex-col gap-6 max-w-4xl">
      <div className="flex items-center gap-4">
        <h1 className="text-lg font-semibold">Legal case: {accName}</h1>
        <Link className="text-sm text-primary underline" href="/debtors/litigation">Litigation summary</Link>
      </div>
      {msg && <p className="text-sm" role="status">{msg}</p>}

      <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="text-sm">Status (anything except None / Closed marks the client &ldquo;Under MSME litigation&rdquo;)
          <select className={INPUT} value={c.status ?? ""} onChange={(e) => setC({ ...c, status: e.target.value || null })}>
            <option value="" />{LEGAL_STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label className="text-sm">Stage
          <select className={INPUT} value={c.stage ?? ""} onChange={(e) => setC({ ...c, stage: e.target.value || null })}>
            <option value="" />{LEGAL_STAGES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        {FIELDS.map(([k, label, kind]) => (
          <label key={k} className="text-sm">{label}
            <input className={INPUT} type={kind === "date" ? "date" : "text"} inputMode={kind === "number" ? "decimal" : undefined} value={c[k] ?? ""} onChange={(e) => setC({ ...c, [k]: e.target.value || null })} />
          </label>
        ))}
        <div><button type="button" className="rounded border px-3 py-1 text-sm" onClick={() => run(() => saveLegalCaseAction({ ledger: "debtor", accCode, ...c }), "Case saved.")}>Save case</button></div>
      </section>

      {detail.caseId && (
        <>
          <section className="flex flex-col gap-2">
            <h2 className="font-semibold">Invoices covered (blank = the whole client)</h2>
            <datalist id="open-bills">{openBills.map((b) => <option key={b} value={b} />)}</datalist>
            {inv.map((r, i) => (
              <div key={i} className="flex gap-2">
                <input className={INPUT} list="open-bills" placeholder="Invoice no" value={r.vrNo} onChange={(e) => setInv(inv.map((x, j) => (j === i ? { ...x, vrNo: e.target.value } : x)))} />
                <input className={INPUT} inputMode="decimal" placeholder="Principal claimed" value={r.principalClaimed} onChange={(e) => setInv(inv.map((x, j) => (j === i ? { ...x, principalClaimed: e.target.value } : x)))} />
                <button type="button" className="px-2 text-sm" aria-label="Remove invoice" onClick={() => setInv(inv.filter((_, j) => j !== i))}>x</button>
              </div>
            ))}
            <div className="flex gap-2">
              <button type="button" className="rounded border px-3 py-1 text-sm" onClick={() => setInv([...inv, { vrNo: "", principalClaimed: "" }])}>Add invoice</button>
              <button type="button" className="rounded border px-3 py-1 text-sm" onClick={() => run(() => saveCaseInvoicesAction(detail.caseId!, inv), "Invoices saved.")}>Save invoices</button>
            </div>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="font-semibold">Trail</h2>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-5">
              <select className={INPUT} value={entry.entryType} onChange={(e) => setEntry({ ...entry, entryType: e.target.value })}>{TRAIL_TYPES.map((t) => <option key={t} value={t}>{TRAIL_LABELS[t]}</option>)}</select>
              <input className={INPUT} type="date" value={entry.entryDate} onChange={(e) => setEntry({ ...entry, entryDate: e.target.value })} />
              <input className={INPUT} placeholder="What happened" value={entry.note} onChange={(e) => setEntry({ ...entry, note: e.target.value })} />
              <input className={INPUT} placeholder="Attachment / mail thread link" value={entry.link} onChange={(e) => setEntry({ ...entry, link: e.target.value })} />
              <button type="button" className="rounded border px-3 py-1 text-sm" onClick={async () => { if (await run(() => addTrailEntryAction({ caseId: detail.caseId!, ...entry }), "Entry added.")) setEntry({ ...entry, note: "", link: "" }); }}>Add entry</button>
            </div>
            <table className="border-collapse text-sm">
              <thead><tr className="border-b text-left">{["Date", "Type", "Entry", "Entered by", "Link"].map((h) => <th key={h} className="px-3 py-1.5 font-semibold">{h}</th>)}</tr></thead>
              <tbody className="divide-y">
                {detail.trail.map((t) => (
                  <tr key={t.id}>
                    <td className="px-3 py-1.5 whitespace-nowrap">{t.at.slice(0, 10)}</td>
                    <td className="px-3 py-1.5">{t.type ? TRAIL_LABELS[t.type as keyof typeof TRAIL_LABELS] ?? t.type : "Change"}</td>
                    <td className="px-3 py-1.5">{t.note ?? ""}</td>
                    <td className="px-3 py-1.5">{t.by ?? "-"}</td>
                    <td className="px-3 py-1.5">{t.link ? <a className="text-primary underline" href={t.link} target="_blank" rel="noreferrer">Open</a> : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </main>
  );
}
