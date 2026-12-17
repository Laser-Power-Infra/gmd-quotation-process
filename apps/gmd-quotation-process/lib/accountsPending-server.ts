import "server-only";

import { stockPrisma } from "@gmd/db-stock";
import { parseQty } from "@gmd/purchase/in-transit";
import { getAccNameMap } from "@/lib/accMasterLookup";
import { normalizeKey } from "@/lib/gmd_lib/execution-tracking-columns";
import { billChecks, pendingLines, type Entry, type PartyEntries } from "@/lib/accountsPending";
import { prisma } from "@/lib/prisma";

const num = (v: { toString(): string } | null) => (v === null ? 0 : Number(v.toString()));
const iso = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;

function group(names: Map<string, string>) {
  const map = new Map<string, PartyEntries>();
  const of = (accCode: string, name?: string | null) => {
    const p = map.get(accCode) ?? { accCode, party: names.get(normalizeKey(accCode)) ?? accCode, bills: [], payments: [] };
    if (name) p.party = name;
    map.set(accCode, p);
    return p;
  };
  return { map, of };
}

/** Everything the page shows. Reads the ledger copies only; an entry goes away by itself once it is adjusted in the ERP and synced. */
export async function loadAccountsPending(now = new Date()) {
  const [names, debtors, creditors, advances, sync] = await Promise.all([
    getAccNameMap(), prisma.debtor.findMany(), prisma.creditor.findMany(), prisma.creditorAdvance.findMany(),
    prisma.engineeringSync.findUnique({ where: { tabKey: "job:ledger" }, select: { syncedAt: true } }),
  ]);

  const vendors = group(names), clients = group(names);
  for (const c of creditors) vendors.of(c.accCode, c.accName).bills.push({ vrNo: c.vrNo, date: iso(c.vrDate), billNo: c.partyBillNo, amount: num(c.unAllocCr) });
  for (const a of advances) vendors.of(a.accCode).payments.push({ vrNo: a.vrNo, date: iso(a.vrDate), billNo: a.partyBillNo, amount: num(a.unAllocDr), note: a.narration || a.particular });
  for (const d of debtors) {
    const p = clients.of(d.accCode, d.accName);
    const e: Omit<Entry, "amount"> = { vrNo: d.vrNo, date: iso(d.vrDate), billNo: d.partyBillNo, note: d.particular };
    if (num(d.unAllocDr)) p.bills.push({ ...e, amount: num(d.unAllocDr) });
    if (num(d.unAllocCr)) p.payments.push({ ...e, amount: num(d.unAllocCr) });
  }

  const codes = [...vendors.map.keys()];
  const [grns, pos] = await Promise.all([
    stockPrisma.grnLine.findMany({ where: { accCode: { in: codes } } }),
    stockPrisma.purchaseOrderLine.findMany({ where: { supplierCode: { in: codes } }, select: { poNo: true, poLineNo: true, uom: true, altUom: true, rate: true, exchangeRate: true } }),
  ]);
  const lines = (m: Map<string, PartyEntries>) => [...m.values()].flatMap((p) => pendingLines(p, now)).sort((a, b) => b.amount - a.amount);
  return {
    vendors: lines(vendors.map),
    clients: lines(clients.map),
    checks: billChecks([...vendors.map.values()], grns.map((g) => ({ ...g, qty: g.qtyRecd, value: g.purValue })), pos.map((p) => ({ ...p, rate: parseQty(p.rate), exchange: parseQty(p.exchangeRate) }))),
    syncedAt: sync?.syncedAt.toISOString() ?? null,
  };
}
export type AccountsPending = Awaited<ReturnType<typeof loadAccountsPending>>;
