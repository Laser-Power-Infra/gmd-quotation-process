/**
 * What each docket item should be as per the client's specification / technical data sheet (Puja Agarwal, 17 Dec 2026).
 * Pure rules: lib/specRead-server.ts reads the files and asks the AI for the clauses; this file throws away every clause
 * whose words are not really in the file, matches the rest to the items by valve, PN and size, and proposes changes.
 * lib/itemBasis.ts adds the standard and the past supply where the specification is silent.
 */
import type { AutoFillChange } from "./detailsCheck";

export const SPEC_VALVES = ["SLUICE", "BUTTERFLY", "CHECK", "AIR", "GATE", "KNIFE", "OTHER"] as const;
export type SpecValve = (typeof SPEC_VALVES)[number];
export const SPEC_FIELDS = ["moc", "seating", "stem", "operation", "gearFromMm", "drilling"] as const;
export type SpecField = (typeof SPEC_FIELDS)[number];
export interface SpecClause { value: string; quote: string }
/** One data sheet / clause set of the specification. Blank `pn` or `sizes` = it covers all of them. */
export interface SpecRule { valve: SpecValve; pn: string[]; sizes: number[]; sheet: string; file: string; clauses: Partial<Record<SpecField, SpecClause>> }
export interface SpecItem { id: string; itemName: string; itemType: string | null; moc: string | null; size: string | null; pnRating: string | null; operationType: string | null; parentItemId?: string | null }
/** `check` = a person has to decide before the offer goes; else only worth knowing. */
export interface SpecNote { itemId: string; text: string; check: boolean }
/** `covered` = per item, the fields the specification answers and the clause that does. */
export interface SpecProposal { changes: AutoFillChange[]; notes: SpecNote[]; unmatched: string[]; covered: Map<string, Map<SpecField, string>> }

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** The words that must be in the quote for the value to be believed. */
const PROOF: Record<SpecField, (value: string, quote: string) => boolean> = {
  moc: (v, q) =>
    v === "DI" ? /\bS\.?G\.?\s*(cast\s*)?iron|ductile|\bD\.?I\b|GGG|EN-?GJS|IS\s*:?\s*1865/i.test(q)
    : v === "CI" ? /cast\s*iron|\bC\.?I\b|IS\s*:?\s*210\b|FG\s*\d{3}/i.test(q)
    : v === "CS" ? /WCB|cast\s*steel|carbon\s*steel|\bC\.?S\b|A\s*216/i.test(q)
    : v === "SS" ? /stainless|\bS\.?S\.?\s*\d{0,3}|CF-?8/i.test(q)
    : false,
  seating: (v, q) => (v === "METAL" ? /metal|bronze|gun\s*metal/i : v === "RESILIENT" ? /re[a-z]{0,3}lient|rubber|epdm|soft/i : /^$/).test(q),
  stem: (v, q) => (v === "NON-RISING" ? /non[\s-]*rising/i : v === "RISING" ? /(?<!non[\s-]*)rising/i : /^$/).test(q),
  operation: (v, q) =>
    (({ MANUAL: /manual|hand\s*wheel|hand\s*operated/i, GEAR: /gear/i, ELECTRIC: /electric|motori[sz]ed|actuator|motor/i, PNEUMATIC: /pneumatic/i, HYDRAULIC: /hydraulic/i } as Record<string, RegExp>)[v] ?? /^$/).test(q),
  gearFromMm: (v, q) => Number(v) >= 50 && /gear/i.test(q) && new RegExp(`(?<!\\d)${Number(v)}(?!\\d)`).test(q),
  drilling: (v, q) => squash(v).length >= 4 && squash(q).includes(squash(v)),
};

/** Keeps only clauses quoted word for word from `text` and whose quote really says the value. */
export function cleanRules(raw: SpecRule[], text: string): SpecRule[] {
  const hay = squash(text);
  return raw.flatMap((r) => {
    const clauses: SpecRule["clauses"] = {};
    for (const f of SPEC_FIELDS) {
      const c = r.clauses[f];
      if (!c?.value || !c.quote) continue;
      const q = squash(c.quote);
      if (q.length < 4 || !hay.includes(q) || !PROOF[f](c.value, c.quote)) continue;
      clauses[f] = { value: c.value, quote: c.quote.replace(/\s+/g, " ").trim() };
    }
    return r.valve !== "OTHER" && Object.keys(clauses).length ? [{ ...r, clauses }] : [];
  });
}

/** Pressure in bar: "1.6" and "PN 1.6 MPa" are 16, "PN 25" is 25. */
export function pnBar(v: string): number | null {
  const m = /\d+(?:\.\d+)?/.exec(v);
  if (!m) return null;
  const n = Number(m[0]);
  return Math.round(m[0].includes(".") || n <= 4 ? n * 10 : n);
}

