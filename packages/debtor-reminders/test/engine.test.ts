import test from "node:test";
import assert from "node:assert/strict";
import { dueDateOf, inSendWindow, nextStage, planDay, renderReminder, reminderMode, stageOf, type InvoiceInput, type SentRecord } from "../src/engine";
import { verifyForSend, type GateInput } from "../src/gate";

// 2026-12-02 is a Wednesday. IST = UTC + 5:30, so 05:30Z = 11:00 IST.
const at = (iso: string) => new Date(iso);
const TODAY = "2026-12-02";
const NOON = at("2026-12-02T07:00:00Z"); // 12:30 IST

const inv = (o: Partial<InvoiceInput> = {}): InvoiceInput => ({ accCode: "A1", accName: "Acme", invoiceNo: "INV-1", contractNo: "C-1", invoiceDate: "2026-10-01", erpDueDate: null, balance: 100000, terms: { kind: "credit", creditDays: 30 }, ...o });
const okGate = (o: Partial<GateInput> = {}): Omit<GateInput, "now" | "today"> => ({ debtorsSyncedAt: "2026-12-02T01:55:00Z", invoiceOpen: true, unallocatedCredit: false, followUpStatus: null, underLitigation: false, disputed: false, promisedDate: null, oldDue: false, oldDueConfirmed: false, bankReceiptUnmapped: false, brsReceiptMatched: false, hasThread: true, ...o });
const sent = (stage: number, sentAt: string): SentRecord => ({ stage, status: "Sent", sentAt });

test("mode defaults to dry; only exact test / live change it", () => {
  assert.equal(reminderMode(undefined), "dry");
  assert.equal(reminderMode(""), "dry");
  assert.equal(reminderMode("LIVE "), "live");
  assert.equal(reminderMode("production"), "dry");
});

test("due date: credit days from invoice date, else ERP due date; milestone uses the earliest unpaid", () => {
  assert.equal(dueDateOf(inv()), "2026-10-31");
  assert.equal(dueDateOf(inv({ terms: { kind: "credit", creditDays: null }, erpDueDate: "2026-11-15" })), "2026-11-15");
  assert.equal(dueDateOf(inv({ terms: { kind: "milestone", milestones: [{ label: "adv", dueDate: "2026-09-01", paid: true }, { label: "dispatch", dueDate: "2026-11-20" }, { label: "ret", dueDate: "2026-12-30" }] } })), "2026-11-20");
});

test("stage bands: not due, 0-14, 15-44, 45+ days past due", () => {
  assert.deepEqual([-1, 0, 14, 15, 44, 45, 200].map(stageOf), [null, 1, 1, 2, 2, 3, 3]);
});

test("stage engine: first send, repeat only after 7 days, escalation at once, max 3 per stage", () => {
  const base = { today: TODAY, underLitigation: false };
  assert.deepEqual(nextStage({ ...base, days: 3, history: [] }), { send: true, stage: 1 });
  assert.deepEqual(nextStage({ ...base, days: 3, history: [sent(1, "2026-11-30")] }), { send: false, reason: "repeat_interval" });
  assert.deepEqual(nextStage({ ...base, days: 3, history: [sent(1, "2026-11-25")] }), { send: true, stage: 1 });
  assert.deepEqual(nextStage({ ...base, days: 20, history: [sent(1, "2026-12-01")] }), { send: true, stage: 2 });
  assert.deepEqual(nextStage({ ...base, days: 3, history: [sent(1, "2026-10-01"), sent(1, "2026-10-10"), sent(1, "2026-10-20")] }), { send: false, reason: "max_reached" });
  assert.deepEqual(nextStage({ ...base, days: -5, history: [] }), { send: false, reason: "not_due" });
  // dry-run rows never count as sent
  assert.deepEqual(nextStage({ ...base, days: 3, history: [{ stage: 1, status: "Planned", sentAt: "2026-12-01" }] }), { send: true, stage: 1 });
});

test("litigation: no reminder of any stage", () => {
  assert.deepEqual(nextStage({ today: TODAY, days: 100, history: [], underLitigation: true }), { send: false, reason: "litigation" });
  const plan = planDay([inv()], { now: NOON, mode: "dry", facts: () => ({ ...okGate({ underLitigation: true }), history: [], threadSubject: "Invoice INV-1" }) });
  assert.equal(plan.items.length, 0);
  assert.deepEqual(plan.skipped, [{ invoiceNo: "INV-1", reason: "litigation" }]);
});

test("send window: Mon-Sat 11:00-17:00 IST, not Sunday, 10:59 and 17:01 out", () => {
  assert.equal(inSendWindow(at("2026-12-02T05:30:00Z")), true); // Wed 11:00
  assert.equal(inSendWindow(at("2026-12-02T05:29:00Z")), false); // 10:59
  assert.equal(inSendWindow(at("2026-12-02T11:29:00Z")), true); // 16:59
  assert.equal(inSendWindow(at("2026-12-02T11:31:00Z")), false); // 17:01
  assert.equal(inSendWindow(at("2026-12-05T07:00:00Z")), true); // Saturday
  assert.equal(inSendWindow(at("2026-12-06T07:00:00Z")), false); // Sunday
});

