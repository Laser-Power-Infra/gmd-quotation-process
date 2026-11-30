import Link from "next/link";
import { getLitigationReport, type LitigationCaseRow } from "@gmd/debtors/litigation";
import { requireAccess } from "@/lib/access";
import { formatIndianNumber } from "@/lib/formatCurrency";

export const dynamic = "force-dynamic";

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const inr = (n: number) => `₹${formatIndianNumber(n, 0)}`;

function CaseTable({ rows, empty }: { rows: LitigationCaseRow[]; empty: string }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <table className="w-full border-collapse text-sm">
      <thead>
        <tr className="border-b text-left">
          {["Client", "Case no.", "Stage", "Next hearing", "Last update", "Principal", "Interest"].map((h) => (
            <th key={h} className="px-3 py-1.5 font-semibold whitespace-nowrap">{h}</th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y">
        {rows.map((r) => (
          <tr key={r.accCode}>
            <td className="px-3 py-1.5"><Link className="text-primary underline" href={`/debtors/litigation/${encodeURIComponent(r.accCode)}`}>{r.accName}</Link></td>
            <td className="px-3 py-1.5">{r.caseNo ?? "-"}</td>
            <td className="px-3 py-1.5">{r.stage ?? "-"}</td>
            <td className="px-3 py-1.5 whitespace-nowrap">{r.nextHearingDate ?? "-"}</td>
            <td className="px-3 py-1.5 whitespace-nowrap">{r.lastActivity ?? "never"}</td>
            <td className="px-3 py-1.5 text-right tabular-nums">{inr(r.principal)}</td>
            <td className="px-3 py-1.5 text-right tabular-nums">{inr(r.interest)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Litigation summary: every figure and list is aggregated in SQL (lists capped at 200). */
export default async function LitigationReportPage() {
  await requireAccess();
  const r = await getLitigationReport(ymd(new Date()));
  return (
    <main className="flex-1 min-h-0 overflow-auto bg-background p-6 flex flex-col gap-6">
      <div className="flex items-center gap-4">
        <h1 className="text-lg font-semibold">MSME litigation summary</h1>
        <Link className="text-sm text-primary underline" href="/debtors">Back to Debtors</Link>
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {[["Clients under litigation", String(r.clients)], ["Principal claimed", inr(r.principal)], ["Interest claimed", inr(r.interest)], ["Total claimed", inr(r.principal + r.interest)]].map(([l, v]) => (
          <div key={l} className="rounded-md border p-3"><div className="text-xs text-muted-foreground">{l}</div><div className="text-xl font-semibold tabular-nums">{v}</div></div>
        ))}
      </div>
      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Hearings in the next 30 days</h2>
        <CaseTable rows={r.hearings} empty="No hearing dates in the next 30 days." />
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">No mail or update in the last 30 days</h2>
        <CaseTable rows={r.stale} empty="Every open case has an entry in the last 30 days." />
      </section>
    </main>
  );
}
