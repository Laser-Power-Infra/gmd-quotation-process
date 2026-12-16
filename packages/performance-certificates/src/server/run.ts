import "server-only";
import { prisma } from "@gmd/db-quotation";
import { newOrders } from "../intake";
import { addDays, eligibility, isSkippedParty, MAX_REMINDERS, nextStep, REMINDER_DAYS } from "../rules";

// The reminder job. decide() and carryOut() are pure (data and injected send functions in, rows to write out);
// runPcReminders() is the thin DB wrapper. shortcut: it does not send first requests: those go out by a person's decision
// (803 were already sent from a spreadsheet); build that step when the letters are generated in the app.

export type Mode = "dry" | "test" | "live";
export const MAIL_TYPE = "gmd_pc_reminder";
export const PUJA = "puja.agarwal@laserpowerinfra.com";
// shortcut: 40 customer mails per run keeps a mis-set switch from mailing hundreds of parties at once; raise when the volume is known.
export const MAX_MAILS_PER_RUN = 40;
const HUMAN = "pc-reminders job";

export interface OrderFacts {
  id: string;
  party: string;
  partyOrderNo: string | null;
  orderDateText: string | null;
  letterRef: string | null;
  threadId: string | null;
  route: string | null;
  epcEmail: string | null;
  epcContact: string | null;
  deptEmail: string | null;
  skip: boolean;
  status: string;
  termMonths: number | null;
  periodEnd: string | null;
  lastSupply: string | null;
  epcMailSentOn: string | null;
  deptMailSentOn: string | null;
  remindersSent: number;
  lastReminderOn: string | null;
}
export interface Ctx {
  today: string;
  mode: Mode;
  whatsappOn: boolean;
  skipList: string[];
  /** `${orderId}|reminder|flag|held` already handled today in this mode (the wrapper builds it from the log). */
  done?: Set<string>;
}
export type Action =
  | { kind: "reminder"; order: OrderFacts; n: number; to: string[] }
  | { kind: "whatsapp"; order: OrderFacts; n: number; phone: string }
  | { kind: "flag"; order: OrderFacts }
  | { kind: "held"; order: OrderFacts; reason: string };

const addrs = (v: string | null) => (v ?? "").split(/[;,\s]+/).filter((a) => a.includes("@"));
const later = (...ds: (string | null)[]) => ds.filter((d): d is string => !!d).sort().at(-1) ?? null;

export function recipients(o: Pick<OrderFacts, "route" | "epcEmail" | "deptEmail">): string[] {
  const route = (o.route ?? "").trim().toUpperCase();
  const epc = addrs(o.epcEmail), dept = addrs(o.deptEmail);
  const to = route.startsWith("DIRECT") ? dept : route.includes("DEPT") ? [...epc, ...dept] : epc;
  return [...new Set(to)];
}

// shortcut: first 10-digit Indian mobile only (digit groups split by a space or dash are joined); a messy cell gets no WhatsApp.
export function mobileOf(contact: string | null): string | null {
  const t = (contact ?? "").replace(/(\d)[ -](?=\d)/g, "$1");
  return /(?<!\d)(?:\+?91|0)?([6-9]\d{9})(?!\d)/.exec(t)?.[1] ?? null;
}

