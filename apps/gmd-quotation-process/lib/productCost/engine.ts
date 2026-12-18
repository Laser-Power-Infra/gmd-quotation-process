// Product cost update – the rules, without I/O (run.ts loads the data and writes). Puja 12-12-2026.
//
//  Rates      CONSOLIDATED_VALVES + Tina's rate list. A row names its RM code (col U), else it is matched on type, seat,
//             PN, size, MOC and standard (attrs.ts – IS 1538 and IS 9523 never mixed); one RM item = its code is written
//             back to col U on Apply, several = listed, never guessed.
//  Quote      latest dated quote wins; a supplier quoting higher than its own earlier quote is flagged and the earlier
//             lower rate kept. USD x RBI x USD_MARKUP; New Global less NEW_GLOBAL_DISCOUNT_PCT; excluded suppliers
//             (Pappu, job workers) are never used.
//  Special    TPAV in CS = DI air valve x TPAV_DI_AIR_FACTOR + CS sluice valve (same size). Actuated = valve + actuator
//             (new wiring diagram, never old stock) + Viral gearbox + adaptor / assembly estimate (ADAPTOR_ASSEMBLY_BANDS);
//             gearbox for sluice only above SLUICE_GEARBOX_ABOVE_DN, BFV always (actuatorSelect).
//  Size order a smaller size never costs more than a bigger one of the same item: scaled down by DN ratio + flagged.
//  Checked    only items with a quotation (a CONSOLIDATED_VALVES / Tina row for them) or a BOM record (component of
//             an FG BOM, or an FG item with a BOM). Anything else (e.g. a pattern with neither) is not listed at all.
//  Reviewed   a cost from the reviewed price sheet wins over quotes and rules and is always "Will change", any scope
//             (flagged when it differs from the app's); REJECT = the
//             app's quote for that code is refused; a note without a cost shows as a flag. Never scaled by the size check.
//  Scope      only blank costs and items on pending dockets (not sent, line not validated). Everything else is shown
//             as "kept" and never written.
import { latestOffer } from "../actuatorCost";
import { type Attrs, isComponentRow, matchable, rmAttrs, sameItem, sizeGroupKey, type RmText } from "./attrs";
import { bandAmount, flag, list, num, type Settings } from "./settings";
import type { ReviewPrice } from "./review";

/** CS / DI cost ratio of Tina's butterfly rates by size (same PN when both quote one); nearest size when a size has none. */
export function csDiRatio(quotes: RawQuote[], s: Settings): (dn: number) => { ratio: number; dn: number; cs: number; di: number } | null {
  const tina = quotes.filter((q) => (q.source === "TINA" || /tangfa/i.test(q.supplier)) && q.attrs?.type === "BFV" && q.attrs.dn && !q.attrs.actuated);
  const price = (q: RawQuote) => { const p = priceQuote(q, s); return "error" in p ? null : p.inr; };
  const bySize = new Map<number, { ratio: number; dn: number; cs: number; di: number }>();
  for (const dn of new Set(tina.map((q) => q.attrs!.dn!))) {
    const at = tina.filter((q) => q.attrs!.dn === dn);
    const cs = at.filter((q) => q.attrs!.moc === "CS").map((q) => ({ q, v: price(q) })).filter((x) => x.v != null);
    const di = at.filter((q) => q.attrs!.moc === "DI").map((q) => ({ q, v: price(q) })).filter((x) => x.v != null);
    if (!cs.length || !di.length) continue;
    let best: { ratio: number; dn: number; cs: number; di: number } | null = null;
    for (const c of cs) {
      const same = di.filter((d) => d.q.attrs!.pn && d.q.attrs!.pn === c.q.attrs!.pn);
      const pool = same.length ? same : di;
      const d = pool.reduce((a, b) => (b.v! > a.v! ? b : a));
      const ratio = c.v! / d.v!;
      if (!best || ratio > best.ratio) best = { ratio, dn, cs: c.v!, di: d.v! };
    }
    if (best && best.ratio >= 1) bySize.set(dn, best);
  }
  return (dn) => {
    if (bySize.has(dn)) return bySize.get(dn)!;
    const near = [...bySize.keys()].sort((x, y) => Math.abs(x - dn) - Math.abs(y - dn))[0];
    return near == null ? null : bySize.get(near)!;
  };
}

