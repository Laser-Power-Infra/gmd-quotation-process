import {
  computeBoltLengthMm,
  computeFlangeWeightKg,
  hexBoltWeightKg,
  hexNutWeightKg,
  parseNumber,
  resolveMocDensity,
  resolveNominalBoltDiameter,
  washerWeightKg,
} from "./technical/formulas";

/**
 * "CF set" = companion flanges + gaskets + bolts + nuts + washers for a valve, priced at
 * quote time from the Technical Flange master and per-kg rates (CF_* lookup types).
 * Pure: the DB reads/writes live in lib/cfSetItem.ts.
 */

/** First number in free text: "DN 50", "50MM", "PN-10/16" -> "50"/"50"/"10". */
export function firstNumberKey(value: string | null | undefined): string | null {
  return /[0-9]+(?:\.[0-9]+)?/.exec(String(value ?? ""))?.[0] ?? null;
}

/** Every rating in the text, highest first: "PN-10/16" -> ["16", "10"]. The valve is supplied for the higher one. */
export function pnKeys(value: string | null | undefined): string[] {
  return [...new Set(String(value ?? "").match(/[0-9]+(?:\.[0-9]+)?/g) ?? [])].sort((a, b) => Number(b) - Number(a));
}

/** Rs/kg used for SS304 nuts, bolts and washers until CF_FASTENER_RATE SS is filled (Puja Agarwal, 16 Dec 2026). */
export const DEFAULT_SS_FASTENER_RATE = 350;

/**
 * Rs/kg of nuts, bolts and washers by material. SS never falls back to the SS casting
 * rate: that is the price of a casting, not of a fastener. GI and MS have no casting,
 * so a rate typed for them on the Raw Material page is the fastener rate.
 */
export function fastenerRates(own: Record<string, string>, casting: Record<string, string>): Record<string, number> {
  const out: Record<string, number> = { SS: DEFAULT_SS_FASTENER_RATE };
  const take = (src: Record<string, string>, keys: string[]) => {
    for (const k of keys) {
      const n = parseNumber(src[k]);
      if (n != null && n > 0) out[k] = n;
    }
  };
  take(casting, ["GI", "MS"]);
  take(own, Object.keys(own));
  return out;
}

/** Material asked for in the fastener words themselves: "SS spindle ... GI bolts" is GI, "SS304 nut-bolts" is SS. */
export function fastenerMaterial(itemText: string): "SS" | "AS" | "GI" {
  const part = String.raw`(?:nuts?|bolts?|studs?|washers?|fasteners?)`;
  const ss = String.raw`(?:S\.?S\.?|stainless(?:\s*steel)?)[\s-]*(?:3\d\d|A2|A4)?`;
  if (new RegExp(String.raw`\b${ss}[\s-]+(?:hex\s+)?${part}\b`, "i").test(itemText)) return "SS";
  if (new RegExp(String.raw`\b${part}\b[^,;.]{0,25}\b${ss}(?![a-z0-9])`, "i").test(itemText)) return "SS";
  if (/\bAS\s+(?:nuts?|bolts?|studs?|fasteners?)\b/.test(itemText) || /\bB7\b/i.test(itemText)) return "AS";
  return "GI";
}

const MOC_ALIASES: Record<string, string> = {
  "CAST IRON": "CI",
  "DUCTILE IRON": "DI",
  "CARBON STEEL": "CS",
  "CAST STEEL": "CS",
  "STAINLESS STEEL": "SS",
  "MILD STEEL": "MS",
  "GALVANIZED IRON": "GI",
  GALVANIZED: "GI",
  GALVANISED: "GI",
};

/** "C.I." / "Cast Iron" / "CI" all collapse to "CI". */
export function mocKey(value: string | null | undefined): string {
  const n = String(value ?? "").trim().toUpperCase().replace(/\./g, "").replace(/\s+/g, " ");
  return MOC_ALIASES[n] ?? n;
}

