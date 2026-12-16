/**
 * Which approved sheet belongs to which Contract Review line. Pure: the mail is
 * read by an AI outside the app (n8n), so nothing it says is trusted further than
 * these rules. A line is filled only when exactly one sheet fits it on every
 * point; anything else is reported for a person to decide.
 */

export const SHEET_FAMILIES = [
  "TPAV+SLV", "TPAV", "SLV", "SLV METAL", "BFV", "NRV", "DPCV", "PRV", "GLOBE VALVE", "CF", "OTHER",
] as const;
export type SheetFamily = (typeof SHEET_FAMILIES)[number];

export interface ApprovedSheet {
  /** Index into the mail's PDFs, and the 1-based page in that PDF. */
  file: number;
  page: number;
  doc: "GAD" | "GTP";
  family: SheetFamily;
  /** Printed rating in bar: 1.0 MPa = PN 1.0 = 10. Null when the sheet does not say. */
  pn: number | null;
  /** qty = the printed PO quantity (not the design quantity); null when the sheet has no such column. */
  sizes: { mm: number; holes: number | null; qty: number | null }[];
  rising: boolean;
  actuated: boolean;
  castSteel: boolean;
  drilling: "9523" | "1538" | null;
  drawingNo: string | null;
}
export interface PageRef { file: number; page: number }

export interface ReviewLine {
  id: string;
  contractNo: string;
  itemCode: string;
  poNo: string | null;
  status: string | null;
  item: string | null;
  itemName: string | null;
  partyItemName: string | null;
  size: string | null;
  pnRating: string | null;
  orderQty: string | null;
  actuator: string | null;
  diagramUrl: string | null;
}

export type LinePlan = { line: ReviewLine; notes: string[] } & (
  | { action: "attach"; pages: PageRef[]; gtpOnly: boolean; newItem: string | null }
  | { action: "review"; reason: string }
  | { action: "skip"; reason: string }
);

const up = (s: string | null | undefined) => (s ?? "").toUpperCase();
const compact = (s: string | null | undefined) => up(s).replace(/[^A-Z0-9]/g, "");

/** True when the PO cell holds this PO no: "ABPO01050/SITE" holds ABPO01050, not ABPO0105. */
export function poMatches(cell: string | null, po: string): boolean {
  const wanted = compact(po);
  if (wanted.length < 6 || !/\d{3}/.test(wanted)) return false;
  const parts = up(cell).split(/[^A-Z0-9]+/).filter(Boolean);
  // A PO no can itself hold separators (WXYZ/2026-27/0650), so try every run of whole parts.
  return parts.some((_, i) => {
    let run = "";
    for (let j = i; j < parts.length && run.length < wanted.length; j++) run += parts[j];
    return run === wanted;
  });
}

export function lineFamily(item: string | null): SheetFamily | null {
  const t = up(item).trim();
  if (!t) return null;
  if (t.includes("TPAV") && t.includes("SLV")) return "TPAV+SLV";
  if (t.startsWith("SLV")) return t.includes("METAL") ? "SLV METAL" : "SLV";
  return SHEET_FAMILIES.find((f) => f !== "OTHER" && (t === f || t.startsWith(`${f} `) || t.startsWith(`${f}-`))) ?? null;
}

