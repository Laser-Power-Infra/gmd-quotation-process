/** WhatsApp texts and timing for the quotation app (pure). Sending, settings and the log: lib/waMessages-server.ts. */

export const WA_DEFAULTS = {
  /** BOM creation requests to Dishina. */
  "wa:bomLive": "false",
  /** "Your quotation has been mailed" to the client. */
  "wa:offerLive": "false",
  /** The app validates and mails the first quotation itself. `quoteSince` = when it was switched on: older dockets are left alone. */
  "wa:quoteLive": "false",
  "wa:quoteSince": "",
  /** Pending dockets from this day (yyyy-mm-dd) are included too; blank = only dockets made after the switch. */
  "wa:quoteFrom": "",
  /** Rate enquiry to the China suppliers for items without a cost. `rfqTo`: "Name: number" per line, number with country code. */
  "wa:rfqLive": "false",
  "wa:rfqTo": "",
  /** Alert to Puja when a purchase order is above the Raw Material cost. `poSince` = when it was switched on. */
  "wa:poLive": "false",
  "wa:poSince": "",
  /** Order addition to Tina (the "Tina" line of rfqTo): live orders short of stock, for items we already buy from her. */
  "wa:topupLive": "false",
  "wa:bomPhone": "",
  "wa:bomName": "Dishina",
} as const;
export type WaKey = keyof typeof WA_DEFAULTS;

/** First Indian mobile in a free-text phone cell, as 91XXXXXXXXXX; null for landlines, foreign or unreadable numbers. */
export function indianMobile(raw: string | null | undefined): string | null {
  for (const part of (raw ?? "").split(/[,;/|\n]|\bor\b/i)) {
    const d = part.replace(/\D/g, "").replace(/^0+/, "");
    const ten = d.length === 12 && d.startsWith("91") ? d.slice(2) : d;
    if (/^[6-9]\d{9}$/.test(ten)) return `91${ten}`;
  }
  return null;
}

const istParts = (now: Date) => new Date(now.getTime() + 330 * 60_000);
export const istDayOf = (now: Date) => istParts(now).toISOString().slice(0, 10);
/** Mon-Sat, 9 am to 7 pm IST: the only time these messages go out. Holidays are not known here. */
export function inOfficeHours(now: Date): boolean {
  const t = istParts(now);
  return t.getUTCDay() !== 0 && t.getUTCHours() >= 9 && t.getUTCHours() < 19;
}

const SIGN = "Regards,\nPuja Agarwal\nDirector, G.M. Dalui & Sons Pvt. Ltd.";

export function offerMessage(o: { docketNumber: string; contactPerson?: string | null; project?: string | null; email: string; revised: boolean }): string {
  const name = o.contactPerson?.trim();
  const project = o.project?.trim();
  return [
    `Dear ${name || "Sir/Madam"},`,
    "",
    "Greetings from G.M. Dalui & Sons Pvt. Ltd.",
    "",
    `Our ${o.revised ? "revised quotation" : "quotation"} no. ${o.docketNumber}${project ? ` for ${project}` : ""} has been mailed to you at ${o.email}.`,
    "Please have a look. If it is not in your inbox, kindly check the Spam folder once.",
    "",
    "For any technical or commercial clarification, you can reply right here.",
    "",
    SIGN,
  ].join("\n");
}

export interface BomRequest { itemCode: string; itemName: string | null; source: string | null; isNew: boolean }
const MAX_LISTED = 15;

/** One message with every item still waiting for its BOM, the new ones first. */
export function bomRequestMessage(name: string, items: BomRequest[], link: string): string {
  const sorted = [...items].sort((a, b) => Number(b.isNew) - Number(a.isNew));
  const from = (s: string | null) => (s ?? "").replace(/^DOCKET:/, "Docket ").replace(/^CONTRACT:/, "Contract ");
  const out = [`Hi ${name},`, "", `In ${items.length} item ka BOM banana hai:`, ""];
  sorted.slice(0, MAX_LISTED).forEach((i, n) =>
    out.push(`(${n + 1}) ${i.itemCode} - ${i.itemName ?? "naam nahi"}${i.source ? ` [${from(i.source)}]` : ""}${i.isNew ? "" : " - reminder"}`));
  if (items.length > MAX_LISTED) out.push(`... aur ${items.length - MAX_LISTED} item app mein hain.`);
  out.push("", "App mein FG BOM page par draft bana hua hai. Parts aur qty check karke Submit kar dijiye.", link, "", "- Puja");
  return out.join("\n");
}