test("verification gate: each hold reason on its own", () => {
  const g = (o: Partial<GateInput>) => verifyForSend({ ...okGate(o), now: NOON, today: TODAY });
  assert.deepEqual(g({}), { outcome: "ok" });
  assert.deepEqual(g({ debtorsSyncedAt: null }), { outcome: "held", reasons: ["debtors_stale"] });
  assert.deepEqual(g({ debtorsSyncedAt: "2026-11-30T01:55:00Z" }), { outcome: "held", reasons: ["debtors_stale"] });
  assert.deepEqual(g({ unallocatedCredit: true }), { outcome: "held", reasons: ["unallocated_credit"] });
  assert.deepEqual(g({ followUpStatus: " wait " }), { outcome: "held", reasons: ["status_hold"] });
  assert.deepEqual(g({ followUpStatus: "HOLD" }), { outcome: "held", reasons: ["status_hold"] });
  assert.deepEqual(g({ followUpStatus: "LEGAL" }), { outcome: "held", reasons: ["legal"] });
  assert.deepEqual(g({ underLitigation: true }), { outcome: "held", reasons: ["legal"] });
  assert.deepEqual(g({ disputed: true }), { outcome: "held", reasons: ["disputed"] });
  assert.deepEqual(g({ promisedDate: "2026-12-02" }), { outcome: "held", reasons: ["promise_pending"] });
  assert.deepEqual(g({ promisedDate: "2026-12-01" }), { outcome: "ok" });
  assert.deepEqual(g({ oldDue: true }), { outcome: "held", reasons: ["old_dues_unconfirmed"] });
  assert.deepEqual(g({ oldDue: true, oldDueConfirmed: true }), { outcome: "ok" });
  assert.deepEqual(g({ bankReceiptUnmapped: true }), { outcome: "held", reasons: ["bank_receipt_unmapped"] });
  assert.deepEqual(g({ hasThread: false }), { outcome: "held", reasons: ["no_thread"] });
});

test("verification gate: paid invoices are stopped, not held, and stop wins over hold", () => {
  const g = (o: Partial<GateInput>) => verifyForSend({ ...okGate(o), now: NOON, today: TODAY });
  assert.deepEqual(g({ invoiceOpen: false }), { outcome: "stopped", reasons: ["not_open"] });
  assert.deepEqual(g({ brsReceiptMatched: true, hasThread: false }), { outcome: "stopped", reasons: ["brs_matched"] });
});

test("dry day plan: planned items render, held items carry reasons, nothing can send", () => {
  const facts = (i: InvoiceInput) => ({ ...okGate(i.invoiceNo === "INV-2" ? { hasThread: false } : {}), history: [], threadSubject: "Invoice " + i.invoiceNo });
  const plan = planDay([inv(), inv({ invoiceNo: "INV-2" }), inv({ invoiceNo: "INV-3", invoiceDate: "2026-12-01" })], { now: NOON, mode: reminderMode(undefined), facts });
  assert.equal(plan.mode, "dry");
  assert.equal(plan.inWindow, true);
  assert.deepEqual(plan.items.map((i) => [i.invoiceNo, i.outcome, i.stage]), [["INV-1", "Planned", 2], ["INV-2", "Held", 2]]); // 32 days late
  assert.deepEqual(plan.items[1].reasons, ["no_thread"]);
  assert.deepEqual(plan.skipped, [{ invoiceNo: "INV-3", reason: "not_due" }]);
  assert.ok(plan.items.every((i) => i.willSend === false));
});

test("templates: stage 1 plain, stage 2 and 3 carry the MSMED line, milestone wording, Re: subject, WhatsApp short form", () => {
  const r = (stage: 1 | 2 | 3, i = inv(), threadSubject: string | null = "Re: Invoice INV-1") => renderReminder({ inv: i, stage, due: "2026-10-31", days: 32, threadSubject });
  assert.match(r(1).text, /gentle reminder that invoice INV-1/);
  assert.doesNotMatch(r(1).text, /MSMED/);
  assert.match(r(2).text, /overdue by 32 days/);
  assert.match(r(2).text, /MSMED Act, 2006/);
  assert.match(r(3).text, /MSMED Act, 2006/);
  assert.equal(r(1).subject, "Re: Invoice INV-1");
  assert.equal(r(1, inv(), null).subject, null);
  assert.match(r(1, inv({ terms: { kind: "milestone", milestones: [] } })).text, /payment milestones of contract C-1/);
  assert.match(r(2).whatsapp, /INV-1.*Rs\. 1,00,000\.00.*32 days overdue/);
  assert.match(r(1).text, /Ms\. Puja Agarwal/);
});
