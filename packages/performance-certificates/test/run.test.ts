import assert from "node:assert/strict";
import { test } from "node:test";
import { carryOut, decide, MAX_MAILS_PER_RUN, renderReminder, type Action, type Ctx, type Deps, type MailIn, type OrderFacts } from "../src/server/run";
import { newOrders } from "../src/intake";

const today = "2026-12-15";
const ctx: Ctx = { today, mode: "live", whatsappOn: false, skipList: ["GVPR"] };
const order = (o: Partial<OrderFacts> = {}): OrderFacts => ({
  id: "o1", party: "ACME EPC", partyOrderNo: "PO-1", orderDateText: "01-Jan-2024", letterRef: "GMD/PC/24-25/001", threadId: "t1", route: "EPC", epcEmail: "a@acme.com; b@acme.com", epcContact: null, deptEmail: "d@dept.gov",
  skip: false, status: "Request sent", termMonths: 18, periodEnd: "2026-01-01", lastSupply: "2024-07-01", epcMailSentOn: "2026-11-20", deptMailSentOn: null, remindersSent: 0, lastReminderOn: null, ...o,
});
const kinds = (os: OrderFacts[], c: Partial<Ctx> = {}) => decide(os, { ...ctx, ...c }).map((a) => a.kind);

test("not eligible, skipped, wrong status or not yet 15 days: nothing", () => {
  assert.deepEqual(kinds([order({ periodEnd: "2027-01-01" }), order({ skip: true }), order({ party: "G V P R" }), order({ status: "Pending" }), order({ epcMailSentOn: "2026-12-10" })], { skipList: ["G V P R"] }), []);
  assert.deepEqual(kinds([order({ termMonths: null })]), []);
});

test("reminders 1 to 3 are due, the fourth is a flag", () => {
  for (const n of [0, 1, 2]) {
    const [a] = decide([order({ remindersSent: n })], ctx);
    assert.equal(a.kind, "reminder");
    assert.equal((a as Extract<Action, { kind: "reminder" }>).n, n + 1);
  }
  assert.deepEqual(kinds([order({ remindersSent: 3 })]), ["flag"]);
});

test("the last Sent reminder, not the request, sets the 15-day wait", () => {
  assert.deepEqual(kinds([order({ remindersSent: 1, lastReminderOn: "2026-12-10" })]), []);
});

test("recipients: DIRECT goes to the department only, EPC + DEPT to both", () => {
  const to = (route: string | null) => (decide([order({ route })], ctx)[0] as Extract<Action, { kind: "reminder" }>).to;
  assert.deepEqual(to("EPC"), ["a@acme.com", "b@acme.com"]);
  assert.deepEqual(to("EPC + DEPT"), ["a@acme.com", "b@acme.com", "d@dept.gov"]);
  assert.deepEqual(to("DIRECT"), ["d@dept.gov"]);
});

test("no address: held once a day, and a flag needs none", () => {
  const o = order({ epcEmail: null, deptEmail: null });
  assert.deepEqual(decide([o], ctx).map((a) => a.kind === "held" && a.reason), ["no_email"]);
  assert.deepEqual(kinds([o], { done: new Set(["o1|held"]) }), []);
  assert.deepEqual(kinds([{ ...o, remindersSent: 3 }]), ["flag"]);
});

test("WhatsApp only when on, live and a 10-digit mobile exists", () => {
  const o = order({ epcContact: "Mr X 98300 12345" });
  assert.deepEqual(kinds([o], { whatsappOn: true }), ["reminder", "whatsapp"]);
  assert.deepEqual(kinds([o], { whatsappOn: false }), ["reminder"]);
  assert.deepEqual(kinds([o], { whatsappOn: true, mode: "test" }), ["reminder"]);
  assert.deepEqual(kinds([order({ epcContact: "033-2222" })], { whatsappOn: true }), ["reminder"]);
});

test("rendered reminder never mentions a guarantee and never prints null / undefined", () => {
  for (const o of [order(), order({ partyOrderNo: null, orderDateText: null, letterRef: null, termMonths: null, periodEnd: null, lastSupply: null, epcMailSentOn: null })]) {
    const r = renderReminder(o, 2);
    const all = `${r.subject} ${r.html} ${r.whatsappText}`;
    assert.doesNotMatch(all, /guarantee|\bBG\b|PBG/i);
    assert.doesNotMatch(all, /null|undefined/);
  }
  const r = renderReminder(order({ party: "A", partyOrderNo: "<b>1</b>" }), 1);
  assert.equal(r.subject, "Reminder 1: Request for Performance Certificate – PO No. <b>1</b> – GMD/PC/24-25/001");
  assert.ok(r.html.includes("&lt;b&gt;1&lt;/b&gt;") && !r.html.includes("<b>1</b>"));
  assert.ok(r.html.includes("20-Nov-2026") && r.html.includes("01-Jan-2026"));
});

