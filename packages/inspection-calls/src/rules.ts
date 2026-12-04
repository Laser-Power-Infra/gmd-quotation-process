// Pure rules of the inspection-call triggers: working-day maths (Sundays are never working days) and
// the decision of what a trigger does today. No I/O; test/rules.test.ts pins it. Days are yyyy-mm-dd (IST).

export type Day = string;
export type Action = "none" | "send" | "remind" | "escalate";

const DAY_MS = 86_400_000;
const at = (d: Day) => Date.parse(`${d}T00:00:00Z`);
const fmt = (ms: number): Day => new Date(ms).toISOString().slice(0, 10);

export const isSunday = (d: Day) => new Date(at(d)).getUTCDay() === 0;
export const addDays = (d: Day, n: number): Day => fmt(at(d) + n * DAY_MS);

/** The day `n` working days after `d` (before it when n < 0). Sundays are skipped. */
export function addWorkingDays(d: Day, n: number): Day {
  const step = n < 0 ? -1 : 1;
  let left = Math.abs(n), cur = d;
  while (left > 0) {
    cur = addDays(cur, step);
    if (!isSunday(cur)) left--;
  }
  return cur;
}

/** Working days in (from, to]: 0 when `to` is not after `from`. */
export function workingDaysBetween(from: Day, to: Day): number {
  let n = 0;
  for (let cur = addDays(from, 1); cur <= to; cur = addDays(cur, 1)) if (!isSunday(cur)) n++;
  return n;
}

export interface TriggerState {
  closed: boolean;
  openedOn: Day;
  firstSentOn: Day | null;
  lastSentOn: Day | null;
  escalatedOn: Day | null;
  /** First day messages resume after "Not ready"; null = not paused. */
  pausedUntil: Day | null;
  /** Call plan trigger only: end of the window. */
  windowEnd?: Day | null;
}
export interface ReminderRules { reminderDays: number; escalationDays: number }

/**
 * What one trigger does today: first message, repeat to the same person (reminderDays working days after the last
 * message), or escalate to Puja once (escalationDays after the first, or the call plan window ended with no call).
 * Closed, paused, not yet open and Sundays do nothing.
 */
export function decide(t: TriggerState, today: Day, r: ReminderRules): Action {
  if (t.closed || isSunday(today) || today < t.openedOn) return "none";
  if (t.pausedUntil && today < t.pausedUntil) return "none";
  if (!t.escalatedOn && t.windowEnd && today > t.windowEnd) return "escalate";
  if (!t.firstSentOn) return "send";
  if (!t.escalatedOn && workingDaysBetween(t.firstSentOn, today) >= r.escalationDays) return "escalate";
  if (workingDaysBetween(t.lastSentOn ?? t.firstSentOn, today) >= r.reminderDays) return "remind";
  return "none";
}

/** Rule A: who is told about stock in hand. Offerable must cover the full balance or one lot. */
export function offerStep(i: { offerable: number; balance: number; lotSize: number; needsWashim: boolean; washimReady: boolean }): "none" | "washim" | "tridip" {
  if (!(i.offerable > 0) || !(i.offerable >= i.balance || i.offerable >= i.lotSize)) return "none";
  return i.needsWashim && !i.washimReady ? "washim" : "tridip";
}

/** Expected ready at Kharagpur = ETA + clearance days + transit days (calendar days). */
export const expectedReady = (eta: Day, clearanceDays: number, transitDays: number): Day => addDays(eta, clearanceDays + transitDays);

/** Rule B: "prepare" from 5 working days before the expected ready day, "raise" once the lot has a GRN. */
export function upcomingStep(i: { eta: Day | null; grnDay: Day | null; today: Day; clearanceDays: number; transitDays: number; prepareDays?: number }): "none" | "prepare" | "raise" {
  if (i.grnDay && i.grnDay <= i.today) return "raise";
  if (!i.eta) return "none";
  const from = addWorkingDays(expectedReady(i.eta, i.clearanceDays, i.transitDays), -(i.prepareDays ?? 5));
  return i.today >= from ? "prepare" : "none";
}

/** "Not ready" pause: resumes this many working days later. */
export const PAUSE_WORKING_DAYS = 3;