/** Items store combined MOCs ("DUCTILE IRON/CAST IRON"): each half is acceptable. */
export function mocKeys(value: string | null | undefined): Set<string> {
  return new Set(String(value ?? "").split("/").map((p) => mocKey(p)).filter(Boolean));
}

const STANDALONE_TYPES = new Set(["COMPANION FLANGE", "GASKET", "BOLTS OR NUTS"]);
// Only an explicit request counts: "with flanged ends", "bonnet gasket" or "bolts & nuts" describe the valve's own build.
const CF_FLANGE_TEXT = /with\s+(?:companion\s+)?flanges?\b|\bC\.?F\b/i;
const WITH = String.raw`\bwith\s+(?:(?:SS|GI|AS|MS|stainless\s+steel|rubber|SS\s*3\d\d|companion)[\s-]+)*`;
const FASTENER = String.raw`(?:fasteners?|nuts?\s*(?:&|and|,|-)?\s*bolts?|bolts?\s*(?:&|and|,|-)\s*nuts?)`;
const FASTENER_TEXT = new RegExp(String.raw`${WITH}(?:gaskets?\s*(?:&|and|,)\s*(?:SS\s+|GI\s+)?)?${FASTENER}\b`, "i");
const GASKET_TEXT = new RegExp(String.raw`${WITH}(?:${FASTENER}\s*(?:&|and|,)\s*(?:rubber\s+)?)?gaskets?\b`, "i");

/**
 * Party text on a valve -> the Others ticks it asks for: flanges ("CF", "with companion flanges") tick
 * "flange" = the full set; "with nut bolts & gaskets" ticks only those parts, so no companion flange is priced.
 */
export function detectCfSet(itemName: string | null | undefined, itemType: string | null | undefined): string[] {
  const type = String(itemType ?? "").toUpperCase();
  if (!/VALVE|TPAV/.test(type) || STANDALONE_TYPES.has(type)) return [];
  const text = String(itemName ?? "");
  if (CF_FLANGE_TEXT.test(text)) return ["flange"];
  return [...(GASKET_TEXT.test(text) ? ["gasket"] : []), ...(FASTENER_TEXT.test(text) ? ["nut and bolt"] : [])];
}

export type CfFlangeRow = {
  rowIndex: number;
  size: string | null;
  moc: string | null;
  pnRatingClass: string | null;
  standards: string | null;
  idMm: string | null;
  odMm: string | null;
  pcdMm: string | null;
  noOfHoleNos: string | null;
  holeDia: string | null;
  thicknessOfFlange: string | null;
  totalWeightKg: string | null;
};

export type CfRates = {
  flange: Record<string, number>;
  fastener: Record<string, number>;
  gasket: Record<string, number>;
  machining: Record<string, number>;
};

export type CfItem = {
  size: string | null;
  pnRating: string | null;
  moc: string | null;
  itemType: string | null;
  itemName: string;
  others: string[];
};

export type CfLine = {
  part: string;
  qty: number;
  unitKg: number;
  rateKey: string;
  rate: number;
  machining?: number;
  unitCost: number;
  cost: number;
};

export type CfResult = {
  lines: CfLine[];
  total: number;
  missing: string[];
  flangeMoc: string;
  flangeRowIndex: number | null;
  standardAssumed: boolean;
};

const GASKET_T_MM = 3;
// shortcut: CAF uses the rubber density (1.5); give CAF its own density if the rate is per-kg of a heavier sheet.
const GASKET_DENSITY = 1.5;

const r2 = (n: number) => Number(n.toFixed(2));

/** Ring gasket kg: OD = PCD - hole dia, ID = flange ID, 3 mm, 1.5 g/cc. Null when a dimension is missing. */
export function gasketWeightKg(row: Pick<CfFlangeRow, "idMm" | "pcdMm" | "holeDia">): number | null {
  const id = parseNumber(row.idMm);
  const pcd = parseNumber(row.pcdMm);
  const hole = parseNumber(row.holeDia);
  if (id == null || pcd == null || hole == null) return null;
  const od = pcd - hole;
  const kg = ((Math.PI / 4) * (od * od - id * id) * GASKET_T_MM * GASKET_DENSITY) / 1e6;
  return kg > 0 ? kg : null;
}

