import { verifyForSend, type GateInput, type GateResult } from "./gate";
import type { ReminderMode } from "./types";

// Reminder engine: which stage an open invoice is at, whether one is due today, and the text. Pure. It plans and
// renders only. There is deliberately no sender in this wave: whatever the mode, nothing leaves the app.

/** dry unless the env says exactly test or live. Only server/run.ts acts on the mode. */
export function reminderMode(value: string | null | undefined): ReminderMode {
  const v = (value ?? "").trim().toLowerCase();
  return v === "test" || v === "live" ? v : "dry";
}

// shortcut: stage bands 15 / 45 days past due, 7-day repeat and max 3 per stage are read from Puja's mail summary, not from a signed-off rule; tune here once she confirms.
export const STAGE_FROM_DAYS = { 2: 15, 3: 45 } as const;
export const REPEAT_DAYS = 7;
export const MAX_PER_STAGE = 3;

const DAY = 86_400_000;
const dayNum = (ymd: string) => Math.floor(Date.parse(`${ymd.slice(0, 10)}T00:00:00Z`) / DAY);
const addDays = (ymd: string, n: number) => new Date((dayNum(ymd) + n) * DAY).toISOString().slice(0, 10);

/** Weekday (0 = Sunday) and minutes since midnight, in India. */
export function istClock(now: Date): { dow: number; minutes: number; date: string } {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(now).map((x) => [x.type, x.value]));
  const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
  return { dow, minutes: Number(p.hour) * 60 + Number(p.minute), date: `${p.year}-${p.month}-${p.day}` };
}

/** Mon-Sat, 11:00 up to (not including) 17:00 IST. */
export function inSendWindow(now: Date): boolean {
  const c = istClock(now);
  return c.dow !== 0 && c.minutes >= 11 * 60 && c.minutes < 17 * 60;
}

export type Terms =
  | { kind: "credit"; creditDays: number | null }
  | { kind: "milestone"; milestones: { label: string; dueDate: string | null; paid?: boolean }[] };

export interface InvoiceInput {
  accCode: string;
  accName: string;
  invoiceNo: string;
  contractNo: string | null;
  invoiceDate: string; // yyyy-mm-dd
  /** ERP DUEDATE, used when the contract has no credit days. */
  erpDueDate: string | null;
  balance: number;
  terms: Terms;
}

/** Credit days from the invoice date, else the ERP due date; milestone contracts use the earliest unpaid milestone date. */
export function dueDateOf(inv: Pick<InvoiceInput, "invoiceDate" | "erpDueDate" | "terms">): string | null {
  const t = inv.terms;
  if (t.kind === "milestone") return t.milestones.filter((m) => !m.paid && m.dueDate).map((m) => m.dueDate as string).sort()[0] ?? null;
  return t.creditDays !== null ? addDays(inv.invoiceDate, t.creditDays) : inv.erpDueDate;
}

export const daysPastDue = (due: string, today: string) => dayNum(today) - dayNum(due);

export type Stage = 1 | 2 | 3;
/** Not due yet: no stage. Due day to 14 days late: 1. 15 to 44: 2. 45 and over: 3. */
export function stageOf(days: number): Stage | null {
  return days < 0 ? null : days >= STAGE_FROM_DAYS[3] ? 3 : days >= STAGE_FROM_DAYS[2] ? 2 : 1;
}

export interface SentRecord {
  stage: number;
  status: string;
  sentAt: string; // yyyy-mm-dd
}

export type StageDecision = { send: true; stage: Stage } | { send: false; reason: "litigation" | "not_due" | "max_reached" | "repeat_interval" };

/** Only rows with status Sent count; Planned (dry) rows never block a real send. A higher stage goes out at once, the same stage repeats every 7 days up to 3 times. */
export function nextStage(i: { days: number; history: SentRecord[]; today: string; underLitigation: boolean }): StageDecision {
  if (i.underLitigation) return { send: false, reason: "litigation" };
  const stage = stageOf(i.days);
  if (!stage) return { send: false, reason: "not_due" };
  const sent = i.history.filter((h) => h.status === "Sent");
  const here = sent.filter((h) => h.stage === stage);
  if (here.length >= MAX_PER_STAGE) return { send: false, reason: "max_reached" };
  if (!here.length) return { send: true, stage };
  const last = here.map((h) => h.sentAt).sort().at(-1) as string;
  return dayNum(i.today) - dayNum(last) >= REPEAT_DAYS ? { send: true, stage } : { send: false, reason: "repeat_interval" };
}