const deps = (mode: Deps["mode"], over: Partial<Deps> = {}) => {
  const sent: MailIn[] = [], wa: string[] = [];
  const d: Deps = { mode, now: new Date("2026-12-15T06:00:00Z"), testTo: "me@test.dev", send: async (m) => (sent.push(m), { ok: true, messageId: "m1", threadId: "t9" }), whatsapp: async (to) => (wa.push(to), null), ...over };
  return { d, sent, wa };
};

test("dry never sends and changes nothing on the order", async () => {
  const { d, sent, wa } = deps("dry");
  const r = await carryOut(decide([order({ remindersSent: 0 }), order({ id: "o2", remindersSent: 3 })], { ...ctx, mode: "dry" }), d);
  assert.equal(sent.length + wa.length, 0);
  assert.ok(r.outcomes.every((o) => o.log.status === "Planned" && !o.patch && !o.edit));
  assert.equal(r.flagged.length, 0);
});

test("test redirects, prefixes the subject, uses no thread and leaves the counters", async () => {
  const { d, sent } = deps("test");
  const r = await carryOut(decide([order()], { ...ctx, mode: "test" }), d);
  assert.deepEqual(sent[0].to, ["me@test.dev"]);
  assert.match(sent[0].subject, /^\[TEST\] Reminder 1/);
  assert.equal(sent[0].threadId, undefined);
  assert.equal(r.outcomes[0].patch, undefined);
});

test("live sends in the thread, bumps the counter and sets the next date", async () => {
  const { d, sent, wa } = deps("live");
  const r = await carryOut(decide([order({ remindersSent: 1, epcContact: "9830012345" })], { ...ctx, whatsappOn: true }), d);
  assert.equal(sent[0].threadId, "t1");
  assert.deepEqual(r.outcomes[0].patch, { remindersSent: 2, nextReminder: "2026-12-30" });
  assert.deepEqual(wa, ["919830012345"]);
  const fresh = await carryOut(decide([order({ threadId: null })], ctx), deps("live").d);
  assert.equal(fresh.outcomes[0].patch?.threadId, "t9");
});

test("a failed send is a Failed row without a counter change, and retries when only Sent rows count as done", async () => {
  const { d } = deps("live", { send: async () => ({ ok: false, error: "boom" }) });
  const r = await carryOut(decide([order()], ctx), d);
  assert.equal(r.outcomes[0].log.status, "Failed");
  assert.equal(r.outcomes[0].patch, undefined);
  assert.equal(r.outcomes[0].log.error, "boom");
  assert.equal(decide([order()], { ...ctx, done: new Set() }).length, 1);
});

test("same-day rerun does nothing once the reminder is logged", () => {
  assert.deepEqual(kinds([order()], { done: new Set(["o1|reminder"]) }), []);
  assert.deepEqual(kinds([order({ remindersSent: 3 })], { done: new Set(["o1|flag"]) }), []);
});

test("live flag sets the status, logs an edit and sends one summary mail to Puja", async () => {
  const { d, sent } = deps("live");
  const r = await carryOut(decide([order({ remindersSent: 3 }), order({ id: "o2", remindersSent: 3, party: "B" })], ctx), d);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].to, ["puja.agarwal@laserpowerinfra.com"]);
  assert.match(sent[0].subject, /2 order\(s\) flagged after 3 reminders/);
  assert.deepEqual(r.outcomes[0].patch, { status: "Flagged to Puja", nextReminder: null });
  assert.equal(r.outcomes[0].edit?.newValue, "Flagged to Puja");
  const dry = deps("dry");
  await carryOut(decide([order({ remindersSent: 3 })], { ...ctx, mode: "dry" }), dry.d);
  assert.equal(dry.sent.length, 0);
});

test("at most 40 customer mails per run", async () => {
  const { d, sent } = deps("live");
  const many = Array.from({ length: 45 }, (_, i) => order({ id: `o${i}` }));
  const r = await carryOut(decide(many, ctx), d);
  assert.equal(sent.length, MAX_MAILS_PER_RUN);
  assert.equal(r.capped, 5);
});

test("intake builds one order per party + PO with the tracker's key and the period end", () => {
  const row = { partyName: "ACME EPC", partyOrderNo: "PO-1", partyDate: "01-Jan-24", invoiceNo: "I1", date: "27-Nov-24", itemName: "Valve", erpContractNo: null, state: null, utility: null, consigneeName: null, deliveryDestination: null, asPerOrderWarrantyPeriod: "12 months from supply", bgNo: null };
  const rows = [row, { ...row, invoiceNo: "I2", date: "04-Apr-25", itemName: "Gate" }, { ...row, partyName: " ", invoiceNo: "I3" }, { ...row, partyName: "GVPR", partyOrderNo: "PO-9" }, { ...row, partyOrderNo: "PO-2" }];
  const [a, ...rest] = newOrders(rows, new Set(["ACME EPC|PO-2"]), ["GVPR"]);
  assert.equal(a.sourceKey, "ACME EPC|PO-1");
  assert.equal(a.invoiceNos, "I1, I2");
  assert.equal(a.termMonths, 12);
  assert.equal(a.periodEnd?.toISOString().slice(0, 10), "2026-04-04");
  assert.equal(rest.length, 1);
  assert.equal(rest[0].skip, true);
});