/** Exact PN of the item name, else every PN of its rating band ("PN-10/16" = 10 and 16). */
export function itemPns(it: Pick<SpecItem, "itemName" | "pnRating">): number[] {
  const named = /\bP\.?\s*N\.?\s*[-:]?\s*(\d+(?:\.\d+)?)/i.exec(it.itemName);
  if (named) { const n = pnBar(named[1]); if (n) return [n]; }
  const band = /PN[-\s]*([\d./]+)/i.exec(it.pnRating ?? "")?.[1];
  if (band) return band.split("/").map(pnBar).filter((n): n is number => n !== null);
  return /CLASS-?\s*300/i.test(it.pnRating ?? "") ? [40] : [];
}

export function valveOf(it: Pick<SpecItem, "itemName" | "itemType">): SpecValve {
  const t = (it.itemType || it.itemName).toUpperCase();
  if (/ACTUATOR|CF SET|FLANGE|GASKET|BOLT|SPARE/.test(it.itemType?.toUpperCase() ?? "")) return "OTHER";
  if (/SLUICE GATE/.test(t)) return "OTHER";
  if (/KNIFE/.test(t)) return "KNIFE";
  if (/TPAV|AIR\s*(?:RELEASE\s*)?VALVE|TAMPER PROOF/.test(t)) return "AIR";
  if (/SLUICE/.test(t)) return "SLUICE";
  if (/BUTTERFLY|\bBFV\b/.test(t)) return "BUTTERFLY";
  if (/CHECK|DPCV|NON[\s-]*RETURN|\bNRV\b|REFLUX/.test(t)) return "CHECK";
  if (/GATE/.test(t)) return "GATE";
  return "OTHER";
}

const MOC: Record<string, string> = { DI: "DUCTILE IRON/CAST IRON", CI: "DUCTILE IRON/CAST IRON", CS: "CAST STEEL/CARBON STEEL", SS: "STAINLESS STEEL" };
const stdNo = (s: string) => /\b(IS|BS(?:\s*EN)?|EN|ANSI|AWWA|ASME)\b[\s:.-]*([A-Z]?\s?\d[\d.]*)/i.exec(s);

