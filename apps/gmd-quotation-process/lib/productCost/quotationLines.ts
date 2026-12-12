// Product cost on the quotation lines after a product cost Apply. Pure.
// A line follows its RM code: rmItemCode (BOM / DIRECT M2M), or costRefCode when the line has no BOM ID - the same link
// "Update Product Cost" uses. Only pending dockets (offer not sent, not frozen) and lines not validated are given here.
// A line is updated only when its cost is blank or still the RM cost from before the change (it came from the RM master);
// a different figure was typed or picked by hand and is left, listed. Actuated lines: the bare valve cost is updated and
// the actuator total re-priced from it. CF set child lines have their own costing and are never touched.
import { bareValveOf } from "../actuatorCost";

export interface CostChange { code: string; oldCost: number | null; newCost: number }
export interface QLine {
  id: string; docket: string | null; itemName: string; bomId: string | null; costRefCode: string | null; rmItemCode: string | null;
  parentItemId: string | null; productCost: number | null; bareValveCost: number | null; actuatorTotal: number | null; actuated: boolean;
}
export interface LinePlan { id: string; docket: string | null; itemName: string; code: string; oldCost: number | null; newCost: number; actuated: boolean; action: "UPDATE" | "LEFT"; reason: string | null }

const near = (a: number, b: number) => Math.abs(a - b) < 0.5;
export const lineCode = (l: Pick<QLine, "bomId" | "costRefCode" | "rmItemCode">) =>
  ((!l.bomId?.trim() && l.costRefCode?.trim()) ? l.costRefCode : l.rmItemCode)?.trim().toUpperCase() || null;

export function planLineUpdates(lines: QLine[], changes: CostChange[]): LinePlan[] {
  const byCode = new Map(changes.map((c) => [c.code.trim().toUpperCase(), c]));
  const out: LinePlan[] = [];
  for (const l of lines) {
    if (l.parentItemId) continue;
    const code = lineCode(l);
    const ch = code ? byCode.get(code) : undefined;
    if (!code || !ch) continue;
    const base = l.actuated ? bareValveOf({ productCost: l.productCost, bareValveCost: l.bareValveCost, lastTotal: l.actuatorTotal }) : l.productCost;
    if (base != null && near(base, ch.newCost)) continue; // already the new cost
    const p = { id: l.id, docket: l.docket, itemName: l.itemName, code, oldCost: base, newCost: ch.newCost, actuated: l.actuated };
    if (base == null || (ch.oldCost != null && near(base, ch.oldCost))) out.push({ ...p, action: "UPDATE", reason: null });
    else out.push({ ...p, action: "LEFT", reason: `line cost ₹${Math.round(base).toLocaleString("en-IN")} is not the RM cost before (${ch.oldCost == null ? "blank" : `₹${Math.round(ch.oldCost).toLocaleString("en-IN")}`}) – typed by hand, not changed` });
  }
  return out;
}
