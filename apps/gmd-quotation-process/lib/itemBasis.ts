/**
 * What each docket item is quoted as, and on what basis (Puja Agarwal, 17 Dec 2026). A compulsory step, not a button:
 *   1. the client's data sheet / specification (lib/specPropose.ts);
 *   2. else the standard the enquiry names (IS 14846 = metal seated, BS 5163 = resilient, ...);
 *   3. else what we supplied earlier to the same utility.
 * Words of the enquiry itself ("resilient seated") stand against 2 and 3; only the data sheet overrides them.
 * Pure. lib/itemBasis-server.ts loads, saves and logs.
 */
import type { AutoFillChange } from "./detailsCheck";
import { detectSeatType } from "./seatType";
import { itemPns, proposeFromSpec, valveOf, type SpecItem, type SpecNote, type SpecRule, type SpecValve } from "./specPropose";

export type Basis = "TDS" | "STANDARD" | "PAST SUPPLY" | "ENQUIRY TEXT";
export interface BasisResult { changes: AutoFillChange[]; notes: SpecNote[]; basis: Map<string, { basis: Basis; why: string }> }
/** One item code supplied to the utility: its master attributes and how many invoice lines. */
export interface PastSupply { itemType: string; moc: string; size: string; pn: string; operation: string; lines: number }

interface Standard { valve: SpecValve; re: RegExp; label: string; seat?: "METAL" | "RESILIENT"; moc?: string }
const DI = "DUCTILE IRON/CAST IRON", CS = "CAST STEEL/CARBON STEEL";
const no = (body: string, n: string) => new RegExp(String.raw`\b${body}[\s:.-]*(?:C[\s-]*)?${n}\b`, "i");
export const STANDARDS: Standard[] = [
  { valve: "SLUICE", re: no("IS", "14846"), label: "IS 14846", seat: "METAL", moc: DI },
  { valve: "SLUICE", re: no("IS", "2906"), label: "IS 2906", seat: "METAL", moc: DI },
  { valve: "SLUICE", re: no("(?:BS|IS)", "5163"), label: "BS 5163", seat: "RESILIENT", moc: DI },
  { valve: "SLUICE", re: no("AWWA", "5(?:09|15)"), label: "AWWA C509 / C515", seat: "RESILIENT", moc: DI },
  { valve: "SLUICE", re: no("API", "600"), label: "API 600", seat: "METAL", moc: CS },
  { valve: "CHECK", re: no("IS", "5312"), label: "IS 5312", moc: DI },
  { valve: "CHECK", re: no("BS", "1868"), label: "BS 1868", moc: CS },
  { valve: "AIR", re: no("IS", "14845"), label: "IS 14845", moc: DI },
  { valve: "AIR", re: no("AWWA", "512"), label: "AWWA C512" },
  { valve: "BUTTERFLY", re: no("IS", "13095"), label: "IS 13095" },
  { valve: "BUTTERFLY", re: no("AWWA", "504"), label: "AWWA C504" },
  { valve: "BUTTERFLY", re: no("BS(?:\\s*EN)?", "(?:593|5155)"), label: "BS EN 593 / BS 5155" },
];

const SLUICE = /^SLUICE VALVE-(METAL|RESILIENT)-(NON-RISING|RISING)$/;
const top = <T>(xs: { v: T; n: number }[]) => {
  const m = new Map<T, number>();
  for (const x of xs) m.set(x.v, (m.get(x.v) ?? 0) + x.n);
  return [...m].sort((a, b) => b[1] - a[1])[0] as [T, number] | undefined;
};