// Real codes: RGS010008, CW1010158, RO1010020 – a letter, two letters / digits, then six digits.
export const VALID_RM_CODE = /^[A-Z][A-Z0-9]{2}[0-9]{6}$/;

export interface RawQuote {
  source: "CV" | "TINA"; row: number; code: string | null; desc: string; attrs: Attrs | null;
  rate: number; currency: "USD" | "INR"; supplier: string; offerNo: string; date: Date | null;
}
export interface RmIn extends RmText { code: string; cost: number | null; usd: number | null }
export interface Usage { pending: boolean } // on a pending docket line that is not validated
export interface ActuatorParts { parts: { label: string; amount: number | null }[]; pending: string[]; flags: string[] }
/** Supplied by run.ts (wraps actuatorSelect): the actuator side of one actuated RM item, gearbox rule included. */
export type ActuatorPricer = (rm: RmIn, attrs: Attrs, adaptorAssembly: number | null) => ActuatorParts;

export type RowStatus = "CHANGE" | "KEPT" | "NO_RATE";
export interface PlanRow {
  code: string; name: string; oldCost: number | null; newCost: number | null; oldUsd: number | null; newUsd: number | null;
  basis: string; flags: string[]; status: RowStatus; reason: string | null;
  /** From the reviewed price sheet: always Will change, written by Apply whatever the docket scope. */
  reviewed?: boolean;
}
export interface WriteBack { row: number; code: string; desc: string }
export interface Issue { source: string; row: number; reason: string }
export interface Plan {
  rows: PlanRow[]; writeBacks: WriteBack[]; issues: Issue[];
  summary: { quotesRead: number; quotesUsed: number; excluded: number; notChecked: number; reviewed: number; changes: number; kept: number; noRate: number; unchanged: number; writeBacks: number; flagged: number; issues: number };
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const inr = (n: number | null) => (n == null ? "–" : `₹${Math.round(n).toLocaleString("en-IN")}`);
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "undated");

interface Priced extends RawQuote { inr: number; usd: number | null; auto?: boolean }

/** INR of one quote, or the reason it cannot be priced. */
export function priceQuote(q: Pick<RawQuote, "rate" | "currency" | "supplier">, s: Settings): { inr: number; usd: number | null } | { error: string } {
  const ng = (s.NEW_GLOBAL_MATCH ?? "").trim().toLowerCase();
  const factor = ng && q.supplier.toLowerCase().includes(ng) ? 1 - (num(s, "NEW_GLOBAL_DISCOUNT_PCT") ?? 0) / 100 : 1;
  if (q.currency === "INR") return { inr: r2(q.rate * factor), usd: null };
  const rbi = num(s, "USD_INR_RBI");
  if (!(rbi && rbi > 0)) return { error: "USD quote – RBI rate not set in settings" };
  const usd = r2(q.rate * factor);
  return { inr: r2(usd * rbi * (num(s, "USD_MARKUP") ?? 1)), usd };
}

/** A bigger size costing this much less than the smaller one is more likely a wrong cost than a size-order slip: nothing is scaled. */
const MAX_SIZE_CUT = 0.3;
/** A rate row without an RM code may move an existing cost by at most this much. */
const MAX_AUTO_JUMP = 0.3;

export const isExcluded = (supplier: string, s: Settings) => {
  const sup = supplier.toLowerCase();
  return list(s, "EXCLUDED_SUPPLIERS").some((x) => sup.includes(x));
};

/** Latest quote wins; if that supplier quoted lower before, the earlier lower rate is kept (flagged). */
export function chooseQuote(qs: Priced[]): { q: Priced; flags: string[] } | null {
  if (!qs.length) return null;
  let latest = qs[0];
  for (const q of qs.slice(1)) if (latestOffer(latest.date, q.date)) latest = q;
  const sup = latest.supplier.trim().toLowerCase();
  const earlier = qs.filter((q) => q !== latest && q.supplier.trim().toLowerCase() === sup && q.inr < latest.inr - 0.005
    && (!latest.date || !q.date || q.date.getTime() <= latest.date.getTime()));
  if (!earlier.length) return { q: latest, flags: [] };
  const low = earlier.reduce((a, b) => (b.inr < a.inr ? b : a));
  return { q: low, flags: [`${latest.supplier || "Supplier"} quoted higher (${inr(latest.inr)} on ${day(latest.date)}, ${latest.source} row ${latest.row}) than before – earlier lower ${inr(low.inr)} (${day(low.date)}) kept`] };
}

