/** Pure joins/helpers for the Debtors dashboard: bill info, BG exposure, follow-ups, CSV. */
import { followUpKey } from "./ledgerFollowUp";

export type ContractRef = { no: string; date: string | null; poRef: string | null; poDate: string | null };
export type BillInfo = {
  orderNo: string | null; // MC no(s): SALE BILL ORDER_VRNO, else "Order No-" in the DEBTORS particular
  mcNos: string[];
  contracts: ContractRef[]; // MC -> ERP contract (MC tab / SALE CONTRACT "MC NO") -> date, PO ref, PO date
  poRef: string | null; // the contract's PARTYREFNO; the invoice's own when no contract is found
  poMismatch: boolean; // invoice PARTYREFNO is not among the contract PO refs
  items: string | null;
  orderCopy: string | null;
  invoice: string | null;
  inspectionReport: string | null;
  driveLink: string | null;
};
export type BgRow = { beneficiaryName: string | null; bgAmt: number | null; cancelledStatus: string | null };
export type FollowUp = {
  owner: string | null;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  lastFollowUp: string | null; // yyyy-mm-dd
  promisedDate: string | null; // yyyy-mm-dd
  promisedAmount: string | null;
  status: string | null;
  remarks: string | null;
  creditDays: string | null; // agreed days, blank = no written agreement
  clientType: string | null;
  udyamOnInvoice: string | null;
  nextActionDate: string | null; // yyyy-mm-dd
  samadhaanNo: string | null;
  samadhaanStatus: string | null;
};
export const EMPTY_FOLLOW_UP: FollowUp = { owner: null, contactName: null, contactPhone: null, contactEmail: null, lastFollowUp: null, promisedDate: null, promisedAmount: null, status: null, remarks: null, creditDays: null, clientType: null, udyamOnInvoice: null, nextActionDate: null, samadhaanNo: null, samadhaanStatus: null };

type SaleBillIn = { vrNo: string; orderVrNo: string | null; partyRefNo: string | null; itemCode: string | null; qtyIssued?: string | null };
export type BillLinks = {
  particulars?: { vrNo: string | null; particular: string | null }[]; // fallback MC source
  mcContracts?: { mcNo: string; contractNo: string | null }[]; // MC tab (McRegisterLine)
  contracts?: { vrNo: string; vrDate: string | null; partyRefNo: string | null; partyRefDate: string | null; mcNo: string | null }[]; // SaleContract
  itemNames?: Record<string, string>; // upper-cased item code -> name
};
type SaleRegIn = { invoiceNo: string; itemName: string | null; orderCopy: string | null; invoice: string | null; inspectionReport: string | null; driveLink: string | null };

const key = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toUpperCase();

/** One entry per VRNO / INVOICE NO. A sale bill can span several item rows: items are joined, first non-blank link wins. */
export function buildBillInfo(bills: SaleBillIn[], regs: SaleRegIn[], links: BillLinks = {}): Record<string, BillInfo> {
  const out: Record<string, BillInfo> = {};
  const get = (k: string) =>
    (out[k] ??= { orderNo: null, mcNos: [], contracts: [], poRef: null, poMismatch: false, items: null, orderCopy: null, invoice: null, inspectionReport: null, driveLink: null });
  const addItem = (i: BillInfo, v: string | null) => {
    if (v && !(i.items ?? "").split(", ").includes(v)) i.items = i.items ? `${i.items}, ${v}` : v;
  };
  const billPo = new Map<string, string>();
  const withBillItems = new Set<string>();
  for (const b of bills) {
    const k = key(b.vrNo);
    const i = get(k);
    if (b.orderVrNo && !i.mcNos.includes(b.orderVrNo)) i.mcNos.push(b.orderVrNo);
    if (b.partyRefNo && !billPo.has(k)) billPo.set(k, b.partyRefNo);
    if (b.itemCode) withBillItems.add(k);
    const name = links.itemNames?.[key(b.itemCode)];
    addItem(i, b.itemCode && `${b.itemCode}${name ? ` ${name}` : ""}${b.qtyIssued ? ` x${b.qtyIssued}` : ""}`);
  }
  for (const p of links.particulars ?? []) {
    const k = key(p.vrNo);
    const mcs = out[k]?.mcNos.length ? [] : mcNosFromParticular(p.particular); // the sale bill's own MC wins
    if (mcs.length) get(k).mcNos = mcs;
  }
  const contractsOf = new Map<string, Set<string>>(); // MC -> contract nos
  const link = (mc: string | null, no: string | null) => mc && no && contractsOf.set(key(mc), (contractsOf.get(key(mc)) ?? new Set()).add(no));
  for (const m of links.mcContracts ?? []) link(m.mcNo, m.contractNo);
  for (const c of links.contracts ?? []) link(c.mcNo, c.vrNo);
  const contractRow = new Map((links.contracts ?? []).map((c) => [key(c.vrNo), c]));
  for (const [k, i] of Object.entries(out)) {
    const nos = [...new Set(i.mcNos.flatMap((mc) => [...(contractsOf.get(key(mc)) ?? [])]))];
    i.contracts = nos.map((no) => {
      const c = contractRow.get(key(no));
      return { no, date: c?.vrDate ?? null, poRef: c?.partyRefNo ?? null, poDate: c?.partyRefDate ?? null };
    });
    i.orderNo = i.mcNos.join(", ") || null;
    const contractPos = [...new Set(i.contracts.flatMap((c) => (c.poRef ? [c.poRef] : [])))];
    i.poRef = contractPos.join(", ") || billPo.get(k) || null;
    i.poMismatch = !!contractPos.length && !!billPo.get(k) && !contractPos.some((p) => key(p) === key(billPo.get(k)));
  }
  for (const r of regs) {
    const k = key(r.invoiceNo);
    const i = get(k);
    i.orderCopy ||= r.orderCopy;
    i.invoice ||= r.invoice;
    i.inspectionReport ||= r.inspectionReport;
    i.driveLink ||= r.driveLink;
    if (!withBillItems.has(k)) addItem(i, r.itemName); // register names only when the sale bill gave no lines
  }
  return out;
}