/** Rating in bar: "PN - 16", "PN 1.6" and "1.6 MPa" are all 16. Null for a class, a range or no number. */
export function ratingBar(s: string | null): number | null {
  if (/CLASS|#/i.test(s ?? "")) return null;
  const nums = (s ?? "").match(/\d+(?:\.\d+)?/g) ?? [];
  if (nums.length !== 1) return null;
  const n = Number(nums[0]);
  return n > 0 ? Math.round((n < 6.5 ? n * 10 : n) * 10) / 10 : null;
}

export const AUTO_GTP = /_GTP\.pdf$/i;

// The hole counts that tell the two standards apart. Other sizes drill alike.
const HOLES: Record<number, { is9523: number; is1538: number; pn?: number }> = {
  80: { is9523: 8, is1538: 4 },
  200: { is9523: 12, is1538: 8, pn: 16 },
};

/** The item type the drawing asks for: a new value, a conflict to look at, or null for no change. */
export function drillingChange(
  item: string,
  size: number,
  sheet: ApprovedSheet,
  knownItems: ReadonlySet<string>,
): { newItem: string } | { conflict: string } | null {
  const rule = HOLES[size];
  const holes = sheet.sizes.find((s) => s.mm === size)?.holes ?? null;
  if (!rule || holes === null || (rule.pn && sheet.pn !== rule.pn)) return null;
  const marked = item.includes("9523");
  if (holes === rule.is9523) {
    if (marked) return null;
    const next = `${item.trim()}-9523`;
    return knownItems.has(next) ? { newItem: next } : { conflict: `drawing has ${holes} holes (IS 9523) but item type is ${item}` };
  }
  if (marked || sheet.drilling === "9523") {
    return { conflict: `drawing has ${holes} holes at DN ${size}, which is not IS 9523 drilling; item type left as ${item}` };
  }
  return null;
}

export function planApprovedDrawings(
  lines: ReviewLine[],
  sheets: ApprovedSheet[],
  coverPages: PageRef[],
  knownItems: ReadonlySet<string>,
): LinePlan[] {
  return lines.map((line): LinePlan => {
    const notes: string[] = [];
    const review = (reason: string): LinePlan => ({ line, notes, action: "review", reason });
    const current = line.diagramUrl?.trim() ?? "";
    const hasGtpOnly = AUTO_GTP.test(current);
    if (current && !hasGtpOnly) return { line, notes, action: "skip", reason: "already has a drawing" };

    const family = lineFamily(line.item);
    const size = parseInt(line.size ?? "", 10);
    const pn = ratingBar(line.pnRating);
    if (!family || !size || !pn) return review("item type, size or PN rating is blank or unclear in the app");
    const item = line.item!;

    const text = `${up(item)} ${up(line.itemName)} ${up(line.partyItemName)}`;
    const rising = text.replace(/NON[- ]?RISING/g, "").includes("RISING");
    const actuated = /_ACT|ACT_|MOTORI[SZ]ED|ELECTRIC/.test(text) || !!line.actuator?.includes("@");
    const castSteel = /CAST STEEL|CARBON STEEL|\bCS\b/.test(text);

    const sameValve = sheets.filter((s) => s.family === family && s.castSteel === castSteel);
    const sized = sameValve.filter((s) => s.sizes.some((z) => z.mm === size));
    const alike = sized.filter((s) => s.doc === "GAD" && s.rising === rising && s.actuated === actuated);
    const samePn = alike.filter((s) => s.pn === pn);
    // A datasheet often leaves out rising / operator, so only what it does say has to agree.
    const gtps = sameValve.filter(
      (s) => s.doc === "GTP" && (!s.sizes.length || s.sizes.some((z) => z.mm === size)) && (s.pn === null || s.pn === pn),
    );

    // One approval set often covers several POs of a client, so a printed PO quantity has to agree with the
    // order. The app merges PO lines (82 + 7 = 89), so the sheets that carry the parts may add up to it.
    const order = Number((line.orderQty ?? "").replace(/,/g, "")) || 0;
    const qtyOn = (s: ApprovedSheet) => s.sizes.find((z) => z.mm === size)!.qty;
    let gads = samePn;
    if (alike.some((s) => qtyOn(s) !== null)) {
      if (!order) return review("order quantity is blank in the app");
      const exact = samePn.filter((s) => qtyOn(s) === order);
      const parts = alike.filter((s) => qtyOn(s));
      const total = parts.reduce((sum, s) => sum + qtyOn(s)!, 0);
      if (exact.length) gads = exact;
      else if (parts.length > 1 && total === order) {
        gads = parts;
        notes.push(`${parts.length} sheets make up the order quantity`);
      } else return review(`quantity differs (order ${order}, drawing ${total}); the sheet may be for another PO`);
    }

    if (gads.length > 1 && !notes.length) return review(`${gads.length} approved sheets fit this line`);
    const gad = gads[0];
    if (!gad) {
      const near = sized.find((s) => s.doc === "GAD");
      if (near) {
        const why = near.pn !== pn ? `rating (order PN ${pn}, drawing PN ${near.pn ?? "not given"})`
          : near.rising !== rising ? "rising / non-rising" : "actuator / handwheel";
        return review(`approved sheet differs in ${why}`);
      }
      if (hasGtpOnly) return { line, notes, action: "skip", reason: "already has this GTP; no approved drawing in the mail" };
      if (gtps.length !== 1) return review(gtps.length ? `${gtps.length} approved GTPs fit this line` : "no approved sheet for this valve and size in the mail");
    }

    let newItem: string | null = null;
    for (const s of gads) {
      const change = drillingChange(item, size, s, knownItems);
      if (change && "newItem" in change) {
        if (gads.length === 1) newItem = change.newItem;
        else notes.push(`PN ${s.pn} sheet asks for ${change.newItem}`);
      }
      if (change && "conflict" in change) notes.push(change.conflict);
    }
    if (!coverPages.length) notes.push("no approval letter in the mail");
    const own = [...gads, ...(gtps.length === 1 ? gtps : [])].map(({ file, page }) => ({ file, page }));
    const pages = [...coverPages, ...own].filter((p, i, all) => all.findIndex((q) => q.file === p.file && q.page === p.page) === i);
    return { line, notes, action: "attach", pages, gtpOnly: !gad, newItem };
  });
}
