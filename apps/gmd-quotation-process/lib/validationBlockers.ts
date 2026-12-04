// Why an item may not be set to Validation = Yes (Puja, 2026-12-01). Pure: the single, bulk and report paths
// share it, and lib/validationBlockersLoad.ts supplies the context. Commercial terms stay a docket-level check
// (lib/commercialTerms.ts).
import { isEmptyDetail } from "./detailsCheck";
import { isVaRuleViolation, actuatorMarkupShort, vaRuleRate, type VaItem } from "./vaRules";

export interface BlockerItem extends VaItem {
  itemName?: string | null;
  itemType?: string | null;
  moc?: string | null;
  pnRating?: string | null;
}
export interface BlockerCtx {
  /** Docket already sent to the party (and not revised): rule 4 does not apply. */
  sent: boolean;
  /** Rate last sent to the same party for the same item code; null for a new party / item. */
  previousRate?: number | null;
  /** The thumbnail the table shows for this item exists. */
  hasImage: boolean;
}

const num = (v: string | null | undefined) => parseFloat((v ?? "").replace(/[^0-9.]/g, ""));

export function validationBlockers(it: BlockerItem, ctx: BlockerCtx): string[] {
  const out: string[] = [];
  const missing: string[] = [];
  if (!(it.itemName ?? "").trim()) missing.push("item name");
  // CF SET child lines are system-made (same exemption as lib/detailsCheck.ts).
  if (it.itemType !== "CF SET") {
    for (const [label, v] of [["type", it.itemType], ["MOC", it.moc], ["size", it.size], ["PN", it.pnRating]] as const) {
      if (isEmptyDetail(v)) missing.push(label);
    }
  }
  if (missing.length) out.push(`${missing.join(", ")} blank`);

  if (isVaRuleViolation(it)) {
    out.push(actuatorMarkupShort(it)
      ? "actuator mark-up below 10% from DN800"
      : "VA% below the minimum, or rate above the CR rate");
  }
  // Rule 4: unsent docket, rate above the party's previous rate (a minimum-VA% rate is allowed above it).
  if (!ctx.sent && ctx.previousRate && ctx.previousRate > 0) {
    const allowed = vaRuleRate(it, ctx.previousRate);
    if (allowed !== null && num(it.quotedRate) > allowed + 0.005) out.push(`rate above the previous rate to this party (${Math.round(ctx.previousRate)})`);
  }
  if (!ctx.hasImage) out.push("no item image");
  return out;
}
