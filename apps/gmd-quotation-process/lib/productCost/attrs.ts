// Item attributes for rate matching: type, seat, PN, size (DN), MOC, standard. Pure.
// A quote matches an RM item only when all six agree exactly (a blank on one side matches only a blank on the other),
// so IS 1538 and IS 9523 (or any two standards) are never mixed.

export interface Attrs { type: string | null; seat: string | null; pn: string | null; dn: number | null; moc: string | null; std: string | null; actuated: boolean; variant?: string }

const TYPES: [RegExp, string][] = [
  [/\bTPAV\b|TRIPLE[\s-]*PURPOSE|TRI[\s-]*PURPOSE/i, "TPAV"],
  [/AIR[\s-]*(?:RELEASE|RELIEF|CUM[\s-]*VACUUM)?[\s-]*VALVE|\bARV\b|KINETIC|AIR\s*VALVE/i, "AIR VALVE"],
  [/BUTTERFLY|\bBFV\b/i, "BFV"],
  [/KNIFE[\s-]*(?:EDGE[\s-]*)?GATE|\bKGV\b/i, "KNIFE GATE VALVE"],
  [/SLUICE|GATE[\s-]*VALVE|\bSV\b/i, "SLUICE VALVE"],
  [/\bNRV\b|NON[\s-]*RETURN|CHECK[\s-]*VALVE|REFLUX|DUAL[\s-]*PLATE/i, "NRV"],
  [/PRESSURE[\s-]*(?:REDUCING|RELIEF)|\bPRV\b/i, "PRV"],
  [/\bBALL[\s-]*VALVE|\bBALL\b/i, "BALL VALVE"],
  [/GLOBE/i, "GLOBE VALVE"],
  [/FOOT[\s-]*VALVE/i, "FOOT VALVE"],
  [/PLUG[\s-]*VALVE/i, "PLUG VALVE"],
  [/DIAPHRAGM/i, "DIAPHRAGM VALVE"],
  [/STRAINER/i, "STRAINER"],
  [/DISMANTLING/i, "DISMANTLING JOINT"],
];

const MOCS: [RegExp, string][] = [
  [/SS[\s-]*316|CF[\s-]*8M/i, "SS316"],
  [/SS[\s-]*304|CF[\s-]*8\b/i, "SS304"],
  [/\bSS\b|STAINLESS/i, "SS"],
  [/\bCS\b|\bWCB\b|CAST[\s-]*STEEL|CARBON[\s-]*STEEL/i, "CS"],
  [/\bDI\b|DUCTILE|\bSG[\s-]*IRON/i, "DI"],
  [/\bCI\b|CAST[\s-]*IRON|GREY[\s-]*IRON|\bFG[\s-]*\d+/i, "CI"],
  [/BRONZE/i, "BRONZE"],
  [/\bGM\b|GUN[\s-]*METAL/i, "GM"],
  [/\bUPVC\b|\bPVC\b/i, "PVC"],
  [/\bHDPE\b/i, "HDPE"],
];

const CLASS_PN: Record<string, number> = { "150": 20, "300": 40, "600": 100 };

const first = (text: string, table: [RegExp, string][]) => table.find(([re]) => re.test(text))?.[1] ?? null;

export const parseType = (t: string) => first(t, TYPES);
export const parseMoc = (t: string) => first(t, MOCS);

export function parseSeat(t: string): string | null {
  if (/RESILIENT|SOFT[\s-]*SEAT|\bRS\b|RUBBER[\s-]*SEAT|METAL[\s-]*TO[\s-]*RUBBER/i.test(t)) return "RESILIENT";
  if (/METAL[\s-]*(?:SEAT|TO[\s-]*METAL)|SLUICE[\s-]*VALVE[\s-]*-?\s*METAL/i.test(t)) return "METAL";
  return null;
}

