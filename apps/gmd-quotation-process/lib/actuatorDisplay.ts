// What we show about an actuated item's actuator (dashboard chip, offer PDF and Excel): one pure function so they cannot disagree. No DB.
import { isActuated } from "./actuatorCost";
import { isSinglePhase } from "./actuatorSelect";
import { matchItemType } from "./itemTypePatterns";
import { actRate, actVaOfSize, isActuatorOnly, splitLoadedCost } from "./vaRules";

type Unit = { source?: unknown; make?: unknown; model?: unknown; rpm?: unknown; ratio?: unknown } | null | undefined;
interface Selection { status?: unknown; topFlange?: unknown; time?: unknown; act?: Unit; gb?: Unit }

const words = (...xs: unknown[]) => xs.map((x) => String(x ?? "").trim()).filter(Boolean).join(" ");
// shortcut: an item without a selection prints the model cut from its code ("ACT-AU-SA14.2" -> "SA14.2", no flange); drop when every actuated item has a selection.
const codeModel = (code: string) => code.replace(/^(?:ACT|GB)-[A-Z]{2}-/, "");

export type ActuatorItem = Parameters<typeof isActuated>[0] & {
  actuatorMake?: string | null; itemName?: string | null; cost?: unknown; size?: string | null;
  actPt?: boolean | null; // per-line position transmitter choice; null = decide from the item text
};

/** The standard functionalities of every actuator we offer (Puja, 17 Nov: "as per client data sheet"). Change the wording here only. */
export const ACT_FUNCTIONS = {
  partTurn: "Type: Integral, electric part-turn", // butterfly valve
  multiTurn: "Type: Integral, electric multi-turn", // every other valve type
  power3: "Power supply: 415 V, 3 phase, 50 Hz",
  power1: "Power supply: 230 V, 1 phase, 50 Hz", // the item text says single phase
  limit: "Limit switches: 2 nos (2NO + 2NC)",
  torque: "Torque switches: 2 nos (2NO + 2NC)",
  mode: "Operating mode: Local & Remote",
  pt: "Position transmitter: 4–20 mA", // when the line's PT choice is With PT, or (choice blank) the item text says "with PT" / "position transmitter"
  handwheel: "Handwheel for manual override", // Puja's 28 Nov example; every actuator has one
};

/** Offer price line (Puja's open Q2, defaults here): `show: false` prints no price; `label` / `suffix` are the wording around the figure. */
export const ACT_PRICE = { show: true, label: "Actuator price (included in rate)", suffix: "per unit" };

const inr = (n: number) => `Rs ${Math.round(n).toLocaleString("en-IN")}`;

/**
 * Actuator facts of an item, or null when it is not actuated. `price` is the selling portion of the actuator per unit
 * (actuator cost x 1.05, x 1.10 from DN800, as in vaRules), null when pending, refer-OEM, typed by hand or unpriced.
 */
export function actuatorFacts(it: ActuatorItem) {
  if (!isActuated(it)) return null;
  const bd = it.actuatorBreakdown as { selection?: Selection; pending?: string[]; manualTotal?: number } | null | undefined;
  const sel = bd?.selection;
  const oem = sel?.status === "OEM RFQ";
  let act: string | null | undefined, gb: string | null | undefined;
  if (sel) {
    act = oem ? "to be confirmed by OEM" : words(sel.act?.make, sel.act?.model, sel.act?.rpm != null ? `@${sel.act.rpm} rpm` : ""); // rpm / ratio / time: blank on selections stored before 20 Nov
    // The selection has no gearbox make: source "viral" is the Viral block of the master.
    gb = sel.gb && words(sel.gb.source === "viral" ? "Viral" : null, sel.gb.model, sel.gb.ratio && `(${sel.gb.ratio})`);
  } else {
    act = it.actCode && words(it.actuatorMake, codeModel(it.actCode)); // a make without a code is only the default
    gb = it.gbCode && codeModel(it.gbCode);
  }
  const flange = words(sel?.topFlange);
  const time = typeof sel?.time === "number" ? `${sel.time.toFixed(2)} min` : "";
  const line = [act && `Actuator: ${act}`, gb && `Gearbox: ${gb}`, flange && `Top flange: ${flange}`, time && `Operating time: ${time}`].filter(Boolean).join(" | ") || null;

  const text = it.itemName ?? "";
  // An ACTUATOR line has no valve type of its own: read from the item name, as deriveMapKey does.
  const type = (it.itemType ?? "").trim().toUpperCase() === "ACTUATOR" ? matchItemType(text) : it.itemType;
  const F = ACT_FUNCTIONS;
  const pt = it.actPt ?? /\bwith\s+PT\b|\bposition\s+transmitter/i.test(text);
  const functions = [
    (type ?? "").trim().toUpperCase() === "BUTTERFLY VALVE" ? F.partTurn : F.multiTurn,
    isSinglePhase(text) ? F.power1 : F.power3, F.limit, F.torque, F.mode, pt && F.pt, F.handwheel,
  ].filter(Boolean) as string[];

  const pending = !!bd?.pending?.length;
  const cost = Number(it.cost);
  let price: number | null = null;
  if (!oem && !pending && bd?.manualTotal == null && cost > 0) {
    // An ACTUATOR line has no valve portion: its whole cost is the actuator.
    const s = isActuatorOnly(it) ? { valveCost: 0, actCost: cost, actVa: actVaOfSize(it.size) } : splitLoadedCost(it, cost);
    if (s.actCost > 0) price = actRate(s);
  }
  return {
    act: act || null, gb: gb || null, line, functions, price, priceText: price == null ? null : inr(price),
    pending, pendingFirst: bd?.pending?.[0] ?? null, oem, byHand: bd?.manualTotal != null,
  };
}