/** "Tina: +86 138...\nRuby: 86..." -> suppliers; a line without a readable number is reported. */
export function parseSuppliers(text: string): { list: { name: string; phone: string }[]; bad: string[] } {
  const list: { name: string; phone: string }[] = [], bad: string[] = [];
  for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const m = /^([^:]+):\s*([+\d\s()-]+)$/.exec(line);
    const phone = (m?.[2] ?? "").replace(/\D/g, "");
    if (m && phone.length >= 10 && phone.length <= 15) list.push({ name: m[1].trim(), phone });
    else bad.push(line);
  }
  return { list, bad };
}

export interface RfqItem { itemType: string; size: string; pn: string; moc: string; operation: string | null; rmType: string | null; qty: number }
export const rfqKey = (i: Omit<RfqItem, "qty">) => [i.itemType, i.size, i.pn, i.moc, i.operation, i.rmType].map((v) => (v ?? "").trim().toUpperCase()).join("|");

/** What we need, nothing else: never a client, a docket or any of our own prices. */
export function rfqItemText(i: RfqItem, n: number): string {
  const std = (i.rmType ?? "").trim().toUpperCase();
  return [
    `(${n}) ${i.itemType}`,
    `Size: ${/^\d+$/.test(i.size.trim()) ? `DN${i.size.trim()}` : i.size} | Pressure: ${i.pn} | Body: ${i.moc}`,
    [i.operation && `Operation: ${i.operation}`, /^(1538|9523)$/.test(std) ? `Flange drilling: IS ${std}` : std === "ANSI" ? "Flange drilling: ANSI" : "", `Qty: ${i.qty} nos`].filter(Boolean).join(" | "),
  ].join("\n");
}

export function rfqMessage(supplier: string, items: RfqItem[]): string {
  return [
    `Dear ${supplier},`, "", "Greetings from GMD (G.M. Dalui & Sons), India.", "Please send your best price in USD, unit weight and delivery time for:", "",
    items.map((i, n) => rfqItemText(i, n + 1)).join("\n\n"), "",
    "Photos are only for reference. Please tell us if anything in your offer is different from this specification.", "", "Thank you.", "Puja",
  ].join("\n");
}

export interface PoLine { poNo: string; poDate: string | null; supplier: string | null; code: string; name: string | null; uom: string | null; rate: number | null; exchange: number | null; rmCost: number | null; pcsWgt: number | null }

/** PO rate in INR per piece, on the same footing as the RM cost; null when the two cannot be compared. Import rates carry the USD mark-up, as the RM cost does. */
export function poUnitCost(l: PoLine, markup: number): number | null {
  if (!(l.rate! > 0)) return null;
  const foreign = l.exchange !== null && l.exchange > 1;
  const inr = l.rate! * (foreign ? l.exchange! * markup : 1);
  if (!/^KGS?\b|^MT\b/i.test((l.uom ?? "").trim())) return inr;
  return /^KG/i.test(l.uom!.trim()) && l.pcsWgt! > 0 ? inr * l.pcsWgt! : null;
}
/** Above by more than half a percent, so paise rounding never alerts. */
export const poAboveCost = (unit: number | null, rmCost: number | null) => unit !== null && rmCost !== null && rmCost > 0 && unit > rmCost * 1.005;

export function poAlertMessage(lines: (PoLine & { unit: number })[], link: string): string {
  const r = (n: number) => `Rs ${Math.round(n).toLocaleString("en-IN")}`;
  const out = [`PO rate Raw Material cost se upar (${lines.length})`, ""];
  lines.slice(0, MAX_LISTED).forEach((l, i) => out.push(
    `(${i + 1}) PO ${l.poNo}${l.poDate ? ` dt ${l.poDate}` : ""} - ${l.supplier ?? "supplier blank"}`,
    `${l.code} ${l.name ?? ""}`.trim(),
    `PO ${r(l.unit)} | RM cost ${r(l.rmCost!)} | ${((l.unit / l.rmCost! - 1) * 100).toFixed(1)}% zyada`, ""));
  if (lines.length > MAX_LISTED) out.push(`... aur ${lines.length - MAX_LISTED} line app mein hain.`, "");
  out.push(link);
  return out.join("\n");
}

export interface TopupItem { code: string; name: string; qty: number }
/** A top-up line: what to add, how many. `asked` = qty already asked for this item in the last 30 days. */
export const topupQty = (need: number, asked: number) => Math.max(0, Math.ceil(need) - Math.ceil(asked));

/** Order addition to the supplier, from Puja's number. Only our item wording and qty: never a client, a project or a price. */
export function topupMessage(supplier: string, items: TopupItem[]): string {
  return [
    `Dear ${supplier},`, "", "Greetings from GMD (G.M. Dalui & Sons), India.",
    "Please add the following to our open order, same specification as our earlier orders:", "",
    items.map((i, n) => `(${n + 1}) ${i.name}\nQty: ${i.qty} nos`).join("\n\n"), "",
    "Please confirm the quantity, price and dispatch date.", "", "Thank you.", "Puja",
  ].join("\n");
}
