import assert from "node:assert/strict";
import { test } from "node:test";
import { applicationStatusOf, daysBetween, isDue, mentions, ownerMessage, parseSheetDay, pujaMessage, renewalDueBy, samePhone, validityOf } from "../src/rules";

const TODAY = "2026-12-04";

test("validityOf: expired, renewal due within 90 days, valid, none", () => {
  assert.equal(validityOf("2026-10-17", TODAY), "Expired");
  assert.equal(validityOf(TODAY, TODAY), "Renewal due"); // valid through its last day
  assert.equal(validityOf("2027-03-04", TODAY), "Renewal due"); // day 90
  assert.equal(validityOf("2027-03-05", TODAY), "Valid");
  assert.equal(validityOf(null, TODAY), "No validity on record");
  assert.equal(validityOf("", TODAY), "No validity on record");
});

test("daysBetween: negative once expired (the sheet's GWSSB and DJB rows)", () => {
  assert.equal(daysBetween(TODAY, "2026-10-17"), -48);
  assert.equal(daysBetween(TODAY, "2014-04-08"), -4623);
  assert.equal(daysBetween(TODAY, TODAY), 0);
});

test("renewalDueBy: 3 calendar months earlier, clamped to the month's last day", () => {
  assert.equal(renewalDueBy("2026-10-17"), "2026-07-17");
  assert.equal(renewalDueBy("2014-04-08"), "2014-01-08");
  assert.equal(renewalDueBy("2026-05-31"), "2026-02-28");
  assert.equal(renewalDueBy("2027-01-15"), "2026-10-15");
  assert.equal(renewalDueBy(null), null);
});

test("parseSheetDay: the sheet's dd-Mmm-yyyy, never free text", () => {
  assert.equal(parseSheetDay("17-Oct-2026"), "2026-10-17");
  assert.equal(parseSheetDay(" 8-Apr-2011 "), "2011-04-08");
  assert.equal(parseSheetDay("2026-12-04"), "2026-12-04");
  for (const bad of ["", "After F02", "Not recorded", "07–12-Dec-2026", "When EOI opens", "31-Feb-2026", null]) assert.equal(parseSheetDay(bad), null, String(bad));
});

test("applicationStatusOf: the sheet's free text", () => {
  assert.equal(applicationStatusOf("Applied – renewal request emailed to CE(WW)-I 04-Dec-2026; full application to follow"), "Applied - awaiting");
  assert.equal(applicationStatusOf("Renewal overdue - not started"), "Not started");
  assert.equal(applicationStatusOf("Not started"), "Not started");
  assert.equal(applicationStatusOf(""), "Not started");
});

test("mentions: whole-word name in a free-text owner", () => {
  assert.ok(mentions("Claude + Tridip", "Tridip"));
  assert.ok(mentions("Puja → Tridip", "tridip"));
  assert.ok(mentions("Roshani Singh", "Roshani"));
  assert.ok(mentions("Tridip (+ Puja for access)", "Puja"));
  assert.ok(!mentions("Pujari", "Puja"));
  assert.ok(!mentions("Claude", "Tridip"));
  assert.ok(!mentions(null, "Tridip"));
  assert.ok(!mentions("Tridip", ""));
});

test("samePhone: the sender is never messaged, with or without country code", () => {
  assert.ok(samePhone("8820044755", "918820044755"));
  assert.ok(samePhone("+91 88200-44755", "918820044755"));
  assert.ok(!samePhone("919674755238", "918820044755"));
  assert.ok(!samePhone("", ""));
});

test("isDue: next follow-up first, else due date; Done is never due", () => {
  assert.ok(isDue({ status: "Open", nextFollowUp: TODAY, dueDate: null }, TODAY));
  assert.ok(isDue({ status: "Waiting on Puja", nextFollowUp: null, dueDate: "2026-12-01" }, TODAY));
  assert.ok(!isDue({ status: "Open", nextFollowUp: "2026-12-05", dueDate: "2026-12-01" }, TODAY));
  assert.ok(!isDue({ status: "Open", nextFollowUp: null, dueDate: null }, TODAY));
  assert.ok(!isDue({ status: "Done", nextFollowUp: "2026-12-01", dueDate: null }, TODAY));
});

test("messages: overdue is marked, link is last", () => {
  const owner = ownerMessage("Tridip", [{ title: "F14 Air valve IS 14845 licence", action: "Send renewed licence copy", on: "2026-12-01" }], TODAY, "http://app/utility_approvals");
  assert.match(owner, /F14 Air valve IS 14845 licence\nAction: Send renewed licence copy\nDue: 01 Dec 2026 \(overdue\)/);
  assert.ok(owner.endsWith("Update in app: http://app/utility_approvals"));
  const puja = pujaMessage({ expired: 2, renewalDue: 0, applied: 1, waitingOnPuja: 4 }, [{ no: 1, what: "Sign GWSSB renewal letter", dueBy: "2026-12-07" }, { no: 5, what: "Approve EOI fee", dueBy: null }], TODAY, "http://app/utility_approvals");
  assert.match(puja, /Expired: 2\nRenewal due in 90 days: 0\nApplied, awaiting: 1\nWaiting on Puja: 4/);
  assert.match(puja, /1\. Sign GWSSB renewal letter – by 07 Dec 2026\n5\. Approve EOI fee\n/);
});
