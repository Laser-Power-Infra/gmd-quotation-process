import test from "node:test";
import assert from "node:assert/strict";
import type { InvoiceInput } from "../src/engine";
import { carryOut, decide, type DecideCtx, type Existing, type SendFn } from "../src/server/run";

// 2026-12-02 is a Wednesday; 07:00Z = 12:30 IST (in window), 12:00Z = 17:30 IST (after it).
const IN = new Date("2026-12-02T07:00:00Z");
const OUT = new Date("2026-12-02T12:00:00Z");
// due 2026-10-31, 32 days late on the 2nd: stage 2
const inv: InvoiceInput = { accCode: "A1", accName: "Acme", invoiceNo: "INV-1", contractNo: null, invoiceDate: "2026-10-01", erpDueDate: null, balance: 1000, terms: { kind: "credit", creditDays: 30 } };
const facts = { debtorsSyncedAt: "2026-12-02T01:55:00Z", invoiceOpen: true, unallocatedCredit: false, followUpStatus: null, underLitigation: false, disputed: false, promisedDate: null, oldDue: false, oldDueConfirmed: false, bankReceiptUnmapped: false, brsReceiptMatched: false, threadSubject: "Invoice INV-1" };
const ctx = (o: Partial<DecideCtx> = {}): DecideCtx => ({ now: IN, mode: "live", facts: () => facts, emailOf: () => "buyer@acme.com", threadOf: () => "th-1", existing: [], ...o });
const spy = () => {
  const sent: unknown[] = [];
  const send: SendFn = async (m) => (sent.push(m), { ok: true, messageId: "m1", threadId: "th-1" });
  return { sent, send };
};
const row = (o: Partial<Existing>): Existing => ({ id: "r1", accCode: "A1", invoiceNo: "INV-1", stage: 2, status: "Planned", mode: "live", day: "2026-12-02", sentDay: null, ...o });

test("dry (and the dryRun flag) never reach send: rows are Planned only", async () => {
  for (const c of [ctx({ mode: "dry" }), ctx({ dryRun: true }), ctx({ mode: "test", testTo: null })]) {
    const { sent, send } = spy();
    const d = decide([inv], c);
    const done = await carryOut(d.rows, send, IN);
    assert.equal(sent.length, 0);
    assert.deepEqual(done.map((r) => [r.data.status, r.data.mode]), [["Planned", "dry"]]);
  }
});

test("live outside the window sends nothing", async () => {
  const { sent, send } = spy();
  const done = await carryOut(decide([inv], ctx({ now: OUT })).rows, send, OUT);
  assert.equal(sent.length, 0);
  assert.equal(done[0].data.status, "Planned");
});

test("live inside the window sends to the party in its thread, cc Puja, and logs Sent", async () => {
  const { sent, send } = spy();
  const done = await carryOut(decide([inv], ctx()).rows, send, IN);
  assert.deepEqual(sent, [{ type: "gmd_debtor_reminder", to: ["buyer@acme.com"], cc: ["puja.agarwal@laserpowerinfra.com"], subject: "Re: Invoice INV-1", text: (sent[0] as { text: string }).text, threadId: "th-1" }]);
  assert.deepEqual([done[0].data.status, done[0].data.messageId, done[0].data.mailbox, done[0].data.sentAt], ["Sent", "m1", "info_gmd", IN]);
});

test("no thread, or no mail address: Held with the reason, nothing sent", async () => {
  const { sent, send } = spy();
  const a = await carryOut(decide([inv], ctx({ threadOf: () => null })).rows, send, IN);
  const b = await carryOut(decide([inv], ctx({ emailOf: () => null })).rows, send, IN);
  assert.equal(sent.length, 0);
  assert.deepEqual([a[0].data.status, a[0].data.holdReason], ["Held", "no_thread"]);
  assert.deepEqual([b[0].data.status, b[0].data.holdReason], ["Held", "no_email"]);
});

test("test mode: only the test address, [TEST] subject, no thread", () => {
  const [r] = decide([inv], ctx({ mode: "test", testTo: "me@laser.com" })).rows;
  assert.deepEqual([r.mail?.to, r.mail?.cc, r.mail?.subject, r.mail?.threadId], [["me@laser.com"], ["puja.agarwal@laserpowerinfra.com"], "[TEST] Re: Invoice INV-1", undefined]);
});

test("same-day rerun writes nothing twice; a Planned row of today is turned into the Sent row", () => {
  assert.equal(decide([inv], ctx({ now: OUT, existing: [row({})] })).rows.length, 0);
  assert.equal(decide([inv], ctx({ existing: [row({ status: "Held" })], emailOf: () => null })).rows.length, 0);
  assert.equal(decide([inv], ctx({ existing: [row({ status: "Sent", sentDay: "2026-12-02" })] })).rows.length, 0);
  const [r] = decide([inv], ctx({ existing: [row({})] })).rows;
  assert.equal(r.replaceId, "r1");
  assert.ok(r.mail);
});

test("a Failed row is retried; a failed send is logged Failed with the error", async () => {
  const [r] = decide([inv], ctx({ existing: [row({ status: "Failed" })] })).rows;
  assert.ok(r.mail && !r.replaceId);
  const done = await carryOut([r], async () => ({ ok: false, error: "n8n 502" }), IN);
  assert.deepEqual([done[0].data.status, done[0].data.replyNote], ["Failed", "n8n 502"]);
});

test("only live Sent rows count as history: a test send does not stop the real one", () => {
  const test_ = row({ status: "Sent", mode: "test", sentDay: "2026-12-01", day: "2026-12-01" });
  assert.equal(decide([inv], ctx({ existing: [test_] })).rows.length, 1);
  const live = row({ status: "Sent", mode: "live", sentDay: "2026-12-01", day: "2026-12-01" });
  assert.equal(decide([inv], ctx({ existing: [live] })).rows.length, 0); // repeat only after 7 days
});
