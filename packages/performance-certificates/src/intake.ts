import { hasPo, isSkippedParty, keyOf, parseSheetDate, parseTermMonths, periodEnd } from "./rules";

// New-order intake: SupplyHistoryItem rows (all text) grouped by party + PO become PcOrder rows, with the same key
// and term/period derivation as the tracker import.

export interface SupplyRow {
  partyName: string | null;
  partyOrderNo: string | null;
  partyDate: string | null;
  invoiceNo: string;
  date: string | null;
  itemName: string;
  erpContractNo: string | null;
  state: string | null;
  utility: string | null;
  consigneeName: string | null;
  deliveryDestination: string | null;
  asPerOrderWarrantyPeriod: string | null;
  bgNo: string | null;
}

const blank = (v: string | null | undefined) => !v || /^[-—–\s]*$/.test(v);
const first = (rows: SupplyRow[], f: keyof SupplyRow) => rows.map((r) => r[f]?.trim()).find((v) => !blank(v)) ?? null;
const uniq = (xs: (string | null)[]) => [...new Set(xs.map((x) => x?.trim()).filter((x): x is string => !blank(x)))];
const toDate = (d: string | null) => (d ? new Date(d) : null);

/** One create-payload per party + PO (or party + invoices when the PO is blank) that is not in `existingKeys`. */
export function newOrders(rows: SupplyRow[], existingKeys: Set<string>, skipList: string[]) {
  const groups = new Map<string, SupplyRow[]>();
  for (const r of rows) {
    const party = r.partyName?.trim();
    if (!party) continue;
    const po = blank(r.partyOrderNo) ? null : r.partyOrderNo;
    // an order with no PO is told apart by its invoice numbers, so the key waits for the whole group
    const g = po ? keyOf(party, po, null) : `${party}|NOPO`;
    groups.set(g, [...(groups.get(g) ?? []), r]);
  }
  const out = [];
  for (const g of groups.values()) {
    const party = g[0].partyName!.trim();
    const po = blank(g[0].partyOrderNo) ? null : first(g, "partyOrderNo");
    const invoices = uniq(g.map((r) => r.invoiceNo)).join(", ");
    const sourceKey = keyOf(party, po, invoices);
    if (existingKeys.has(sourceKey)) continue;
    existingKeys.add(sourceKey);
    const dates = g.map((r) => parseSheetDate(r.date)).filter((d): d is string => !!d).sort();
    const lastSupply = dates.at(-1) ?? null;
    const warrantyText = first(g, "asPerOrderWarrantyPeriod");
    const term = parseTermMonths(warrantyText);
    out.push({
      sourceKey, party, partyOrderNo: po, orderDateText: first(g, "partyDate"), erpContractNo: first(g, "erpContractNo"), invoiceNos: invoices || null,
      firstSupply: toDate(dates[0] ?? null), lastSupply: toDate(lastSupply), itemsSupplied: uniq(g.map((r) => r.itemName)).join(", ") || null,
      state: first(g, "state"), utility: first(g, "utility"), consignee: first(g, "consigneeName"), deliveryDestination: first(g, "deliveryDestination"),
      warrantyText, termMonths: term.months, termSource: term.source, periodEnd: term.months && lastSupply ? toDate(periodEnd(lastSupply, term.months)) : null,
      skip: isSkippedParty(party, skipList), status: "Pending", bgNo: hasPo(po) ? first(g, "bgNo") : null, updatedBy: "pc-reminders job",
    });
  }
  return out;
}