/** "PN-10/16" = PN16 (the higher), "CLASS 300" = PN40 (GMD uses class 300 for PN40), "PN 1.6" not derivable. */
export function parsePn(t: string): string | null {
  const band = /PN[\s-]*(\d+(?:\s*\/\s*\d+)*)(?![\d.])/i.exec(t)?.[1];
  if (band) return `PN${Math.max(...band.split("/").map(Number))}`;
  const cls = /CLASS[\s-]*(\d+)/i.exec(t)?.[1];
  return cls && CLASS_PN[cls] ? `PN${CLASS_PN[cls]}` : null;
}

export function parseDn(t: string): number | null {
  const m = /\bDN[\s-]*(\d{2,4})\b/i.exec(t) ?? /\b(\d{2,4})\s*(?:MM|NB)\b/i.exec(t);
  return m ? Number(m[1]) : null;
}

export function parseStd(t: string): string | null {
  const is = /\bIS[\s:-]*(\d{3,5})(?:\s*\(?\s*PART[\s-]*(\d+)\)?)?/i.exec(t);
  if (is) return `IS ${is[1]}${is[2] ? ` P${is[2]}` : ""}`;
  const bsen = /\bBS[\s-]*EN[\s-]*(\d{3,5})/i.exec(t);
  if (bsen) return `BS EN ${bsen[1]}`;
  const bs = /\bBS[\s-]*(\d{3,5})/i.exec(t);
  if (bs) return `BS ${bs[1]}`;
  const api = /\bAPI[\s-]*(\d{3}[A-Z]?)/i.exec(t);
  if (api) return `API ${api[1].toUpperCase()}`;
  const awwa = /\bAWWA[\s-]*(C[\s-]*\d{3})/i.exec(t);
  if (awwa) return `AWWA ${awwa[1].replace(/[\s-]/g, "").toUpperCase()}`;
  const din = /\bDIN[\s-]*(\d{3,5})/i.exec(t);
  return din ? `DIN ${din[1]}` : null;
}

export const isActuatedText = (t: string) => /ACTUAT|MOTORI[SZ]ED|\bMOV\b|\bEOV\b|ELECTRIC(?:AL(?:LY)?)?[\s-]*(?:OPERATED|ACTUATED)/i.test(t);

// Make-up words that change the price: a quote and an RM item match only when both carry the same ones, so a wafer
// valve never prices a flanged one, nor a body casting a whole valve.
const VARIANTS: [RegExp, string][] = [
  [/WAFER/, "WAFER"], [/\bLUG/, "LUG"], [/NON[\s-]*RISING|\bNRS\b/, "NRS"], [/(?<!NON[\s-]*)\bRISING/, "RISING"],
  [/THICK/, "THICK"], [/DUAL[\s-]*PLATE|DOUBLE[\s-]*DOOR/, "DUAL PLATE"], [/SWING/, "SWING"], [/SILENT|AXIAL|NOZZLE/, "SILENT"],
  [/DOUBLE[\s-]*ECC/, "DOUBLE ECC"], [/TRIPLE[\s-]*(?:ECC|OFFSET)/, "TRIPLE ECC"], [/GEAR/, "GEAR"], [/LEVER/, "LEVER"], [/BARE/, "BARE"],
  [/EXTENSION|EXTENDED/, "EXTENSION"], [/BY[\s-]*PASS/, "BYPASS"], [/TAMPER/, "TAMPER"], [/SMALL[\s-]*ORIFICE/, "SMALL ORIFICE"], [/ISOLAT/, "ISOLATION"],
  [/\bSETS?\b|SPARE|CASTING|\bBODY\b|\bDISCS?\b|\bWEDGE\b|\bBONNET\b|\bBBD\b|SPINDLE|\bSTEM\b|\bBUSH\b|GASKET|\bFLOAT\b|\bPARTS?\b/, "PART"],
];
export function variantOf(text: string): string {
  // "Body: DI, Disc: DI, Seat: EPDM" names the materials of a whole valve, not parts.
  const t = text.toUpperCase().replace(/\b(?:BODY|DISC|SEAT|STEM|WEDGE|BONNET)\s*:/g, " ");
  return VARIANTS.filter(([re]) => re.test(t)).map(([, v]) => v).sort().join("+");
}
/** "Body: DI, Disc: SS304, Seat: EPDM" -> "DI": the valve's MOC is its body. */
export const bodyMoc = (t: string) => /BODY\s*:\s*([^,;/]+)/i.exec(t)?.[1]?.trim() ?? t;

