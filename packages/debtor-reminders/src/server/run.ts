import "server-only";
import { prisma } from "@gmd/db-quotation";
import { inSendWindow, istClock, planDay, reminderMode, type InvoiceInput, type PlanItem, type PlanOutcome, type SentRecord } from "../engine";
import type { GateInput } from "../gate";
import type { ReminderMode } from "../types";

// The send step. decide() is pure (items in, rows and mails out); runDebtorReminders() is the thin DB wrapper around it.
// One DebtorReminder row per invoice + stage per India day; a Failed row may be retried, nothing else is written twice.

export const MAIL_TYPE = "gmd_debtor_reminder";
export const REMINDER_CC = "puja.agarwal@laserpowerinfra.com";
export const MAILBOX = "info_gmd";

export interface Mail {
  type: typeof MAIL_TYPE;
  to: string[];
  cc: string[];
  subject: string;
  text: string;
  /** Absent in test mode, so a test mail never lands in a party's real thread. */
  threadId?: string;
}
export type SendResult = { ok: boolean; messageId?: string; threadId?: string; error?: string };
export type SendFn = (mail: Mail) => Promise<SendResult>;

/** An earlier DebtorReminder row; `day` is its created India date, `sentDay` its sent India date. */
export interface Existing {
  id: string;
  accCode: string;
  invoiceNo: string;
  stage: number;
  status: string;
  mode: string;
  day: string;
  sentDay: string | null;
}

export interface RowData {
  accCode: string;
  accName: string;
  invoiceNo: string;
  contractNo: string | null;
  stage: number;
  amount: number;
  status: PlanOutcome | "Sent" | "Failed";
  holdReason: string | null;
  mode: ReminderMode;
  threadId?: string | null;
  messageId?: string | null;
  mailbox?: string | null;
  textSent?: string | null;
  replyNote?: string | null;
  sentAt?: Date | null;
}
/** `mail` is set when this row is a send still to be made; `replaceId` is an earlier Planned/Held row of today to turn into this one. */
export interface Decided {
  data: RowData;
  mail?: Mail;
  replaceId?: string;
}

export type Facts = Omit<GateInput, "now" | "today" | "hasThread"> & { threadSubject: string | null };

export interface DecideCtx {
  now: Date;
  mode: ReminderMode;
  dryRun?: boolean;
  /** DEBTOR_REMINDER_TEST_TO: where every mail goes in test mode. */
  testTo?: string | null;
  facts: (inv: InvoiceInput) => Facts;
  emailOf: (accCode: string) => string | null;
  threadOf: (invoiceNo: string) => string | null;
  existing: Existing[];
}

const addrs = (v: string | null) => (v ?? "").split(/[;,\s]+/).filter((a) => a.includes("@"));

export function decide(invoices: InvoiceInput[], ctx: DecideCtx): { mode: ReminderMode; inWindow: boolean; rows: Decided[]; skippedToday: number } {
  const { date: today } = istClock(ctx.now);
  // test without a test address, or a dry-run flag, behaves as dry: nothing may leave
  const mode: ReminderMode = ctx.dryRun || (ctx.mode === "test" && !ctx.testTo) ? "dry" : ctx.mode;
  const inWindow = inSendWindow(ctx.now);
  const canSend = mode === "test" || (mode === "live" && inWindow);
  // a test mail must not use up a real reminder's repeat / max-per-stage count
  const history = (i: InvoiceInput): SentRecord[] =>
    ctx.existing.filter((e) => e.accCode === i.accCode && e.invoiceNo === i.invoiceNo && e.status === "Sent" && e.mode === "live" && e.sentDay).map((e) => ({ stage: e.stage, status: e.status, sentAt: e.sentDay as string }));
  const byInvoice = new Map(invoices.map((i) => [`${i.accCode}|${i.invoiceNo}`, i]));
  const plan = planDay(invoices, {
    now: ctx.now,
    mode,
    facts: (inv) => {
      const f = ctx.facts(inv);
      return { ...f, hasThread: !!ctx.threadOf(inv.invoiceNo), history: history(inv) };
    },
  });

  const rows: Decided[] = [];
  let skippedToday = 0;
  for (const it of plan.items) {
    const inv = byInvoice.get(`${it.accCode}|${it.invoiceNo}`) as InvoiceInput;
    const prev = ctx.existing.filter((e) => e.accCode === it.accCode && e.invoiceNo === it.invoiceNo && e.stage === it.stage && e.day === today && e.status !== "Failed");
    const d = candidate(it, inv, mode, canSend, ctx);
    // a Planned/Held row of today is superseded only by an actual send; otherwise today's row stands
    if (prev.some((e) => e.status === "Sent" && e.mode === mode) || (prev.length && !d.mail)) {
      skippedToday++;
      continue;
    }
    const open = prev.find((e) => e.status === "Planned" || e.status === "Held");
    rows.push(open ? { ...d, replaceId: open.id } : d);
  }
  return { mode, inWindow, rows, skippedToday };
}