export function proposeFromSpec(items: SpecItem[], rules: SpecRule[]): SpecProposal {
  const changes: AutoFillChange[] = [];
  const notes: SpecNote[] = [];
  const covered: SpecProposal["covered"] = new Map();
  const unmatched: string[] = [];
  for (const it of items) {
    const valve = valveOf(it);
    if (it.parentItemId || valve === "OTHER") continue;
    const size = Number(/\d+/.exec(it.size ?? "")?.[0] ?? NaN);
    const pns = itemPns(it);
    const all = rules.filter((r) => {
      if (r.valve !== valve) return false;
      const rp = r.pn.map(pnBar).filter((n): n is number => n !== null);
      return (!rp.length || !pns.length || rp.some((p) => pns.includes(p))) && (!r.sizes.length || r.sizes.includes(size));
    });
    // Motorised and hand-operated valves of one size have sheets of their own: the item name says which one it is.
    const powered = all.filter((r) => POWERED.includes(r.clauses.operation?.value ?? "")), byHand = all.filter((r) => !powered.includes(r));
    const hits = !powered.length || !byHand.length ? all : POWERED_NAME.test(it.itemName) ? powered : byHand;
    if (!hits.length) { unmatched.push(it.itemName); continue; }

    /** The one value all matching sheets give; null (and a note) when they disagree. */
    const pick = (f: SpecField, map: (v: string) => string = (v) => v) => {
      const found = hits.flatMap((r) => { const c = r.clauses[f]; return c ? [{ value: map(c.value), why: `${r.file}${r.sheet ? `, ${r.sheet}` : ""}: "${c.quote}"` }] : []; });
      const values = [...new Set(found.map((x) => x.value))];
      if (values.length > 1) { notes.push({ itemId: it.id, text: `${it.itemName}: the specification gives two answers for ${LABEL[f]} (${values.join(" / ")}). Check it by hand.`, check: true }); return null; }
      if (found[0]) covered.set(it.id, (covered.get(it.id) ?? new Map()).set(f, found[0].why));
      return found[0] ?? null;
    };
    const add = (field: AutoFillChange["field"], oldValue: string | null, newValue: string, why: string, verify?: boolean) => {
      if (newValue !== (oldValue ?? "")) changes.push({ itemId: it.id, itemName: it.itemName, field, oldValue: oldValue ?? "", newValue, source: "spec", reason: why, ...(verify ? { verify } : {}) });
    };

    const moc = pick("moc", (v) => MOC[v] ?? v);
    if (moc) add("moc", it.moc, moc.value, moc.why);

    if (valve === "SLUICE") {
      const old = /^SLUICE VALVE-(METAL|RESILIENT)-(NON-RISING|RISING)$/.exec((it.itemType ?? "").toUpperCase());
      const seat = pick("seating"), stem = pick("stem");
      const s = seat?.value ?? old?.[1], t = stem?.value ?? old?.[2];
      if ((seat || stem) && s && t) add("itemType", it.itemType, `SLUICE VALVE-${s}-${t}`, [seat?.why, stem?.why].filter(Boolean).join(" · "));
    }

    const op = (it.operationType ?? "").toUpperCase();
    const plain = !op || op === "STANDARD" || op === "-";
    if (valve !== "AIR" && valve !== "CHECK") {
      // Hand wheel with a gear row is one answer (by hand); the gearbox follows the size clause.
      const gear = pick("gearFromMm");
      const how = pick("operation", (v) => (v === "GEAR" || v === "MANUAL" ? "BY HAND" : v));
      const onlyGear = hits.some((r) => r.clauses.operation?.value === "GEAR") && !hits.some((r) => r.clauses.operation?.value === "MANUAL");
      const geared = !!gear && size >= Number(gear.value);
      if (how && POWERED.includes(how.value)) {
        const want = how.value === "ELECTRIC" ? (geared || op === "GB" ? "ACT+GB" : "ACT") : how.value === "PNEUMATIC" ? "PNEUMATIC" : "HYDRAULIC ACT";
        // Often only some of the quantity is motorised, so this one is always marked "verify".
        if (plain || op === "GB") add("operationType", it.operationType, want, how.why, true);
      } else if (plain && geared) add("operationType", it.operationType, "GB", gear!.why);
      else if (plain && how?.value === "BY HAND" && onlyGear && !gear && size >= GEAR_UNSTATED_MM) add("operationType", it.operationType, "GB", how.why, true);
    }

    // No field for the flange drilling: say so when the item name names another standard.
    const drill = pick("drilling", (v) => { const m = stdNo(v); return m ? `${m[1].toUpperCase()} ${m[2].trim()}` : v; }); // "IS: 9523" = "IS 9523"
    const want = drill && stdNo(drill.value), has = stdNo(/(?:drill|flang)[^,;]*/i.exec(it.itemName)?.[0] ?? "");
    if (want && has && squash(want[2]) !== squash(has[2])) notes.push({ itemId: it.id, text: `Flange drilling: the specification asks for ${drill.value}, the item name says ${has[0].trim()} (${it.itemName}).`, check: true });
  }
  return { changes, notes, unmatched, covered };
}

const POWERED = ["ELECTRIC", "PNEUMATIC", "HYDRAULIC"];
// "Motorized", "Motorised" and the common slip "Motroized".
const POWERED_NAME = /mot[or]{2,3}i[sz]ed|motor|actuator|electric|pneumatic|hydraulic(?!\s*test)/i;
/** A gear row with no size in it is believed only from this size, and marked to be checked. */
const GEAR_UNSTATED_MM = 300;

const LABEL: Record<SpecField, string> = { moc: "body material", seating: "seating", stem: "stem", operation: "operation", gearFromMm: "gearbox size", drilling: "flange drilling" };

/** Parts of a file worth sending to the AI: blocks that talk about a valve's make, joined into pieces of at most `size` characters. */
export function specPieces(text: string, size = 24_000): string[] {
  const blocks: string[] = [];
  // A page at a time, so a sheet's heading (valve, PN) stays with its rows.
  for (const page of text.split("\f")) for (let i = 0; i < page.length; i += size) blocks.push(`${page.slice(i, i + size)}\n`);
  const useful = blocks.map((b) => /valve/i.test(b) && /(body|seat|stem|spindle|wedge|disc|gear|drill|rating|\bPN\b|\bPN\s*\d)/i.test(b));
  // The summary that says which size goes to which sheet travels with every piece.
  const isIndex = (b: string) => (b.match(/ref(?:er|\.)?\s*sheet/gi) ?? []).length >= 2;
  const index = blocks.filter((b, i) => useful[i] && isIndex(b)).join("").slice(0, 8_000);
  const keep = blocks.filter((b, i) => useful[i] && !isIndex(b));
  if (!keep.length) return index ? [index] : [];
  const out: string[] = [];
  for (const b of keep) {
    if (out.length && out[out.length - 1].length + b.length <= size) out[out.length - 1] += b;
    else out.push(b);
  }
  return out.map((p) => index + p);
}
