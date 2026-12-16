// Pure rules of the Performance Certificates module (no DB, no React): the term of an order, when its period ends,
// who is eligible, and what the reminder job does next. Days are yyyy-mm-dd text in India time.

export const DEFAULT_TERM_MONTHS = 18;
export const REMINDER_DAYS = 15;
export const MAX_REMINDERS = 3;

export const STATUSES = ["Pending", "Letter ready", "Request sent", "Received", "Flagged to Puja", "Hold", "Skip"] as const;
export type PcStatus = (typeof STATUSES)[number];

const NO_TERM = /^(category-one clause|warranty exp\. as per invoice)/i;
// shortcut: words one..sixty only; a longer spelled-out term reads as "Check term", a person types it.
const ONES = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["twenty", "thirty", "forty", "fifty", "sixty"];
const WORD = new RegExp(`\\b(?:(${TENS.join("|")})(?:[\\s-]*(${ONES.slice(0, 9).join("|")}))?|(${ONES.join("|")}))\\b`, "g");
const FROM_SUPPLY = /supply|supplied|dispatch|deliver|invoice/;

/** The months an order's warranty text gives from supply / dispatch / delivery / invoice. */
export function parseTermMonths(text: string | null | undefined): { months: number | null; source: "order" | "default" } {
  const raw = (text ?? "").trim();
  if (!raw || NO_TERM.test(raw)) return { months: DEFAULT_TERM_MONTHS, source: "default" };
  const t = raw
    .toLowerCase()
    .replace(WORD, (_, tens: string | undefined, one: string | undefined, small: string | undefined) =>
      String(tens ? (TENS.indexOf(tens) + 2) * 10 + (one ? ONES.indexOf(one) + 1 : 0) : ONES.indexOf(small!) + 1),
    );
  const hits = [...t.matchAll(/(\d+)\s*months?/g)];
  // Each number owns the words up to the next number: "12 months from commissioning or 18 months from supply".
  const hit = hits.find((m, i) => FROM_SUPPLY.test(t.slice(m.index + m[0].length, hits[i + 1]?.index)));
  return { months: hit ? Number(hit[1]) : null, source: "order" };
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (day: string) => new Date(`${day}T00:00:00Z`);

export const addDays = (day: string, n: number): string => iso(new Date(utc(day).getTime() + n * 86_400_000));

/** Calendar months after `lastSupply`; 31 Aug + 6 months = 28 Feb (end of month). */
export function periodEnd(lastSupply: string, months: number): string {
  const d = utc(lastSupply);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), last));
  return iso(target);
}

export type Eligibility = "Yes" | "Not yet" | "Check term" | "Skip";
export const ELIGIBILITIES: readonly Eligibility[] = ["Yes", "Not yet", "Check term", "Skip"];

export function eligibility(i: { skip: boolean; termMonths: number | null; periodEnd: string | null; today: string }): Eligibility {
  if (i.skip) return "Skip";
  if (i.termMonths === null || i.periodEnd === null) return "Check term";
  return i.periodEnd <= i.today ? "Yes" : "Not yet";
}

const squash = (s: string) => s.toUpperCase().replace(/[^A-Z0-9\s]/g, "").replace(/\s+/g, " ").trim();

export function isSkippedParty(name: string, skipList: string[]): boolean {
  const n = squash(name);
  return skipList.some((s) => squash(s) !== "" && n.includes(squash(s)));
}

/** What the reminder job does for an order: only "Request sent" acts; the fourth contact is a flag, never a reminder. */
export function nextStep(i: { status: string; remindersSent: number; lastSentOn: string | null; today: string }): { kind: "reminder" | "flag" | "none"; nextReminder: string | null } {
  if (i.status !== "Request sent" || !i.lastSentOn) return { kind: "none", nextReminder: null };
  const due = addDays(i.lastSentOn, REMINDER_DAYS);
  if (i.today < due) return { kind: "none", nextReminder: due };
  return { kind: i.remindersSent < MAX_REMINDERS ? "reminder" : "flag", nextReminder: null };
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** "22-Aug-2016", "24-Sept-2019", "17-Dec-16" (and yyyy-mm-dd) to yyyy-mm-dd; null when blank or not a date. */
export function parseSheetDate(s: string | null | undefined): string | null {
  const t = (s ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m = /^(\d{1,2})[-/ ]([A-Za-z]{3,9})[-/ ,]+(\d{2}|\d{4})$/.exec(t);
  const mon = m ? MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) : -1;
  if (!m || mon < 0) return null;
  const y = Number(m[3].length === 2 ? `20${m[3]}` : m[3]), d = Number(m[1]);
  const date = new Date(Date.UTC(y, mon, d));
  return date.getUTCMonth() === mon ? iso(date) : null;
}

// Order identity, shared by the tracker import and the job's new-order intake so both land on the same sourceKey.
export const norm = (s: string | null | undefined) => (s ?? "").toUpperCase().replace(/\s+/g, " ").trim();
export const tokens = (s: string | null | undefined) => norm(s).split(/[\s,;]+/).filter(Boolean);
export const hasPo = (po: string | null | undefined) => norm(po) !== "";
export const keyOf = (party: string, po: string | null | undefined, invoices: string | null | undefined) => `${norm(party)}|${hasPo(po) ? norm(po) : `INV:${tokens(invoices).join(" ")}`}`;