function candidate(it: PlanItem, inv: InvoiceInput, mode: ReminderMode, canSend: boolean, ctx: DecideCtx): Decided {
  const base = { accCode: it.accCode, accName: it.accName, invoiceNo: it.invoiceNo, contractNo: it.contractNo, stage: it.stage, amount: it.amount, mode };
  if (it.outcome !== "Planned" || !it.rendered) return { data: { ...base, status: it.outcome, holdReason: it.reasons.join(",") || null } };
  if (!canSend) return { data: { ...base, status: "Planned", holdReason: null } };
  const to = mode === "test" ? addrs(ctx.testTo ?? null) : addrs(ctx.emailOf(it.accCode));
  if (!to.length) return { data: { ...base, status: "Held", holdReason: "no_email" } };
  const thread = ctx.threadOf(it.invoiceNo) as string; // the gate held every item without one
  const subject = it.rendered.subject ?? `Payment reminder: invoice ${inv.invoiceNo}`;
  return {
    data: { ...base, status: "Planned", holdReason: null, threadId: mode === "test" ? null : thread },
    mail: { type: MAIL_TYPE, to, cc: [REMINDER_CC], subject: mode === "test" ? `[TEST] ${subject}` : subject, text: it.rendered.text, ...(mode === "test" ? {} : { threadId: thread }) },
  };
}

/** Makes the sends and turns each into its final Sent / Failed row. Never throws. */
export async function carryOut(rows: Decided[], send: SendFn, now: Date): Promise<Omit<Decided, "mail">[]> {
  const out: Omit<Decided, "mail">[] = [];
  for (const { mail, ...r } of rows) {
    if (!mail) {
      out.push(r);
      continue;
    }
    const res = await send(mail).catch((e): SendResult => ({ ok: false, error: e instanceof Error ? e.message : String(e) }));
    out.push({
      ...r,
      data: res.ok
        ? { ...r.data, status: "Sent", messageId: res.messageId ?? null, threadId: res.threadId ?? r.data.threadId ?? null, textSent: mail.text, sentAt: now, mailbox: MAILBOX }
        : { ...r.data, status: "Failed", replyNote: res.error ?? "Send failed" },
    });
  }
  return out;
}

const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const LIVE_CASE = (s: string | null) => !!s && s !== "None" && s !== "Closed";

export interface RunOptions {
  now?: Date;
  dryRun?: boolean;
  send: SendFn;
}
export interface RunSummary {
  mode: ReminderMode;
  inWindow: boolean;
  dryRun: boolean;
  invoices: number;
  planned: number;
  held: number;
  stopped: number;
  sent: number;
  failed: number;
  skippedToday: number;
}

