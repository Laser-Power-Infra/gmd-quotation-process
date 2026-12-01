import test from "node:test";
import assert from "node:assert/strict";
import { addWorkingDays, decide, offerStep, upcomingStep, workingDaysBetween, type TriggerState } from "../src/rules";
import { buildMessage } from "../src/message";

// 2026-12-01 is a Tuesday; 2026-12-06 is a Sunday.
const R = { reminderDays: 2, escalationDays: 4 };
const base: TriggerState = { closed: false, openedOn: "2026-12-01", firstSentOn: null, lastSentOn: null, escalatedOn: null, pausedUntil: null };

test("Sundays are skipped in every day count", () => {
  assert.equal(workingDaysBetween("2026-12-05", "2026-12-07"), 1); // Sat -> Mon: Sunday not counted
  assert.equal(addWorkingDays("2026-12-05", 1), "2026-12-07");
  assert.equal(addWorkingDays("2026-12-07", -1), "2026-12-05");
  assert.equal(decide(base, "2026-12-06", R), "none"); // never acts on a Sunday
});

test("first message, then 2-day reminder, then 4-day escalation", () => {
  assert.equal(decide(base, "2026-12-01", R), "send");
  const sent = { ...base, firstSentOn: "2026-12-01", lastSentOn: "2026-12-01" };
  assert.equal(decide(sent, "2026-12-02", R), "none");
  assert.equal(decide(sent, "2026-12-03", R), "remind");
  assert.equal(decide({ ...sent, lastSentOn: "2026-12-03" }, "2026-12-04", R), "none");
  assert.equal(decide({ ...sent, lastSentOn: "2026-12-03" }, "2026-12-05", R), "escalate"); // 4 working days after the first
  // Sunday does not count: sent Fri 4th, only Sat 5th and Mon 7th have passed on Mon
  const fri = { ...base, firstSentOn: "2026-12-04", lastSentOn: "2026-12-04" };
  assert.equal(decide(fri, "2026-12-07", R), "remind");
  assert.equal(decide({ ...fri, escalatedOn: "2026-12-08" }, "2026-12-09", R), "remind"); // escalated once, reminders go on
});

test("paused, closed and plan window end", () => {
  const sent = { ...base, firstSentOn: "2026-12-01", lastSentOn: "2026-12-01" };
  assert.equal(decide({ ...sent, pausedUntil: "2026-12-08" }, "2026-12-07", R), "none");
  assert.equal(decide({ ...sent, pausedUntil: "2026-12-04" }, "2026-12-05", R), "escalate");
  assert.equal(decide({ ...sent, closed: true }, "2026-12-09", R), "none");
  const plan = { ...base, windowEnd: "2026-12-03" };
  assert.equal(decide({ ...plan, firstSentOn: "2026-12-01", lastSentOn: "2026-12-03" }, "2026-12-04", R), "escalate");
  assert.equal(decide({ ...plan, firstSentOn: "2026-12-01", lastSentOn: "2026-12-03", escalatedOn: "2026-12-04" }, "2026-12-04", R), "none");
});

test("rule A and rule B steps", () => {
  const a = { offerable: 500, balance: 2000, lotSize: 500, needsWashim: false, washimReady: false };
  assert.equal(offerStep(a), "tridip");
  assert.equal(offerStep({ ...a, offerable: 499 }), "none");
  assert.equal(offerStep({ ...a, offerable: 80, balance: 80 }), "tridip"); // the full balance
  assert.equal(offerStep({ ...a, needsWashim: true }), "washim");
  assert.equal(offerStep({ ...a, needsWashim: true, washimReady: true }), "tridip");
  // ETA Mon 14 Dec + 5 clearance + 3 transit = Tue 22 Dec; 5 working days before = Wed 16 Dec
  const b = { eta: "2026-12-14", grnDay: null, today: "2026-12-15", clearanceDays: 5, transitDays: 3 };
  assert.equal(upcomingStep(b), "none");
  assert.equal(upcomingStep({ ...b, today: "2026-12-16" }), "prepare");
  assert.equal(upcomingStep({ ...b, grnDay: "2026-12-15" }), "raise");
});

test("message groups by contract and keeps suppliers out", () => {
  const item = { contractNo: "SD26Y-00078", party: "Kalpataru", poNo: "2400442791", project: "MGMR", item: "Gate valve", qty: 500, lotText: "Lot 1 of 4", basis: "Physical stock @KGP", windowStart: "2026-12-01", windowEnd: "2026-12-03", status: "Due today" };
  const text = buildMessage([item, { ...item, item: "Globe valve" }], "https://x/inspection_calls");
  assert.match(text, /^GMD – Inspection call due\n\nContract: SD26Y-00078 \| Kalpataru \| PO 2400442791 \(MGMR\)\nItem: Gate valve – Offerable 500 nos \(Lot 1 of 4\)/);
  assert.equal(text.match(/Contract:/g)?.length, 1);
  assert.match(text, /Call window: 01–03 Dec \| Status: Due today/);
});