export function decide(orders: OrderFacts[], ctx: Ctx): Action[] {
  const out: Action[] = [];
  const done = ctx.done ?? new Set<string>();
  for (const o of orders) {
    if (o.skip || isSkippedParty(o.party, ctx.skipList)) continue;
    if (eligibility({ skip: false, termMonths: o.termMonths, periodEnd: o.periodEnd, today: ctx.today }) !== "Yes") continue;
    if (o.status !== "Request sent") continue;
    const step = nextStep({ status: o.status, remindersSent: o.remindersSent, lastSentOn: later(o.epcMailSentOn, o.deptMailSentOn, o.lastReminderOn), today: ctx.today });
    if (step.kind === "none") continue;
    if (step.kind === "flag") {
      if (!done.has(`${o.id}|flag`)) out.push({ kind: "flag", order: o });
      continue;
    }
    if (done.has(`${o.id}|reminder`)) continue;
    const to = recipients(o);
    if (!to.length) {
      if (!done.has(`${o.id}|held`)) out.push({ kind: "held", order: o, reason: "no_email" });
      continue;
    }
    const n = o.remindersSent + 1;
    out.push({ kind: "reminder", order: o, n, to });
    const phone = mobileOf(o.epcContact);
    if (ctx.whatsappOn && ctx.mode === "live" && phone) out.push({ kind: "whatsapp", order: o, n, phone });
  }
  return out;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dmy = (d: string | null) => (d ? `${d.slice(8, 10)}-${MON[Number(d.slice(5, 7)) - 1]}-${d.slice(0, 4)}` : null);

/** Never names a bank guarantee: the BG reminder job (pbg-reminders) is the only mail a party gets about that. */
export function renderReminder(o: OrderFacts, n: number): { subject: string; html: string; whatsappText: string } {
  const po = o.partyOrderNo?.trim() || null, ref = o.letterRef?.trim() || null;
  const subject = `Reminder ${n}: Request for Performance Certificate${po ? ` – PO No. ${po}` : ""}${ref ? ` – ${ref}` : ""}`;
  const sentOn = dmy(o.epcMailSentOn ?? o.deptMailSentOn);
  const poText = po ? `PO No. ${po}${o.orderDateText?.trim() ? ` dated ${o.orderDateText.trim()}` : ""}` : "the above order";
  const facts = [
    o.lastSupply ? `supply under it was completed on ${dmy(o.lastSupply)}` : null,
    o.termMonths && o.periodEnd ? `the performance period of ${o.termMonths} months ended on ${dmy(o.periodEnd)}` : null,
  ].filter(Boolean);
  const p = (s: string) => `<p>${esc(s)}</p>`;
  const html = [
    p("Dear Sir / Madam,"),
    p(`This is a gentle reminder to our request${ref ? ` letter ${ref}` : ""}${sentOn ? ` dated ${sentOn}` : ""} for the performance certificate against ${poText}${facts.length ? `: ${facts.join(" and ")}` : ""}.`),
    p("We request you to issue the performance certificate in the format already shared with you."),
    p("If it has already been issued, kindly share a copy with us."),
    "<p>Thanking you,<br>Puja Agarwal<br>Director<br>G.M. Dalui &amp; Sons Pvt. Ltd.</p>",
  ].join("");
  const whatsappText = `Reminder ${n}: Performance certificate for ${po ? `PO No. ${po}` : "our supply"}${o.termMonths && o.periodEnd ? ` (performance period ended ${dmy(o.periodEnd)})` : ""}. Kindly issue it, or share a copy if already issued. Details are in our email. - Puja Agarwal, G.M. Dalui & Sons Pvt. Ltd.`;
  return { subject, html, whatsappText };
}

export interface MailIn { type: typeof MAIL_TYPE; to: string[]; subject: string; html: string; threadId?: string }
export type SendFn = (m: MailIn) => Promise<{ ok: boolean; messageId?: string; threadId?: string; error?: string }>;
/** Resolves to an error text, or null once queued (postWhatsApp). */
export type WhatsAppFn = (to: string, text: string) => Promise<string | null>;

export interface LogRow {
  kind: "reminder" | "flag";
  channel: "email" | "whatsapp";
  mode: Mode;
  status: "Planned" | "Sent" | "Failed" | "Held";
  recipients?: string;
  subject?: string;
  textSent?: string;
  messageId?: string;
  threadId?: string;
  error?: string;
}
export interface Outcome {
  orderId: string;
  log: LogRow;
  patch?: { status?: string; remindersSent?: number; nextReminder?: string | null; threadId?: string };
  edit?: { field: string; oldValue: string; newValue: string };
}
export interface Deps { send: SendFn; whatsapp?: WhatsAppFn; now: Date; mode: Mode; testTo?: string | null; save?: (o: Outcome) => Promise<unknown> }
export interface CarryResult { outcomes: Outcome[]; flagged: OrderFacts[]; summary: "sent" | "failed" | null; capped: number }

/** India calendar day and clock of an instant. */
export const istDay = (d: Date) => new Date(d.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
export function inSendWindow(d: Date): boolean {
  const k = new Date(d.getTime() + 5.5 * 3_600_000);
  return k.getUTCDay() !== 0 && k.getUTCHours() >= 10 && k.getUTCHours() < 18;
}

const failure = (e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : String(e) });

/** Makes the sends (live / test) or plans them (dry) and returns the rows to write. Never throws. */
export async function carryOut(actions: Action[], deps: Deps): Promise<CarryResult> {
  const { mode } = deps, today = istDay(deps.now);
  const outcomes: Outcome[] = [], flagged: OrderFacts[] = [], mailed = new Set<string>();
  let sent = 0, capped = 0;
  // each result is saved as soon as it exists: a crash mid-run must not leave a sent mail unrecorded, or the party is reminded again tomorrow
  const put = async (o: Outcome) => { outcomes.push(o); await deps.save?.(o); };
  for (const a of actions) {
    const o = a.order;
    if (a.kind === "held") {
      await put({ orderId: o.id, log: { kind: "reminder", channel: "email", mode, status: "Held", error: a.reason } });
    } else if (a.kind === "flag") {
      if (mode === "live") {
        flagged.push(o);
        await put({ orderId: o.id, log: { kind: "flag", channel: "email", mode, status: "Sent", subject: "Flagged to Puja" }, patch: { status: "Flagged to Puja", nextReminder: null }, edit: { field: "status", oldValue: o.status, newValue: "Flagged to Puja" } });
      } else await put({ orderId: o.id, log: { kind: "flag", channel: "email", mode, status: "Planned", subject: "Flagged to Puja" } });
    } else if (a.kind === "whatsapp") {
      if (!mailed.has(o.id) || !deps.whatsapp) continue;
      const text = renderReminder(o, a.n).whatsappText;
      const err = await deps.whatsapp(`91${a.phone}`, text).catch((e) => failure(e).error);
      await put({ orderId: o.id, log: { kind: "reminder", channel: "whatsapp", mode, status: err ? "Failed" : "Sent", recipients: a.phone, textSent: text, ...(err ? { error: err } : {}) } });
    } else {
      const r = renderReminder(o, a.n);
      const log: LogRow = { kind: "reminder", channel: "email", mode, status: "Planned", recipients: a.to.join(", "), subject: r.subject };
      if (mode === "dry") {
        await put({ orderId: o.id, log });
        continue;
      }
      if (sent >= MAX_MAILS_PER_RUN) {
        capped++;
        continue;
      }
      sent++;
      const test = mode === "test";
      const res = await deps.send({ type: MAIL_TYPE, to: test ? [deps.testTo as string] : a.to, subject: test ? `[TEST] ${r.subject}` : r.subject, html: r.html, ...(test || !o.threadId ? {} : { threadId: o.threadId }) }).catch(failure);
      if (!res.ok) {
        await put({ orderId: o.id, log: { ...log, status: "Failed", error: res.error ?? "Send failed" } });
        continue;
      }
      mailed.add(o.id);
      const sentLog: LogRow = { ...log, status: "Sent", textSent: r.html, ...(test ? { recipients: deps.testTo as string, subject: `[TEST] ${r.subject}` } : {}), ...(res.messageId ? { messageId: res.messageId } : {}), ...(res.threadId ? { threadId: res.threadId } : {}) };
      await put({ orderId: o.id, log: sentLog, ...(test ? {} : { patch: { remindersSent: o.remindersSent + 1, nextReminder: addDays(today, REMINDER_DAYS), ...(!o.threadId && res.threadId ? { threadId: res.threadId } : {}) } }) });
    }
  }

  let summary: CarryResult["summary"] = null;
  if (flagged.length) {
    const row = (o: OrderFacts) => `<tr>${[o.party, o.partyOrderNo, o.letterRef, dmy(o.epcMailSentOn ?? o.deptMailSentOn), String(MAX_REMINDERS), [o.epcEmail, o.deptEmail, o.epcContact].filter(Boolean).join("; ")].map((v) => `<td>${esc(v ?? "")}</td>`).join("")}</tr>`;
    const html = `<p>These orders had ${MAX_REMINDERS} reminders with no certificate; no further mail will go to the customer.</p><table border="1" cellpadding="4" style="border-collapse:collapse"><tr><th>Party</th><th>PO</th><th>Letter ref</th><th>Request date</th><th>Reminders sent</th><th>Contacts</th></tr>${flagged.map(row).join("")}</table>`;
    const res = await deps.send({ type: MAIL_TYPE, to: [PUJA], subject: `Performance certificates – ${flagged.length} order(s) flagged after ${MAX_REMINDERS} reminders`, html }).catch(failure);
    summary = res.ok ? "sent" : "failed";
  }
  return { outcomes, flagged, summary, capped };
}

export interface RunOptions { now?: Date; dryRun?: boolean; send: SendFn; whatsapp?: WhatsAppFn }
export interface PcRunResult {
  mode: Mode;
  inWindow: boolean;
  scanned: number;
  due: number;
  sent: number;
  failed: number;
  flagged: number;
  held: number;
  created: number;
  capped: number;
  summaryMail: "sent" | "failed" | null;
  planned?: { party: string; po: string | null; recipients: string; reminder: number }[];
}

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export async function runPcReminders(opts: RunOptions): Promise<PcRunResult> {
  const now = opts.now ?? new Date(), today = istDay(now);
  const cfg = Object.fromEntries((await prisma.pcSetting.findMany()).map((s) => [s.key, s.value]));
  const testTo = process.env.PC_REMINDER_TEST_TO?.trim() || null;
  const set: Mode = cfg.mode === "live" || cfg.mode === "test" ? cfg.mode : "dry";
  // a dry-run flag, or test without a test address, behaves as dry: nothing may leave
  const mode: Mode = opts.dryRun || (set === "test" && !testTo) ? "dry" : set;
  let skipList: string[] = [];
  try {
    skipList = JSON.parse(cfg.skip_parties ?? "[]") as string[];
  } catch {}

  let created = 0;
  if (!opts.dryRun) {
    const [have, rows] = await Promise.all([
      prisma.pcOrder.findMany({ select: { sourceKey: true } }),
      prisma.supplyHistoryItem.findMany({ where: { partyName: { not: null } }, select: { partyName: true, partyOrderNo: true, partyDate: true, invoiceNo: true, date: true, itemName: true, erpContractNo: true, state: true, utility: true, consigneeName: true, deliveryDestination: true, asPerOrderWarrantyPeriod: true, bgNo: true } }),
    ]);
    // Only supplies made after the tracker import become orders. Puja's tracker is a chosen subset of the supply
    // history (measured 15-Dec-2026: about 1,900 older or differently-named orders would otherwise be added).
    // shortcut: a later supply against an order already in the list does not move its last-supply date; edit it on the page, or match by ERP contract no when that is filled for all orders.
    const from = cfg.intake_from ?? "2026-12-15";
    const data = newOrders(rows, new Set(have.map((h) => h.sourceKey)), skipList).filter((o) => o.firstSupply && day(o.firstSupply)! >= from);
    if (data.length) created = (await prisma.pcOrder.createMany({ data, skipDuplicates: true })).count;
  }

  const rows = await prisma.pcOrder.findMany({ where: { status: "Request sent" } });
  const ids = rows.map((r) => r.id);
  const [last, todays] = await Promise.all([
    prisma.pcMessageLog.groupBy({ by: ["orderId"], where: { orderId: { in: ids }, kind: "reminder", channel: "email", status: "Sent", mode: "live" }, _max: { createdAt: true } }),
    prisma.pcMessageLog.findMany({ where: { orderId: { in: ids }, channel: "email", createdAt: { gte: new Date(`${today}T00:00:00+05:30`) } }, select: { orderId: true, kind: true, status: true, mode: true } }),
  ]);
  const lastBy = new Map(last.map((l) => [l.orderId, l._max.createdAt ? istDay(l._max.createdAt) : null]));
  const done = new Set<string>(todays.filter((t) => t.status === "Held" || (mode === "live" ? t.status === "Sent" && t.mode === "live" : mode === "dry" && t.status === "Planned" && t.mode === "dry")).map((t) => `${t.orderId}|${t.status === "Held" ? "held" : t.kind}`));
  const orders: OrderFacts[] = rows.map((r) => ({
    id: r.id, party: r.party, partyOrderNo: r.partyOrderNo, orderDateText: r.orderDateText, letterRef: r.letterRef, threadId: r.threadId, route: r.route, epcEmail: r.epcEmail, epcContact: r.epcContact, deptEmail: r.deptEmail,
    skip: r.skip, status: r.status, termMonths: r.termMonths, periodEnd: day(r.periodEnd), lastSupply: day(r.lastSupply), epcMailSentOn: day(r.epcMailSentOn), deptMailSentOn: day(r.deptMailSentOn), remindersSent: r.remindersSent, lastReminderOn: lastBy.get(r.id) ?? null,
  }));

  const inWindow = inSendWindow(now);
  const actions = decide(orders, { today, mode, whatsappOn: cfg.whatsapp === "on", skipList, done });
  const base = { mode, inWindow, scanned: orders.length, due: actions.filter((a) => a.kind === "reminder" || a.kind === "flag").length, created };
  // live outside Monday-Saturday 10:00-18:00 India time does nothing
  if (mode === "live" && !inWindow) return { ...base, sent: 0, failed: 0, flagged: 0, held: 0, capped: 0, summaryMail: null };

  const save = (o: Outcome) => {
    const { nextReminder, ...p } = o.patch ?? {};
    return prisma.$transaction([
      prisma.pcMessageLog.create({ data: { orderId: o.orderId, ...o.log } }),
      ...(o.patch ? [prisma.pcOrder.update({ where: { id: o.orderId }, data: { ...p, ...(nextReminder !== undefined ? { nextReminder: nextReminder ? new Date(nextReminder) : null } : {}) } })] : []),
      ...(o.edit ? [prisma.pcEditLog.create({ data: { orderId: o.orderId, userName: HUMAN, ...o.edit } })] : []),
    ]);
  };
  const res = await carryOut(actions, { send: opts.send, whatsapp: opts.whatsapp, now, mode, testTo, save });
  const email = res.outcomes.filter((o) => o.log.channel === "email");
  const n = (kind: string, status: string) => email.filter((o) => o.log.kind === kind && o.log.status === status).length;
  return {
    ...base,
    sent: n("reminder", "Sent"),
    failed: email.filter((o) => o.log.status === "Failed").length,
    flagged: res.flagged.length,
    held: n("reminder", "Held"),
    capped: res.capped,
    summaryMail: res.summary,
    ...(mode === "dry" ? { planned: email.filter((o) => o.log.kind === "reminder" && o.log.status === "Planned").map((o) => { const f = orders.find((x) => x.id === o.orderId)!; return { party: f.party, po: f.partyOrderNo, recipients: o.log.recipients ?? "", reminder: f.remindersSent + 1 }; }) } : {}),
  };
}