/** Loads open invoices and the gate's inputs, decides, sends and logs. */
export async function runDebtorReminders(opts: RunOptions): Promise<RunSummary> {
  const now = opts.now ?? new Date();
  const [ledger, follow, legal, threads] = await Promise.all([
    prisma.debtor.findMany({ select: { accCode: true, accName: true, vrNo: true, vrDate: true, dueDate: true, unAllocDr: true, unAllocCr: true, syncedAt: true } }),
    prisma.ledgerFollowUp.findMany({ where: { ledger: "debtor" }, select: { accCode: true, vrNo: true, status: true, promisedDate: true, contactEmail: true, creditDays: true } }),
    prisma.partyLegalCase.findMany({ where: { ledger: "debtor" }, select: { accCode: true, status: true } }),
    prisma.invoiceMailThread.findMany({ select: { invoiceNo: true, threadId: true, subject: true } }),
  ]);

  // open invoices: one per party + vrNo with a positive balance; a party with a negative row holds unallocated credit
  const open = new Map<string, InvoiceInput>();
  const credit = new Set<string>();
  for (const r of ledger) {
    const bal = Number(r.unAllocDr ?? 0) - Number(r.unAllocCr ?? 0);
    if (bal < 0) credit.add(r.accCode);
    if (bal <= 0 || !r.vrNo || !r.vrDate) continue;
    const k = `${r.accCode}|${r.vrNo}`;
    const cur = open.get(k);
    if (cur) cur.balance += bal;
    else open.set(k, { accCode: r.accCode, accName: r.accName ?? r.accCode, invoiceNo: r.vrNo, contractNo: null, invoiceDate: ymd(r.vrDate) as string, erpDueDate: ymd(r.dueDate ?? r.vrDate), balance: bal, terms: { kind: "credit", creditDays: null } });
  }
  const party = new Map(follow.filter((f) => f.vrNo === "").map((f) => [f.accCode, f]));
  const perInvoice = new Map(follow.filter((f) => f.vrNo !== "").map((f) => [`${f.accCode}|${f.vrNo}`, f]));
  for (const inv of open.values()) inv.terms = { kind: "credit", creditDays: party.get(inv.accCode)?.creditDays ?? null };
  const invoices = [...open.values()];

  // BRS: a receipt matched in the bank statement that names this invoice (ERP bank line partyBillNo)
  const nos = [...new Set(invoices.map((i) => i.invoiceNo))];
  const erpLines = nos.length ? await prisma.erpBankLedgerLine.findMany({ where: { partyBillNo: { in: nos }, drAmt: { gt: 0 } }, select: { id: true, partyBillNo: true } }) : [];
  const matched = erpLines.length ? await prisma.brsMatch.findMany({ where: { status: "Matched", erpLineId: { in: erpLines.map((l) => l.id) } }, select: { erpLineId: true } }) : [];
  const matchedIds = new Set(matched.map((m) => m.erpLineId));
  const brsPaid = new Set(erpLines.filter((l) => matchedIds.has(l.id)).map((l) => l.partyBillNo));

  const since = new Date(now.getTime() - 2 * 86_400_000);
  const prior = await prisma.debtorReminder.findMany({ where: { OR: [{ status: "Sent" }, { createdAt: { gte: since } }] }, select: { id: true, accCode: true, invoiceNo: true, stage: true, status: true, mode: true, createdAt: true, sentAt: true } });
  const existing: Existing[] = prior.map((p) => ({ id: p.id, accCode: p.accCode, invoiceNo: p.invoiceNo, stage: p.stage, status: p.status, mode: p.mode, day: istClock(p.createdAt).date, sentDay: p.sentAt ? istClock(p.sentAt).date : null }));

  const syncedAt = ledger.reduce<Date | null>((m, r) => (!m || r.syncedAt > m ? r.syncedAt : m), null);
  const threadBy = new Map(threads.map((t) => [t.invoiceNo, t]));
  const d = decide(invoices, {
    now,
    mode: reminderMode(process.env.DEBTOR_REMINDER_MODE),
    dryRun: opts.dryRun,
    testTo: process.env.DEBTOR_REMINDER_TEST_TO?.trim() || null,
    existing,
    emailOf: (acc) => party.get(acc)?.contactEmail ?? null,
    threadOf: (no) => threadBy.get(no)?.threadId ?? null,
    facts: (inv) => {
      const p = party.get(inv.accCode);
      const f = perInvoice.get(`${inv.accCode}|${inv.invoiceNo}`);
      const promised = [ymd(p?.promisedDate ?? null), ymd(f?.promisedDate ?? null)].filter(Boolean).sort().at(-1) ?? null;
      return {
        debtorsSyncedAt: syncedAt?.toISOString() ?? null,
        invoiceOpen: true,
        unallocatedCredit: credit.has(inv.accCode),
        followUpStatus: f?.status ?? p?.status ?? null,
        underLitigation: legal.some((c) => c.accCode === inv.accCode && LIVE_CASE(c.status)),
        disputed: false, // no dispute flag in the DB; the follow-up status DISPUTED is read by the gate
        promisedDate: promised,
        // shortcut: not in the DB yet (Pritha / Koushal "OK - correct" marks, BRS party link); the HOLDING value until sourced
        oldDue: true,
        oldDueConfirmed: false,
        bankReceiptUnmapped: true,
        brsReceiptMatched: brsPaid.has(inv.invoiceNo),
        threadSubject: threadBy.get(inv.invoiceNo)?.subject ?? null,
      };
    },
  });

  const done = await carryOut(d.rows, opts.send, now);
  for (const r of done) {
    if (r.replaceId) await prisma.debtorReminder.update({ where: { id: r.replaceId }, data: r.data });
    else await prisma.debtorReminder.create({ data: r.data });
  }
  const n = (s: string) => done.filter((r) => r.data.status === s).length;
  return { mode: d.mode, inWindow: d.inWindow, dryRun: !!opts.dryRun, invoices: invoices.length, planned: n("Planned"), held: n("Held"), stopped: n("Stopped"), sent: n("Sent"), failed: n("Failed"), skippedToday: d.skippedToday };
}
