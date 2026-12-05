// Pure rules of the Utility Approvals module: validity, due dates, who a reminder is for, and the reminder text.
// Days are yyyy-mm-dd text (IST).

export const VALIDITY = ["Expired", "Renewal due", "Valid", "No validity on record"] as const;
export type Validity = (typeof VALIDITY)[number];

/** "Renewal due" = valid till within this many days from today. */
export const RENEWAL_WINDOW_DAYS = 90;

export const APPLICATION_STATUSES = ["Not started", "Applied - awaiting", "Under review", "Approved", "Rejected"] as const;
export const FOLLOW_UP_STATUSES = ["Open", "Waiting on Puja", "Done"] as const;
export const PUJA_STATUSES = ["Open", "Done"] as const;
export const YES_NO = ["Yes", "No", "Unverified"] as const;

const DAY_MS = 86_400_000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** A real calendar day in yyyy-mm-dd form. */
export const isDay = (v: string): boolean => DAY.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;

export const addDays = (day: string, n: number): string => new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10);

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

export function validityOf(validTill: string | null | undefined, today: string): Validity {
  if (!validTill) return "No validity on record";
  if (validTill < today) return "Expired";
  return validTill <= addDays(today, RENEWAL_WINDOW_DAYS) ? "Renewal due" : "Valid";
}

/** Valid till minus 3 calendar months (the GWSSB rule the sheet used); a day the earlier month lacks falls on its last day. */
export function renewalDueBy(validTill: string | null | undefined): string | null {
  if (!validTill) return null;
  const [y, m, d] = validTill.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 - 3, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

/** "17-Oct-2026" (the sheet's format) or yyyy-mm-dd to yyyy-mm-dd; null for anything else ("After F02", "Not recorded"). */
export function parseSheetDay(text: string | null | undefined): string | null {
  const t = String(text ?? "").trim();
  if (isDay(t)) return t;
  const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(t);
  if (!m) return null;
  const month = MONTHS.indexOf(m[2].toLowerCase());
  if (month < 0) return null;
  const day = `${m[3]}-${String(month + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return isDay(day) ? day : null;
}

/** The sheet's free-text application status as one of APPLICATION_STATUSES. */
export function applicationStatusOf(text: string | null | undefined): (typeof APPLICATION_STATUSES)[number] {
  const t = String(text ?? "").toLowerCase();
  if (/not started/.test(t)) return "Not started";
  if (/under review/.test(t)) return "Under review";
  if (/^applied/.test(t.trim())) return "Applied - awaiting";
  if (/^approved/.test(t.trim())) return "Approved";
  if (/^rejected/.test(t.trim())) return "Rejected";
  return "Not started";
}

/** True when `name` appears as a whole word in a free-text owner ("Claude + Tridip", "Roshani Singh", "Puja → Tridip"). */
export function mentions(ownerText: string | null | undefined, name: string): boolean {
  const n = name.trim();
  if (!n) return false;
  return new RegExp(`(^|[^\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`, "iu").test(String(ownerText ?? ""));
}

/** Same phone: compared on the last 10 digits, so 8820044755 and 918820044755 match. */
export function samePhone(a: string, b: string): boolean {
  const x = a.replace(/\D/g, "").slice(-10), y = b.replace(/\D/g, "").slice(-10);
  return x.length === 10 && x === y;
}

/** A follow-up is due when it is not Done and its next follow-up (else its due date) is today or earlier. */
export function isDue(r: { status: string; nextFollowUp: string | null; dueDate: string | null }, today: string): boolean {
  const on = r.nextFollowUp || r.dueDate;
  return r.status !== "Done" && !!on && on <= today;
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const niceDay = (d: string): string => `${d.slice(8, 10)} ${MON[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;

export interface DueItem { title: string; action: string; on: string }
export interface Counts { expired: number; renewalDue: number; applied: number; waitingOnPuja: number }

/** Reminder to a follow-up owner: every item due today or earlier. */
export function ownerMessage(name: string, items: DueItem[], today: string, link: string): string {
  const out = [`GMD – Utility approvals: follow-ups due (${name})`];
  for (const i of items) out.push("", `${i.title}`, `Action: ${i.action}`, `Due: ${niceDay(i.on)}${i.on < today ? " (overdue)" : ""}`);
  out.push("", `Update in app: ${link}`);
  return out.join("\n");
}

/** Daily summary to Puja: the four dashboard counts and her open actions. */
export function pujaMessage(counts: Counts, actions: { no: number; what: string; dueBy: string | null }[], today: string, link: string): string {
  const out = [
    "GMD – Utility approvals",
    "",
    `Expired: ${counts.expired}`,
    `Renewal due in ${RENEWAL_WINDOW_DAYS} days: ${counts.renewalDue}`,
    `Applied, awaiting: ${counts.applied}`,
    `Waiting on Puja: ${counts.waitingOnPuja}`,
  ];
  if (actions.length) {
    out.push("", "Your action list:");
    for (const a of actions) out.push(`${a.no}. ${a.what}${a.dueBy ? ` – by ${niceDay(a.dueBy)}${a.dueBy < today ? " (overdue)" : ""}` : ""}`);
  }
  out.push("", `Reply in app: ${link}`);
  return out.join("\n");
}