/** A Kept row that has a different new cost: may be applied on purpose (tick, "incl. kept", or SCOPE_ALL_ITEMS). */
/** Will change with nothing to check first (no flag). */
export const readyToApply = (r: PlanRow) => r.status === "CHANGE" && r.flags.length === 0;
export const keptWithRate =(r: PlanRow) => r.status === "KEPT" && r.newCost != null && r.reason !== "same cost";

export function planProductCost(input: { quotes: RawQuote[]; rms: RmIn[]; usage: Map<string, Usage>; settings: Settings; pricer: ActuatorPricer; bomCodes: Set<string>; reviewed?: Map<string, ReviewPrice> }): Plan {
  const { quotes, rms, usage, settings: s, pricer, bomCodes } = input;
  const reviewed = input.reviewed ?? new Map<string, ReviewPrice>();
  const reviewNote = new Map<string, string>();
  const issues: Issue[] = [];
  const writeBacks: WriteBack[] = [];
  const allItems = flag(s, "SCOPE_ALL_ITEMS");
  const inScopeOf = (r: RmIn) => allItems || r.cost == null || !!usage.get(r.code)?.pending;
  const byCode = new Map(rms.map((r) => [r.code, r]));
  const attrs = new Map(rms.map((r) => [r.code, rmAttrs(r)]));
  const whole = rms.filter((r) => !isComponentRow(r) && matchable(attrs.get(r.code)!));

  // 1. Price and place every quote.
  const perCode = new Map<string, Priced[]>();
  let excluded = 0, used = 0;
  for (const q of quotes) {
    if (isExcluded(q.supplier, s)) { excluded++; continue; }
    const p = priceQuote(q, s);
    if ("error" in p) { issues.push({ source: q.source, row: q.row, reason: p.error }); continue; }
    let code = q.code;
    if (code) {
      if (!byCode.has(code)) { issues.push({ source: q.source, row: q.row, reason: `RM code ${code} not in the Raw Material master` }); continue; }
    } else {
      if (!q.attrs || !matchable(q.attrs)) { issues.push({ source: q.source, row: q.row, reason: `no RM code and type / size / MOC not readable: "${q.desc.slice(0, 80)}"` }); continue; }
      const hits = whole.filter((r) => sameItem(q.attrs!, attrs.get(r.code)!));
      if (hits.length !== 1) {
        issues.push({ source: q.source, row: q.row, reason: hits.length ? `matches ${hits.length} RM items (${hits.slice(0, 4).map((h) => h.code).join(", ")}${hits.length > 4 ? "…" : ""}) – add the RM code by hand` : `no RM item with the same type / seat / PN / size / MOC / standard: "${q.desc.slice(0, 80)}"` });
        continue;
      }
      code = hits[0].code;
      if (q.source === "CV") writeBacks.push({ row: q.row, code, desc: q.desc });
    }
    used++;
    (perCode.get(code) ?? perCode.set(code, []).get(code)!).push({ ...q, code, ...p, auto: !q.code });
  }

  // 2. Direct quotes.
  const next = new Map<string, { cost: number; usd: number | null; basis: string; flags: string[]; auto?: boolean }>();
  for (const [code, qs] of perCode) {
    const c = chooseQuote(qs);
    if (!c) continue;
    const q = c.q;
    const conv = q.currency === "USD" ? ` = $${q.usd} × ${num(s, "USD_INR_RBI")} × ${num(s, "USD_MARKUP")}` : "";
    next.set(code, { cost: q.inr, usd: q.usd, basis: `${q.source === "CV" ? "CONSOLIDATED_VALVES" : "Tina's list"} row ${q.row}: ${q.supplier || "no supplier"}${q.offerNo ? ` ${q.offerNo}` : ""} ${day(q.date)}, ${q.currency} ${q.rate}${conv}`, flags: [...c.flags], auto: q.auto });
  }
  const costOf = (code: string) => next.get(code)?.cost ?? byCode.get(code)?.cost ?? null;
  const find = (pred: (a: Attrs) => boolean) => whole.filter((r) => pred(attrs.get(r.code)!));

  // 3. TPAV in CS = DI air valve x factor + CS sluice valve, same size (and PN when both say one).
  const tpavFactor = num(s, "TPAV_DI_AIR_FACTOR") ?? 1.5;
  const checked = (code: string) => perCode.has(code) || bomCodes.has(code) || reviewed.has(code);
  const targets = whole.filter((r) => checked(r.code));
  for (const r of targets) {
    const a = attrs.get(r.code)!;
    if (a.type !== "TPAV" || a.moc !== "CS" || a.actuated) continue;
    const pnOk = (b: Attrs) => !a.pn || !b.pn || a.pn === b.pn;
    const pickLow = (rows: RmIn[]) => rows.filter((x) => costOf(x.code) != null).sort((x, y) => costOf(x.code)! - costOf(y.code)!)[0] ?? null;
    const air = pickLow(find((b) => b.type === "AIR VALVE" && b.moc === "DI" && b.dn === a.dn && !b.actuated && pnOk(b)));
    const sv = pickLow(find((b) => b.type === "SLUICE VALVE" && b.moc === "CS" && b.dn === a.dn && !b.actuated && pnOk(b)));
    const prev = next.get(r.code);
    if (!air || !sv) {
      next.delete(r.code);
      next.set(r.code, { cost: NaN, usd: null, basis: "TPAV (CS) rule", flags: [`TPAV (CS) DN${a.dn}: no costed ${!air ? "DI air valve" : "CS sluice valve"} of the same size – not costed`] });
      continue;
    }
    const cost = r2(costOf(air.code)! * tpavFactor + costOf(sv.code)!);
    next.set(r.code, {
      cost, usd: null, basis: `TPAV (CS) = DI air valve ${air.code} ${inr(costOf(air.code))} × ${tpavFactor} + CS sluice ${sv.code} ${inr(costOf(sv.code))}`,
      flags: prev && Number.isFinite(prev.cost) ? [`direct quote ${inr(prev.cost)} ignored – TPAV (CS) rule applies`] : [],
    });
  }

  // 3b. Cast steel with no quote (Puja, 18 Dec 2026). Sluice: New Global / Debu-da quotes only (direct quotes above).
  //     Butterfly: above DN500 = DI x 2; up to DN500 = DI x (CS / DI ratio of Tina's rates, nearest size). Others = DI x 3.
  //     TPAV whose CS rule above found no parts also falls back to DI x 3. Remarks carry the working.
  const tinaRatio = csDiRatio(quotes, s);
  for (const r of whole) {
    const a = attrs.get(r.code)!;
    if (a.moc !== "CS" || a.actuated || !a.dn || !a.type) continue;
    if (a.type === "SLUICE VALVE") continue;
    const cur = next.get(r.code);
    if (cur && Number.isFinite(cur.cost)) continue;
    if (!cur && byCode.get(r.code)!.cost != null) continue;
    const di = find((b) => b.type === a.type && b.moc === "DI" && b.dn === a.dn && !b.actuated && (!a.seat || !b.seat || a.seat === b.seat))
      .filter((x) => costOf(x.code) != null)
      .sort((x, y) => costOf(y.code)! - costOf(x.code)!)[0] ?? null;
    if (!di) continue;
    const diCost = costOf(di.code)!;
    let factor = 3, why = "CS = DI x 3";
    if (a.type === "BFV") {
      if (a.dn > 500) { factor = 2; why = "CS butterfly above DN500 = DI x 2"; }
      else {
        const t = tinaRatio(a.dn);
        if (!t) continue;
        factor = t.ratio; why = `CS butterfly = DI x ${t.ratio.toFixed(2)} (Tina DN${t.dn}: CS ${inr(t.cs)} / DI ${inr(t.di)})`;
      }
    }
    next.set(r.code, { cost: r2(diCost * factor), usd: null, basis: `${why}; DI ${di.code} ${inr(diCost)}`, flags: [] });
  }

  // 4. Actuated = bare valve (same item, not actuated) + actuator + Viral gearbox + adaptor / assembly estimate.
  const bands = s.ADAPTOR_ASSEMBLY_BANDS ?? "";
  for (const r of targets) {
    const a = attrs.get(r.code)!;
    if (!a.actuated) continue;
    const bare = find((b) => !b.actuated && b.type === a.type && b.seat === a.seat && b.pn === a.pn && b.dn === a.dn && b.moc === a.moc && b.std === a.std)
      .filter((x) => costOf(x.code) != null);
    const valve = bare.sort((x, y) => costOf(x.code)! - costOf(y.code)!)[0] ?? null;
    const extra = bandAmount(bands, a.dn);
    const act = pricer(r, a, extra);
    const pending = [...(valve ? [] : ["bare valve (same item without actuator) has no cost"]), ...(extra == null ? ["no adaptor / assembly band for this size"] : []), ...act.pending];
    if (pending.length) { next.set(r.code, { cost: NaN, usd: null, basis: "Actuated rule", flags: [`Actuated: ${pending.join("; ")} – not costed`, ...act.flags] }); continue; }
    const parts = [{ label: `Valve ${valve!.code}`, amount: costOf(valve!.code)! }, ...act.parts];
    const cost = r2(parts.reduce((t, p) => t + (p.amount ?? 0), 0));
    next.set(r.code, { cost, usd: null, basis: `Actuated = ${parts.map((p) => `${p.label} ${inr(p.amount)}`).join(" + ")}`, flags: act.flags });
  }

  // 4b. Reviewed prices (a person's figure) win over quotes and the TPAV / actuated rules.
  for (const [code, rv] of reviewed) {
    if (!byCode.has(code)) { issues.push({ source: "REVIEW", row: 0, reason: `${code} is not in the Raw Material master` }); continue; }
    const prev = next.get(code);
    const note = rv.note && !/^matches app/i.test(rv.note) ? [`Review: ${rv.note}`] : [];
    if (rv.cost != null) {
      const differs = prev && Number.isFinite(prev.cost) && Math.abs(prev.cost - rv.cost) >= 0.5 ? [`Reviewed ${inr(rv.cost)} differs from the app's ${inr(prev.cost)} (${prev.basis.slice(0, 60)})`] : [];
      next.set(code, { cost: rv.cost, usd: rv.usd, basis: `Reviewed price${rv.basis ? `: ${rv.basis}` : ""}`, flags: [...differs, ...note] });
    } else if (rv.reject) {
      next.set(code, { cost: NaN, usd: null, basis: prev?.basis ? `refused: ${prev.basis}` : "", flags: [`Review: ${rv.note}`] });
    } else if (rv.note) reviewNote.set(code, rv.note);
  }
  const reviewedCost = (code: string) => reviewed.get(code)?.cost != null;

  // 5. Size order within the same item (all but size): from the biggest down, a smaller one above the cheapest bigger one is scaled.
  if (flag(s, "SIZE_ORDER_CHECK")) {
    const groups = new Map<string, RmIn[]>();
    for (const r of targets) { const k = sizeGroupKey(attrs.get(r.code)!); (groups.get(k) ?? groups.set(k, []).get(k)!).push(r); }
    for (const g of groups.values()) {
      if (g.length < 2) continue;
      g.sort((x, y) => attrs.get(y.code)!.dn! - attrs.get(x.code)!.dn!);
      let floor: { code: string; dn: number; cost: number } | null = null;
      for (const r of g) {
        const dn = attrs.get(r.code)!.dn!;
        const n = next.get(r.code);
        const c = n && Number.isFinite(n.cost) ? n.cost : byCode.get(r.code)!.cost;
        if (c == null) continue;
        if (floor && dn < floor.dn && c > floor.cost + 0.005) {
          const scaled = r2(floor.cost * dn / floor.dn);
          const msg = `Size order: DN${dn} ${inr(c)} is above DN${floor.dn} ${floor.code} ${inr(floor.cost)}`;
          const tooDeep = floor.cost < c * (1 - MAX_SIZE_CUT);
          const mayWrite = inScopeOf(byCode.get(r.code)!) && !reviewedCost(r.code) && !tooDeep;
          if (mayWrite) {
            next.set(r.code, { cost: scaled, usd: null, basis: `${n?.basis ?? "cost on file"} → scaled to DN${floor.dn} × ${dn}/${floor.dn}`, flags: [...(n?.flags ?? []), `${msg} – scaled down to ${inr(scaled)}`] });
            floor = { code: r.code, dn, cost: scaled };
          } else {
            next.set(r.code, { cost: n?.cost ?? c, usd: n?.usd ?? null, basis: n?.basis ?? "cost on file", flags: [...(n?.flags ?? []), `${msg} – check (${reviewedCost(r.code) ? "reviewed price" : tooDeep ? `one of the two costs looks wrong` : "item not in scope"}, not scaled)`] });
          }
          continue;
        }
        if (!floor || c < floor.cost) floor = { code: r.code, dn, cost: c };
      }
    }
  }

  // 6. Rows: what would change, what is kept and why, and valve items with a blank cost but no rate.
  const rows: PlanRow[] = [];
  let unchanged = 0;
  for (const r of rms) {
    const n = next.get(r.code);
    const name = r.itemNameAuto || r.itemNameDerived || "";
    const inScope = inScopeOf(r);
    if (!n) {
      // Only an item with a BOM record and no usable rate is worth listing; one with neither quotation nor BOM is not checked.
      const rn = reviewNote.get(r.code);
      if (r.cost == null && (bomCodes.has(r.code) || rn)) rows.push({ code: r.code, name, oldCost: null, newCost: null, oldUsd: r.usd, newUsd: null, basis: bomCodes.has(r.code) ? "In a BOM" : "", flags: [perCode.has(r.code) ? "Quotation rows found but none usable" : "No quotation in CONSOLIDATED_VALVES / Tina's list / reviewed prices", ...(rn ? [`Review: ${rn}`] : [])], status: "NO_RATE", reason: null });
      continue;
    }
    if (!Number.isFinite(n.cost)) { rows.push({ code: r.code, name, oldCost: r.cost, newCost: null, oldUsd: r.usd, newUsd: null, basis: n.basis, flags: n.flags, status: "NO_RATE", reason: null }); continue; }
    const same = r.cost != null && Math.abs(r.cost - n.cost) < 0.5 && (n.usd == null || n.usd === r.usd);
    if (same && !n.flags.length) { unchanged++; continue; }
    const rv = reviewedCost(r.code);
    // Matched by description, not by RM code: a big jump is as likely a wrong match, so a person decides.
    const jump = !!n.auto && r.cost != null && Math.abs(n.cost - r.cost) > r.cost * MAX_AUTO_JUMP;
    const status: RowStatus = same ? "KEPT" : (inScope && !jump) || rv ? "CHANGE" : "KEPT";
    const reason = same ? "same cost" : jump && !rv ? "rate row has no RM code and differs by more than 30% – check, then put the RM code in the sheet" : inScope || rv ? null : "cost on file and not on a pending docket (sent dockets / validated lines are never changed)";
    // An INR rate leaves the USD COST on file as it is: said, so nobody reads the old USD as today's.
    const rn = reviewNote.get(r.code);
    const flags = [...n.flags, ...(status === "CHANGE" && n.usd == null && r.usd != null ? [`USD cost on file (${r.usd}) kept – the new cost is not from a USD quote`] : []), ...(rn && !/^matches app/i.test(rn) ? [`Review: ${rn}`] : [])];
    rows.push({ code: r.code, name, oldCost: r.cost, newCost: n.cost, oldUsd: r.usd, newUsd: n.usd ?? (status === "CHANGE" ? r.usd : null), basis: n.basis, flags, status, reason, ...(rv ? { reviewed: true } : {}) });
  }
  rows.sort((a, b) => (a.status === b.status ? a.code.localeCompare(b.code) : a.status === "CHANGE" ? -1 : b.status === "CHANGE" ? 1 : a.status.localeCompare(b.status)));
  // A col U write-back only for codes whose cost this run may set or that already match; never two codes into one row.
  const wb = [...new Map(writeBacks.map((w) => [w.row, w])).values()];
  return {
    rows, writeBacks: wb, issues,
    summary: {
      quotesRead: quotes.length, quotesUsed: used, excluded, notChecked: rms.filter((r) => !checked(r.code)).length, reviewed: reviewed.size,
      changes: rows.filter((x) => x.status === "CHANGE").length, kept: rows.filter((x) => x.status === "KEPT").length,
      noRate: rows.filter((x) => x.status === "NO_RATE").length, unchanged, writeBacks: wb.length,
      flagged: rows.filter((x) => x.flags.length).length, issues: issues.length,
    },
  };
}