export function decideBasis(items: SpecItem[], rules: SpecRule[], past: PastSupply[], utility: string | null): BasisResult {
  const spec = proposeFromSpec(items, rules);
  const changes = [...spec.changes];
  const notes = [...spec.notes];
  const basis: BasisResult["basis"] = new Map();
  for (const it of items) {
    const valve = valveOf(it);
    if (it.parentItemId || valve === "OTHER") continue;
    const covered = spec.covered.get(it.id);
    const add = (field: AutoFillChange["field"], oldValue: string | null, newValue: string, source: string, reason: string) => {
      if (newValue !== (oldValue ?? "")) changes.push({ itemId: it.id, itemName: it.itemName, field, oldValue: oldValue ?? "", newValue, source, reason });
    };

    const named = STANDARDS.filter((s) => s.valve === valve && s.re.test(it.itemName));
    const stdSeats = [...new Set(named.flatMap((s) => (s.seat ? [s.seat] : [])))];
    const stdMocs = [...new Set(named.flatMap((s) => (s.moc ? [s.moc] : [])))];
    // Seat words of the enquiry, not the number of a standard.
    const words = STANDARDS.reduce((t, s) => t.replace(s.re, " "), it.itemName);
    const said = detectSeatType({ boq: words }).seat;

    // Past supply to the same utility: the same valve and PN, the same size when there is one.
    const pns = itemPns(it), size = /\d+/.exec(it.size ?? "")?.[0];
    const like = past.filter((p) => {
      const pp = itemPns({ itemName: "", pnRating: p.pn });
      return valveOf({ itemName: "", itemType: p.itemType }) === valve && (!pns.length || !pp.length || pp.some((n) => pns.includes(n)));
    });
    const same = like.filter((p) => /\d+/.exec(p.size)?.[0] === size);
    const pool = same.length ? same : like;
    const lines = pool.reduce((n, p) => n + p.lines, 0);
    const pastWhy = `supplied to ${utility} ${lines} time${lines === 1 ? "" : "s"}${same.length ? ` in ${size} mm` : " in other sizes"}`;

    let from: { basis: Basis; why: string } | null = covered?.size ? { basis: "TDS", why: [...covered.values()].join(" · ") } : null;
    const settle = (b: Basis, why: string) => { from ??= { basis: b, why }; };
    if (named.length) settle("STANDARD", named.map((s) => s.label).join(", "));

    if (valve === "SLUICE" && !covered?.has("seating") && !said) {
      const cur = SLUICE.exec((it.itemType ?? "").toUpperCase());
      const stem = /non[\s-]*rising/i.test(it.itemName) ? "NON-RISING" : /rising/i.test(it.itemName) ? "RISING" : null;
      const old = pool.flatMap((p) => { const m = SLUICE.exec(p.itemType.toUpperCase()); return m ? [{ seat: m[1], stem: m[2], n: p.lines }] : []; });
      // A change the data sheet already made to the stem is kept.
      const bySpec = SLUICE.exec(spec.changes.find((c) => c.itemId === it.id && c.field === "itemType")?.newValue ?? "");
      const keepStem = stem ?? bySpec?.[2];
      if (stdSeats.length === 1) {
        add("itemType", it.itemType, `SLUICE VALVE-${stdSeats[0]}-${keepStem ?? cur?.[2] ?? "NON-RISING"}`, "standard", `${named.filter((s) => s.seat).map((s) => s.label).join(", ")}: ${stdSeats[0].toLowerCase()} seated`);
      } else if (old.length) {
        const seat = top(old.map((o) => ({ v: o.seat, n: o.n })))![0];
        const oldStem = top(old.filter((o) => o.seat === seat).map((o) => ({ v: o.stem, n: o.n })))![0];
        add("itemType", it.itemType, `SLUICE VALVE-${seat}-${keepStem ?? oldStem}`, "past supply", pastWhy);
        settle("PAST SUPPLY", pastWhy);
      } else if (!from) notes.push({ itemId: it.id, text: `${it.itemName}: no data sheet, no standard and no past supply says metal or resilient seated. Ask the client.`, check: true });
    }
    if (!it.moc && !covered?.has("moc")) {
      const old = top(pool.filter((p) => p.moc).map((p) => ({ v: p.moc, n: p.lines })));
      if (stdMocs.length === 1) add("moc", it.moc, stdMocs[0], "standard", named.filter((s) => s.moc).map((s) => s.label).join(", "));
      else if (old) { add("moc", it.moc, old[0], "past supply", pastWhy); settle("PAST SUPPLY", pastWhy); }
    }
    basis.set(it.id, from ?? { basis: "ENQUIRY TEXT", why: "item name" });
  }
  // One change per field: the data sheet's, which is listed first.
  const seen = new Set<string>();
  return { changes: changes.filter((c) => { const k = `${c.itemId}:${c.field}`; if (seen.has(k)) return false; seen.add(k); return true; }), notes, basis };
}

/** Stored once per run on the docket (ItemChangeLog, field BASIS_RUN). */
export interface BasisRun {
  /** Items and files the run covered: another item or file means it has to run again. */
  items: string[]; files: string[]; read: string[]; unread: string[];
  notes: SpecNote[];
  /** Items whose type changed while they already had a cost: that cost belongs to the old item until it is changed. */
  oldCost: { itemId: string; name: string; cost: string }[];
  changed: number;
}
export const BASIS_RUN = "basis:run";
/** Written when the Send button has shown a run's result once. */
export const BASIS_SHOWN = "basis:shown";
export const isSpecFile = (n: string) => /data\s*_?-?sheet|\bTDS\b|\bDS\b|[-_]DS[-_]|spec/i.test(n);

/** What a person has to look at before the offer goes; empty = nothing. */
export function basisReasons(run: BasisRun, items: { id: string; productCost: unknown }[]): string[] {
  const cost = new Map(items.map((i) => [i.id, i.productCost == null ? "" : String(Number(i.productCost))]));
  return [
    ...run.notes.filter((n) => n.check && cost.has(n.itemId)).map((n) => n.text),
    ...run.oldCost.filter((o) => cost.get(o.itemId) === o.cost).map((o) => `${o.name}: the item changed but its cost (${Math.round(Number(o.cost))}) is still the old one`),
    ...run.unread.filter(isSpecFile).map((f) => `data sheet not readable (scanned), read it by hand: ${f}`),
  ];
}
export const basisIsCurrent = (run: BasisRun | null, items: string[], files: string[]) =>
  !!run && items.every((i) => run.items.includes(i)) && files.every((f) => run.files.includes(f));