/** Flange-tab gasket columns: weight (3 dp) and cost at the RUBBER rate; blank when not computable. */
export function gasketFields(row: Pick<CfFlangeRow, "idMm" | "pcdMm" | "holeDia">, rubberRate: number | null) {
  const kg = gasketWeightKg(row);
  return {
    gasketWeightKg: kg != null ? kg.toFixed(3) : "",
    gasketCost: kg != null && rubberRate ? (kg * rubberRate).toFixed(2) : "",
  };
}

function machiningBand(size: string | null): string | null {
  const n = parseNumber(firstNumberKey(size));
  if (n == null) return null;
  return n <= 100 ? "<=100" : n <= 300 ? "150-300" : n <= 600 ? "350-600" : ">600";
}

export function computeCfSet(
  item: CfItem,
  flangeRows: CfFlangeRow[],
  rates: CfRates,
  densities: ReadonlyMap<string, number>,
  opts?: { flangeMoc?: string },
): CfResult {
  const wants = item.others.map((o) => String(o).toUpperCase());
  const full = wants.some((o) => o.includes("FLANGE")); // one "flange" tick = the full set
  const wantGasket = full || wants.some((o) => o.includes("GASKET"));
  const wantFasteners = full || wants.some((o) => o.includes("BOLT") || o.includes("NUT"));
  // Flange MOC: MS (she wrote "MS/CS"), SS for SS valves; the child item's MOC can override.
  const flangeMoc = opts?.flangeMoc ? mocKey(opts.flangeMoc) : mocKeys(item.moc).has("SS") ? "SS" : "MS";
  const out: CfResult = { lines: [], total: 0, missing: [], flangeMoc, flangeRowIndex: null, standardAssumed: false };
  if (!full && !wantGasket && !wantFasteners) return out;

  const sizeKey = firstNumberKey(item.size);
  const pns = pnKeys(item.pnRating);
  const isClass = /class|#|lb/i.test(item.pnRating ?? "");
  const itemText = item.itemName ?? "";
  // IS 1538 unless the enquiry names another drilling: IS 9523 has more holes on some sizes.
  const std = isClass ? "16.5" : /\b9523\b/.test(itemText) && !/\b1538\b/.test(itemText) ? "9523" : "1538";
  const label = `DN${sizeKey ?? "?"} ${item.pnRating ?? "no PN"}`;
  if (sizeKey === null || pns.length === 0) {
    out.missing.push(`Size or PN rating missing on the valve (${label})`);
    return out;
  }

  // The master holds the IS 1538 drilling on its CI/DI rows only, so the MOC ranks the rows
  // (flange MOC, then the valve's own) and never rules one out: holes, PCD and thickness are the same.
  const valveMocs = mocKeys(item.moc);
  const mocRank = (r: CfFlangeRow) => {
    const k = mocKeys(r.moc);
    return k.has(flangeMoc) ? 0 : [...valveMocs].some((m) => k.has(m)) ? 1 : 2;
  };
  const sameSize = flangeRows.filter((r) => firstNumberKey(r.size) === sizeKey && pns.includes(firstNumberKey(r.pnRatingClass) ?? ""));
  const hasStd = sameSize.some((r) => (r.standards ?? "").trim() !== "");
  const pnRank = (r: CfFlangeRow) => pns.indexOf(firstNumberKey(r.pnRatingClass) ?? "");
  // shortcut: several rows left (e.g. FF vs RF) -> lowest rowIndex; add flangeType matching if they differ in weight.
  const row = (hasStd ? sameSize.filter((r) => (r.standards ?? "").toLowerCase().includes(std)) : sameSize)
    .sort((a, b) => pnRank(a) - pnRank(b) || mocRank(a) - mocRank(b) || a.rowIndex - b.rowIndex)[0];
  if (!row) {
    out.missing.push(`No flange master row for ${label}${hasStd ? ` with standard ${isClass ? "ASME B16.5" : `IS ${std}`}` : ""}`);
    return out;
  }
  out.flangeRowIndex = row.rowIndex;
  out.standardAssumed = !hasStd;

  // An air valve stands on one flange; every other flanged valve is bolted on both sides.
  const sides = /\bTPAV\b|AIR\s*VALVE/i.test(item.itemType ?? "") ? 1 : 2;
  const holes = parseNumber(row.noOfHoleNos);
  const rate = (table: Record<string, number>, name: string, key: string): number | null => {
    const v = table[key];
    if (v !== undefined && v > 0) return v;
    out.missing.push(`${name} ${key}`);
    return null;
  };
  const add = (part: string, qty: number, unitKg: number, rateKey: string, rateVal: number, machining = 0) => {
    const unitCost = unitKg * rateVal + machining;
    out.lines.push({
      part, qty, unitKg: Number(unitKg.toFixed(4)), rateKey, rate: rateVal,
      ...(machining ? { machining } : {}), unitCost: r2(unitCost), cost: r2(qty * unitCost),
    });
  };

  if (full) {
    // The master weight is for the row's own material; another MOC's row gives the dimensions only.
    const stored = mocKeys(row.moc).has(flangeMoc) ? parseNumber(row.totalWeightKg) : null;
    const kg =
      stored && stored > 0
        ? stored
        : computeFlangeWeightKg(
            { odMm: row.odMm, idMm: row.idMm, noOfHoleNos: row.noOfHoleNos, holeDia: row.holeDia, thicknessOfFlange: row.thicknessOfFlange },
            resolveMocDensity(flangeMoc, densities),
          )?.weightKg ?? null;
    const r = rate(rates.flange, "CF_FLANGE_RATE", flangeMoc);
    if (kg == null) out.missing.push(`Flange weight (master blank, no density/dimensions) for ${label} ${flangeMoc}`);
    else if (r != null) {
      const band = machiningBand(item.size);
      add("CF", sides, kg, flangeMoc, r, (band && rates.machining[band]) || 0);
    }
  }

  if (wantFasteners) {
    // Weights come from the drilling itself, not from the master's stored columns, so they can never lag behind it.
    const key = fastenerMaterial(itemText);
    const dia = resolveNominalBoltDiameter(row.holeDia);
    const length = computeBoltLengthMm(row.thicknessOfFlange);
    const density = resolveMocDensity(key, densities) ?? (key === "SS" ? 7.93 : 7.85);
    // Wafer: one stud passes both flanges, so it is priced as a double-length bolt with a nut at each end.
    const wafer = /wafer/i.test(itemText) && /BUTTERFLY/i.test(item.itemType ?? "");
    const boltKg = hexBoltWeightKg(dia, length == null ? null : wafer ? length * 2 : length, density);
    const nutKg = hexNutWeightKg(dia, density);
    const washerKg = washerWeightKg(dia, density);
    const r = rate(rates.fastener, "CF_FASTENER_RATE", key);
    if (holes == null || boltKg == null || nutKg == null || washerKg == null) out.missing.push(`Hole count, hole dia or flange thickness blank in master for ${label}`);
    else if (r != null) {
      const bolts = wafer ? holes : holes * sides;
      const nuts = wafer ? holes * 2 : bolts;
      add(`Bolts M${dia}x${wafer ? length! * 2 : length}`, bolts, boltKg, key, r);
      add("Nuts", nuts, nutKg, key, r);
      add("Washers", holes * 2 * (wafer ? 1 : sides), washerKg, key, r);
    }
  }

  if (wantGasket) {
    const kg = gasketWeightKg(row);
    const key = /\bCAF\b/i.test(itemText) ? "CAF" : "RUBBER";
    const r = rate(rates.gasket, "CF_GASKET_RATE", key);
    if (kg == null) out.missing.push(`Gasket dimensions (ID/PCD/hole dia) blank in master for ${label}`);
    else if (r != null) add("Gaskets", sides, kg, key, r);
  }

  out.total = r2(out.lines.reduce((s, l) => s + l.cost, 0));
  return out;
}
