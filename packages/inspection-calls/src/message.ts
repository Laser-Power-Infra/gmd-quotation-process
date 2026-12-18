// The WhatsApp text: one message per person per day, grouped by contract. Pure.
// Never mention suppliers, China or imports: only contract, item, basis, window and status go in.

export interface MessageItem {
  contractNo: string;
  party: string;
  poNo: string | null;
  project: string | null;
  item: string;
  qty: number | null;
  /** "Lot 1 of 4"; blank when unknown. */
  lotText: string;
  basis: string;
  windowStart: string | null;
  windowEnd: string | null;
  status: string; // Due today | Prepare call | Raise call now | Reminder | Escalated: ...
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dm = (d: string) => `${d.slice(8, 10)} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
export const niceDate = (d: string) => `${dm(d)} ${d.slice(0, 4)}`;

export function windowText(start: string | null, end: string | null): string {
  if (start && end) return start.slice(0, 7) === end.slice(0, 7) ? `${start.slice(8, 10)}–${dm(end)}` : `${dm(start)} – ${dm(end)}`;
  if (start) return `from ${dm(start)}`;
  return "now";
}

export function buildMessage(items: MessageItem[], link: string, test = false, title = "GMD – Inspection call due"): string {
  const byContract = new Map<string, MessageItem[]>();
  for (const it of items) byContract.set(it.contractNo, [...(byContract.get(it.contractNo) ?? []), it]);
  const out = [`${test ? "[TEST] " : ""}${title}`];
  for (const [contractNo, rows] of byContract) {
    const f = rows[0];
    const po = f.poNo ? ` | PO ${f.poNo}${f.project ? ` (${f.project})` : ""}` : "";
    out.push("", `Contract: ${contractNo} | ${f.party}${po}`);
    for (const r of rows) {
      const qty = r.qty === null ? "" : ` – Offerable ${r.qty} nos${r.lotText ? ` (${r.lotText})` : ""}`;
      out.push(`Item: ${r.item}${qty}`, `Basis: ${r.basis}`, `Call window: ${windowText(r.windowStart, r.windowEnd)} | Status: ${r.status}`);
    }
  }
  out.push("", `Open in app: ${link}`);
  return out.join("\n");
}