/** From one free text (a quote row's description). Specific columns, when given, win per attribute. */
export function attrsOf(text: string, cols: Partial<Record<"type" | "seat" | "pn" | "size" | "moc" | "std", string>> = {}): Attrs {
  const pick = <T>(col: string | undefined, parse: (s: string) => T | null): T | null => (col?.trim() ? parse(col) ?? null : null) ?? parse(text);
  return {
    type: pick(cols.type, parseType),
    seat: pick(cols.seat, parseSeat),
    pn: pick(cols.pn, parsePn),
    dn: pick(cols.size, (s) => parseDn(s) ?? (/^\s*(\d{2,4})\s*$/.exec(s) ? Number(s.trim()) : null)),
    moc: pick(cols.moc && bodyMoc(cols.moc), parseMoc),
    std: pick(cols.std, parseStd),
    actuated: isActuatedText(`${text} ${cols.type ?? ""}`),
    variant: variantOf(`${text} ${cols.type ?? ""} ${cols.moc ?? ""}`),
  };
}

export interface RmText {
  itemNameAuto?: string | null; itemNameDerived?: string | null; l2ValveType?: string | null; l3Dia?: string | null;
  l4Component?: string | null; l5Material?: string | null; l6Std?: string | null; l7Dimension?: string | null;
}

/** An RM master row: the L-columns win per attribute, the item name fills the rest (seat / PN live only in the name). */
export function rmAttrs(r: RmText): Attrs {
  const name = [r.itemNameAuto, r.itemNameDerived, r.l7Dimension].filter(Boolean).join(" ");
  return attrsOf(`${name} ${r.l2ValveType ?? ""}`, {
    type: r.l2ValveType ?? undefined, size: r.l3Dia ?? undefined, moc: r.l5Material ?? undefined, std: r.l6Std ?? undefined,
  });
}

/** Whole valves only: a part (body, disc, spindle …) is costed from its own quote / BOM, never by this matching. */
export function isComponentRow(r: RmText): boolean {
  const c = (r.l4Component ?? "").trim().toUpperCase();
  return c !== "" && c !== "-" && !/^(VALVE|COMPLETE|FULL|ASSEMBLY|FG)\b/.test(c);
}

export const matchKey = (a: Attrs) => [a.type, a.seat, a.pn, a.dn, a.moc, a.std, a.actuated ? "ACT" : ""].map((x) => x ?? "").join("|");
/** Same item in every respect but size: the size-order group. */
export const sizeGroupKey = (a: Attrs) => [a.type, a.seat, a.pn, a.moc, a.std, a.actuated ? "ACT" : ""].map((x) => x ?? "").join("|");

/** Complete enough to match on: type, size and MOC must be known (seat / PN / std may be blank on both sides). */
export const matchable = (a: Attrs) => !!(a.type && a.dn && a.moc);

/** IS 1538 and IS 9523 are never mixed, whatever else is said (guard on top of the exact standard match). */
export function stdClash(a: string | null, b: string | null): boolean {
  const s = [a ?? "", b ?? ""];
  return (s[0].includes("1538") && s[1].includes("9523")) || (s[0].includes("9523") && s[1].includes("1538"));
}

export function sameItem(a: Attrs, b: Attrs): boolean {
  return matchable(a) && matchable(b) && !stdClash(a.std, b.std) && (a.variant ?? "") === (b.variant ?? "") && matchKey(a) === matchKey(b);
}