const inr = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SIGN = "Ms. Puja Agarwal\nDirector\nG.M. Dalui & Sons Pvt. Ltd.";
const MSMED = "Please note that under Sections 15 and 16 of the MSMED Act, 2006, amounts owed to a Micro or Small enterprise are payable within the agreed period (not beyond 45 days), failing which compound interest at three times the RBI bank rate accrues with monthly rests.";

export interface Rendered {
  subject: string | null;
  text: string;
  whatsapp: string;
}

// shortcut: wording below is a placeholder for Puja's templates 8.2 / 8.3 (not received); replace the strings, keep the shape.
export function renderReminder(i: { inv: InvoiceInput; stage: Stage; due: string; days: number; threadSubject: string | null }): Rendered {
  const { inv, stage, due, days } = i;
  const amount = `Rs. ${inr.format(inv.balance)}`;
  const milestone = inv.terms.kind === "milestone";
  const lines = [
    `Dear Sir / Madam,`,
    ``,
    milestone
      ? `Under the payment milestones of contract ${inv.contractNo ?? "-"}, the payment against invoice ${inv.invoiceNo} (balance ${amount}) fell due on ${due}.`
      : stage === 1
        ? `This is a gentle reminder that invoice ${inv.invoiceNo} (balance ${amount}) fell due on ${due}. We would appreciate your payment at the earliest.`
        : `Invoice ${inv.invoiceNo} (balance ${amount}) is overdue by ${days} days (due ${due}). Kindly arrange the payment immediately or tell us the date on which it will be released.`,
    ...(stage >= 2 ? [``, MSMED] : []),
    ``,
    `If payment has already been made, please share the UTR / remittance details so we can update our books.`,
    ``,
    `Regards,`,
    SIGN,
  ];
  return {
    subject: i.threadSubject ? `Re: ${i.threadSubject.replace(/^\s*re:\s*/i, "")}` : null,
    text: lines.join("\n"),
    whatsapp: `Reminder from G.M. Dalui & Sons: invoice ${inv.invoiceNo}, ${amount}, due ${due}${stage >= 2 ? ` (${days} days overdue)` : ""}. Please pay or share the UTR. - Puja Agarwal`,
  };
}

export type PlanOutcome = "Planned" | "Held" | "Stopped";
export interface PlanItem {
  accCode: string;
  accName: string;
  invoiceNo: string;
  contractNo: string | null;
  stage: Stage;
  amount: number;
  outcome: PlanOutcome;
  reasons: string[];
  rendered: Rendered | null;
  /** Always false: planDay only plans, it never sends (server/run.ts does). */
  willSend: false;
}

export interface DayContext {
  now: Date;
  mode: ReminderMode;
  /** Invoice-specific facts the gate needs, keyed by `${accCode}|${invoiceNo}`. */
  facts: (inv: InvoiceInput) => Omit<GateInput, "now" | "today"> & { history: SentRecord[]; threadSubject: string | null };
}

export interface DayPlan {
  mode: ReminderMode;
  inWindow: boolean;
  items: PlanItem[];
  skipped: { invoiceNo: string; reason: string }[];
}

/** Plan one day: decide, gate and render. Reads nothing, writes nothing, sends nothing; the caller (server/run.ts) logs and sends the items. */
export function planDay(invoices: InvoiceInput[], ctx: DayContext): DayPlan {
  const { date: today } = istClock(ctx.now);
  const items: PlanItem[] = [];
  const skipped: DayPlan["skipped"] = [];
  for (const inv of invoices) {
    const f = ctx.facts(inv);
    const due = dueDateOf(inv);
    if (!due) {
      skipped.push({ invoiceNo: inv.invoiceNo, reason: "no_due_date" });
      continue;
    }
    const days = daysPastDue(due, today);
    const d = nextStage({ days, history: f.history, today, underLitigation: f.underLitigation });
    if (!d.send) {
      skipped.push({ invoiceNo: inv.invoiceNo, reason: d.reason });
      continue;
    }
    const gate: GateResult = verifyForSend({ ...f, now: ctx.now, today });
    const base = { accCode: inv.accCode, accName: inv.accName, invoiceNo: inv.invoiceNo, contractNo: inv.contractNo, stage: d.stage, amount: inv.balance, willSend: false as const };
    if (gate.outcome === "ok") items.push({ ...base, outcome: "Planned", reasons: [], rendered: renderReminder({ inv, stage: d.stage, due, days, threadSubject: f.threadSubject }) });
    else items.push({ ...base, outcome: gate.outcome === "held" ? "Held" : "Stopped", reasons: gate.reasons, rendered: null });
  }
  return { mode: ctx.mode, inWindow: inSendWindow(ctx.now), items, skipped };
}
