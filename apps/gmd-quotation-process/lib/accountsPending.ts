/** Entries the accounts team still has to adjust in the ERP, and bill checks (pure). Loading: lib/accountsPending-server.ts. */

export interface Entry { vrNo: string | null; date: string | null; billNo: string | null; amount: number; note?: string | null }
export interface PartyEntries { accCode: string; party: string; bills: Entry[]; payments: Entry[] }
export type MatchKind = "bill" | "amount" | "balance";
export interface PendingLine {
  accCode: string; party: string; kind: MatchKind; amount: number;
  billVr: string; billNo: string; billDate: string | null;
  payVr: string; payDate: string | null; note: string;
  /** Days since both sides were in the books. */
  days: number | null;
}
export const KIND_LABEL: Record<MatchKind, string> = { bill: "Same bill no.", amount: "Same amount", balance: "Match by hand" };

/** Bill numbers are typed freely: case, spaces, slashes and leading zeros do not matter. */
export const billKey = (s: string | null | undefined) => (s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^0+/, "");
const time = (d: string | null) => (d ? Date.parse(d) : NaN);
const byDate = (a: Entry, b: Entry) => (time(a.date) || 0) - (time(b.date) || 0);
const round = (n: number) => Math.round(n * 100) / 100;
const later = (a: string | null, b: string | null) => (!a ? b : !b ? a : time(a) > time(b) ? a : b);
const daysSince = (d: string | null, now: Date) => (Number.isNaN(time(d)) ? null : Math.max(0, Math.floor((now.getTime() - time(d)) / 86_400_000)));

/**
 * Open bills against open payments of the same party. Paired first on the bill number, then on an equal amount; what is
 * left on both sides becomes one line for a person to match. The lines of a party add up to min(bills, payments).
 */
export function pendingLines(p: PartyEntries, now: Date): PendingLine[] {
  const open = (list: Entry[]) => list.filter((e) => e.amount > 0).sort(byDate).map((e) => ({ e, left: e.amount }));
  const bills = open(p.bills), pays = open(p.payments);
  const out: PendingLine[] = [];
  const pair = (kind: MatchKind, same: (b: (typeof bills)[number], a: (typeof pays)[number]) => boolean) => {
    for (const b of bills) for (const a of pays) {
      if (b.left <= 0) break;
      if (a.left <= 0 || !same(b, a)) continue;
      const amount = round(Math.min(b.left, a.left));
      b.left = round(b.left - amount); a.left = round(a.left - amount);
      out.push({ accCode: p.accCode, party: p.party, kind, amount, billVr: b.e.vrNo ?? "", billNo: b.e.billNo ?? "", billDate: b.e.date, payVr: a.e.vrNo ?? "", payDate: a.e.date, note: a.e.note ?? "", days: daysSince(later(b.e.date, a.e.date), now) });
    }
  };
  pair("bill", (b, a) => billKey(b.e.billNo) !== "" && billKey(b.e.billNo) === billKey(a.e.billNo));
  pair("amount", (b, a) => Math.abs(b.left - a.left) < 1);
  const lb = bills.filter((b) => b.left >= 1), la = pays.filter((a) => a.left >= 1);
  const sum = (l: { left: number }[]) => l.reduce((s, x) => s + x.left, 0);
  if (lb.length && la.length) {
    const names = (l: typeof lb) => l.slice(0, 4).map((x) => x.e.vrNo ?? "-").join(", ") + (l.length > 4 ? ` +${l.length - 4}` : "");
    out.push({ accCode: p.accCode, party: p.party, kind: "balance", amount: round(Math.min(sum(lb), sum(la))), billVr: names(lb), billNo: `${lb.length} open`, billDate: lb[0].e.date, payVr: names(la), payDate: la[0].e.date, note: `${la.length} open`, days: daysSince(later(lb[0].e.date, la[0].e.date), now) });
  }
  return out;
}

export interface CheckLine { accCode: string; party: string; check: string; ref: string; detail: string; amount: number }

export interface GrnIn { accCode: string | null; partyBillNo: string | null; vrNo: string; orderVrNo: string | null; orderSlNo: string | null; itemCode: string | null; qty: number | null; value: number | null }
export interface PoIn { poNo: string; poLineNo: string; uom: string | null; altUom: string | null; rate: number | null; exchange: number | null }

const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/** Supplier bill checks: paid more than billed, the same bill twice, a purchase bill without GRN, received dearer than the PO. */
export function billChecks(parties: PartyEntries[], grns: GrnIn[], pos: PoIn[]): CheckLine[] {
  const out: CheckLine[] = [];
  const billId = (acc: string | null, no: string | null) => `${acc}|${billKey(no)}`;
  const received = new Map<string, GrnIn[]>();
  for (const g of grns) if (billKey(g.partyBillNo)) received.set(billId(g.accCode, g.partyBillNo), [...(received.get(billId(g.accCode, g.partyBillNo)) ?? []), g]);
  const poLine = new Map(pos.map((p) => [`${p.poNo}|${p.poLineNo}`, p]));

  for (const p of parties) {
    const base = { accCode: p.accCode, party: p.party };
    const total = (l: Entry[]) => l.reduce((s, e) => s + Math.max(0, e.amount), 0);
    const extra = round(total(p.payments) - total(p.bills));
    if (extra >= 1) out.push({ ...base, check: "Paid, bill not booked", ref: "", detail: `Paid ${inr(total(p.payments))}, bills ${inr(total(p.bills))}`, amount: extra });

    const seen = new Map<string, Entry>();
    const billsSeen = new Set<string>();
    for (const b of p.bills) {
      if (b.amount <= 0 || !billKey(b.billNo)) continue;
      const k = `${billKey(b.billNo)}|${b.amount}`;
      const first = seen.get(k);
      if (first) out.push({ ...base, check: "Same bill booked twice", ref: b.billNo!, detail: `${first.vrNo} and ${b.vrNo}`, amount: b.amount });
      else seen.set(k, b);

      // Purchase vouchers start with P; journals and expense bills have no GRN.
      if (!/^P/i.test(b.vrNo ?? "") || billsSeen.has(billKey(b.billNo))) continue;
      billsSeen.add(billKey(b.billNo));
      const lines = received.get(billId(p.accCode, b.billNo));
      if (!grns.length) continue; // GRN list not loaded: say nothing rather than flag every bill
      if (!lines) { out.push({ ...base, check: "Purchase bill without GRN", ref: b.billNo!, detail: b.vrNo ?? "", amount: b.amount }); continue; }
      for (const g of lines) {
        const po = poLine.get(`${g.orderVrNo}|${g.orderSlNo}`);
        // Only where both are priced in the same unit; the rest cannot be compared.
        if (!po?.rate || !g.qty || !g.value || (po.altUom && po.uom !== po.altUom)) continue;
        const ordered = po.rate * (po.exchange || 1), got = g.value / g.qty;
        if (got > ordered * 1.02) out.push({ ...base, check: "Received above PO rate", ref: b.billNo!, detail: `${g.vrNo} / ${po.poNo}, ${g.itemCode ?? ""}: ${inr(got)} against PO ${inr(ordered)}`, amount: round((got - ordered) * g.qty) });
      }
    }
  }
  return out.sort((a, b) => b.amount - a.amount);
}
