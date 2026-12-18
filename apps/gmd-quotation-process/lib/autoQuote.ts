/**
 * First quotation sent by the app itself (Puja Agarwal, 17 Dec 2026), pure rules. lib/autoQuote-server.ts runs them.
 *   - Every item costed and passing the validation checks: goes in the next office-hours run.
 *   - Some items without a cost: the app waits for them, and before 24 hours are over sends the rest without them.
 *   - Anything else that fails a check holds the whole docket for a person; nothing is dropped from the offer for it.
 */
import { inOfficeHours } from "./waMessages";

export interface AutoItem { id: string; name: string; quantity: number; cost: number | null; quotedRate: number | null; validation: string | null; blockers: string[]; warnings: string[] }
/** `pending` = made before the switch was turned on: it goes only complete, never with items left out. */
export interface AutoDocket { createdAt: Date; holds: string[]; items: AutoItem[]; pending?: boolean }
export interface AutoPlan { action: "SEND" | "WAIT" | "HOLD"; reasons: string[]; sendIds: string[]; leftOut: string[] }

const HOUR = 3_600_000;
export const LIMIT_HOURS = 24;
/** Most mails in one hourly run, so a wrong rule is seen before everything has gone. */
export const MAX_PER_RUN = 10;
/** "Not to be quoted", "do not quote", "don't send quotation" in the enquiry mail: somebody here decided against it. */
export const saysDoNotQuote = (text: string | null | undefined): boolean =>
  /\b(?:not\s+to\s+be\s+quoted|(?:do\s+not|don['’]?t|need\s+not|no\s+need\s+to)\s+(?:quote|send\s+(?:the\s+|any\s+)?(?:quote|quotation|offer)))\b/i.test(text ?? "");
/** A rate far below the contract rate of the same item code is a wrong cost (a gearbox only, an old price), never a good offer. */
export const LOW_VS_CONTRACT = 0.6;
export const tooLowVsContract = (rate: number | null, contract: number | null): string | null =>
  rate! > 0 && contract! > 0 && rate! < LOW_VS_CONTRACT * contract! ? `rate ${Math.round(rate!)} is far below the contract rate ${Math.round(contract!)}` : null;

/** Start of the next hourly run that falls in office hours, after the one at `now`. */
export function nextRun(now: Date): Date {
  let t = new Date(now.getTime() + HOUR);
  while (!inOfficeHours(t)) t = new Date(t.getTime() + HOUR);
  return t;
}

export function planAutoQuote(d: AutoDocket, now: Date): AutoPlan {
  const items = d.items.filter((i) => i.quantity > 0);
  const costed = items.filter((i) => i.cost !== null && i.cost > 0);
  const leftOut = items.filter((i) => !costed.includes(i)).map((i) => i.name);
  const plan = (action: AutoPlan["action"], reasons: string[]): AutoPlan => ({ action, reasons, sendIds: costed.map((i) => i.id), leftOut });

  const reasons = [...d.holds];
  if (items.length < d.items.length) reasons.push(`quantity blank: ${d.items.filter((i) => !(i.quantity > 0)).map((i) => i.name).join(", ")}`);
  for (const i of costed) {
    // A missing photo never stops an offer (Puja, 18 Dec 2026: offers are not to be held).
    const why = [...i.blockers, ...i.warnings].filter((w) => w !== "no item image");
    if (!(i.quotedRate! > 0)) why.push("no quoted rate");
    if (i.validation === "No") why.push("Validation set to No");
    if (why.length) reasons.push(`${i.name}: ${why.join("; ")}`);
  }
  if (reasons.length) return plan("HOLD", reasons);
  if (items.length === 0) return plan("HOLD", ["no items"]);

  // Pending dockets are already late: send the costed items now, the rest follow in a revised offer.
  if (d.pending) return costed.length ? plan("SEND", []) : plan("HOLD", ["no item has a cost"]);

  // The last run that is still inside the 24 hours sends what is ready.
  const lastChance = nextRun(now).getTime() > d.createdAt.getTime() + LIMIT_HOURS * HOUR;
  if (costed.length === 0) return lastChance ? plan("HOLD", ["no item has a cost"]) : plan("WAIT", ["no item has a cost yet"]);
  if (leftOut.length && !lastChance) return plan("WAIT", [`cost awaited: ${leftOut.join(", ")}`]);
  return plan("SEND", []);
}
