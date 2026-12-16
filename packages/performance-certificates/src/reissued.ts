// January to March 2023 invoices stand twice in Puja's sheets: the old number (143/2022-23 ...) and the ERP number
// (GD22Y-00001 ...). The module keeps only the GD22Y line (Puja, 16 Dec 2026).

export interface InvoiceLine { invoiceNo: string; date: string; qty: number; value: number }

const OLD = /^\d+\/2022-23$/;
const ERP = /^GD22Y-\d+$/;
const ROUNDING = 15; // rupees per invoice: the ERP rounds each line, and merges some lines of one item

/** Old number -> ERP number, paired on date, total quantity and total value; equal invoices of one day pair in number order. */
export function pairReissued(lines: InvoiceLine[]): { pairs: Map<string, string>; unpaired: string[] } {
  const totals = new Map<string, InvoiceLine>();
  for (const l of lines) {
    if (!OLD.test(l.invoiceNo) && !ERP.test(l.invoiceNo)) continue;
    const t = totals.get(l.invoiceNo);
    totals.set(l.invoiceNo, t ? { ...t, qty: t.qty + l.qty, value: t.value + l.value } : { ...l });
  }
  const all = [...totals.values()].sort((a, b) => a.invoiceNo.localeCompare(b.invoiceNo, "en", { numeric: true }));
  const pairs = new Map<string, string>(), unpaired: string[] = [];
  for (const n of all.filter((t) => ERP.test(t.invoiceNo))) {
    const o = all.find((t) => OLD.test(t.invoiceNo) && !pairs.has(t.invoiceNo) && t.date === n.date && Math.abs(t.qty - n.qty) < 0.001 && Math.abs(t.value - n.value) <= ROUNDING);
    if (o) pairs.set(o.invoiceNo, n.invoiceNo);
    else unpaired.push(n.invoiceNo);
  }
  return { pairs, unpaired };
}