/** Every MC no. in a DEBTORS particular ("... Order No-OD26Y-00085 ..."); a credit note's "Order/Bill No-" is not one. */
export const mcNosFromParticular = (p: string | null | undefined): string[] =>
  [...new Set([...(p ?? "").matchAll(/Order No-\s*([A-Za-z0-9]+-\d+)/gi)].map((m) => m[1]!))];
export const billInfoFor = (m: Record<string, BillInfo>, vrNo: string | null) => m[key(vrNo)];

/** Open (not CLOSED/CANCELLED) BG amount per party name.
 * shortcut: beneficiary matched to party by exact upper-cased, whitespace-collapsed name; 13 of 19 match today, upgrade to an alias table for the rest. */
export function bgExposureByName(bgs: BgRow[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const b of bgs) {
    if (/CLOSED|CANCEL/.test(key(b.cancelledStatus))) continue;
    const k = key(b.beneficiaryName);
    if (k) m.set(k, (m.get(k) ?? 0) + (b.bgAmt ?? 0));
  }
  return m;
}
export const bgFor = (m: Map<string, number>, partyName: string) => m.get(key(partyName)) ?? 0;

export const followUpFor = (m: Record<string, FollowUp>, accCode: string, vrNo?: string | null) => m[followUpKey(accCode, vrNo)];

/**
 * A credit / sales-return row is TCODE "P" with PARTICULAR "Sales against Order/Bill No-<VRNO>"; returns that VRNO, else null.
 * shortcut: matches this one wording (2 of 269 rows today), upgrade if Accounts book credit notes with another format.
 */
export function creditNoteRefOf(particular: string | null | undefined, tCode: string | null | undefined): string | null {
  if (tCode?.trim().toUpperCase() !== "P") return null;
  return /Order\/Bill\s*No\s*-\s*([A-Za-z0-9][A-Za-z0-9/-]*)/i.exec(particular ?? "")?.[1] ?? null;
}

/** Bill VRNO (normalised) to the credit-note voucher numbers that knock it off. */
export function creditNotesByBill(rows: { vrNo: string | null; tCode: string | null; particular: string | null }[]): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const r of rows) {
    const ref = creditNoteRefOf(r.particular, r.tCode);
    if (ref && r.vrNo) m.set(key(ref), [...(m.get(key(ref)) ?? []), r.vrNo]);
  }
  return m;
}

/** Promised amount (and party count) whose promised date falls in today's Monday-to-Sunday week. Dates are yyyy-mm-dd. */
export function promisedThisWeek(follows: Pick<FollowUp, "promisedDate" | "promisedAmount">[], today: Date): { amount: number; parties: number } {
  const d = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  const from = d.toISOString().slice(0, 10);
  d.setUTCDate(d.getUTCDate() + 6);
  const to = d.toISOString().slice(0, 10);
  let amount = 0;
  let parties = 0;
  for (const f of follows) {
    if (!f.promisedDate || f.promisedDate < from || f.promisedDate > to) continue;
    parties += 1;
    amount += Number(f.promisedAmount) || 0;
  }
  return { amount, parties };
}

export { downloadCsv, toCsv } from "@gmd/ui/lib/csv";
