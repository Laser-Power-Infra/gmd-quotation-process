// Pure data builders for the Performance Certificate letter / certificate templates (no database, no puppeteer).

export interface PcOrderLike {
  party: string; partyOrderNo: string | null; orderDateText: string | null; invoiceNos: string | null;
  firstSupply: Date | null; lastSupply: Date | null; periodEnd: Date | null; termMonths: number | null;
  project: string | null; utility: string | null; consignee: string | null; deliveryDestination: string | null; letterRef: string | null;
}
export interface PcItemLike {
  item: string; size: string | null; pressureRating: string | null; qty: { toString(): string } | number | null; uom: string | null; invoiceNos: string | null; supplyDate: Date | null;
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** dd-MMM-yyyy of a DB date (stored as UTC midnight); "" when none. */
export const fmtDay = (d: Date | null | undefined) => (d ? `${String(d.getUTCDate()).padStart(2, "0")}-${MON[d.getUTCMonth()]}-${d.getUTCFullYear()}` : "");
/** Today in India as yyyy-mm-dd. */
export const todayIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const todayText = () => fmtDay(new Date(`${todayIso()}T00:00:00Z`));
const t = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v).trim());

/** File-safe name: unsafe characters become "_", at most 120 characters. */
export const safeFileName = (kind: "Letter" | "Certificate", party: string, po: string | null) =>
  `PC_${kind}_${t(party)}_${t(po)}`.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/_+/g, "_").replace(/_+$/, "").slice(0, 116) + ".pdf";

const rows = (items: PcItemLike[]) =>
  items.map((i, n) => ({ sl: n + 1, item: t(i.item), size: t(i.size), rating: t(i.pressureRating), qty: t(i.qty == null ? null : String(i.qty)), uom: t(i.uom), invoiceNos: t(i.invoiceNos), supplyDate: fmtDay(i.supplyDate) }));

const common = (o: PcOrderLike, items: PcItemLike[]) => ({
  party: t(o.party), po: t(o.partyOrderNo), orderDate: t(o.orderDateText), invoiceNos: t(o.invoiceNos),
  firstSupply: fmtDay(o.firstSupply), lastSupply: fmtDay(o.lastSupply), forProject: t(o.project) || t(o.utility),
  items: rows(items),
});

export function pcLetterData(o: PcOrderLike, items: PcItemLike[], logoDataUrl = "") {
  return {
    ...common(o, items), logoDataUrl, ref: t(o.letterRef), date: todayText(), consignee: t(o.consignee), destination: t(o.deliveryDestination),
    termMonths: t(o.termMonths), periodEnd: fmtDay(o.periodEnd),
  };
}

export const pcCertificateData = (o: PcOrderLike, items: PcItemLike[]) => common(o, items);
