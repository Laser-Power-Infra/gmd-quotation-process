import assert from "node:assert/strict";
import { test } from "node:test";
import { eligibility, isSkippedParty, nextStep, parseSheetDate, parseTermMonths, periodEnd } from "../src/rules";

const today = "2026-12-15";

test("Kalpataru POs read 36 months from supply", () => {
  const a = parseTermMonths("36 Months From Date Of Supply");
  assert.deepEqual(a, { months: 36, source: "order" });
  assert.equal(periodEnd("2025-05-18", a.months!), "2028-05-18");
  assert.equal(eligibility({ skip: false, termMonths: 36, periodEnd: "2028-05-18", today }), "Not yet");
  const b = parseTermMonths("36Months From Date Of Supply");
  assert.equal(b.months, 36);
  assert.equal(periodEnd("2025-04-12", b.months!), "2028-04-12");
});

test("blank and no-term text default to 18 months", () => {
  for (const t of ["", "  ", null, undefined, "Category-one clause", "Warranty exp. as per invoice"]) assert.deepEqual(parseTermMonths(t), { months: 18, source: "default" });
});

test("months from supply win over months from commissioning", () => {
  assert.equal(parseTermMonths("As per order: 24 months from date of supply.").months, 24);
  assert.equal(parseTermMonths("12 MONTHS FROM COMISSIONING OR 18 MONTHS FROM THE DATE OF SUPPLY.").months, 18);
  assert.equal(parseTermMonths("18 months from the date of supply or 12 months from commissioning").months, 18);
  assert.equal(parseTermMonths("60 Months from the Date of Supply").months, 60);
  assert.equal(parseTermMonths("36 Months from the date of dispatched").months, 36);
  assert.equal(parseTermMonths("Twelve months from date of delivery").months, 12);
  assert.equal(parseTermMonths("Twenty four months from supply").months, 24);
  assert.equal(parseTermMonths("thirty-six months from invoice date").months, 36);
});

test("commissioning-only or unreadable text needs a person", () => {
  for (const t of ["36 Months from the Date of Commissioning", "Twelve months after the same have been put in service", "As agreed"]) {
    const r = parseTermMonths(t);
    assert.deepEqual(r, { months: null, source: "order" });
    assert.equal(eligibility({ skip: false, termMonths: r.months, periodEnd: null, today }), "Check term");
  }
});

test("period end clamps to the end of the month; eligibility order", () => {
  assert.equal(periodEnd("2024-08-31", 6), "2025-02-28");
  assert.equal(periodEnd("2024-02-29", 12), "2025-02-28");
  assert.equal(eligibility({ skip: true, termMonths: null, periodEnd: null, today }), "Skip");
  assert.equal(eligibility({ skip: false, termMonths: 18, periodEnd: today, today }), "Yes");
});

test("skip list ignores case, punctuation and spacing", () => {
  const list = ["G V P R ENGINEERS LIMITED", "GVPR", "LASER POWER & INFRA", "G.M. DALUI"];
  assert.ok(isSkippedParty("gvpr engineers ltd", list));
  assert.ok(isSkippedParty("GM Dalui Valves", list));
  assert.ok(isSkippedParty("Laser Power  &  Infra Ltd", list));
  assert.ok(!isSkippedParty("Kalpataru Projects", list));
  assert.ok(!isSkippedParty("Anyone", [""]));
});

test("third reminder, then a flag, never a fourth", () => {
  const base = { status: "Request sent", lastSentOn: "2026-12-01", today };
  assert.deepEqual(nextStep({ ...base, remindersSent: 0, today: "2026-12-15" }), { kind: "none", nextReminder: "2026-12-16" });
  assert.equal(nextStep({ ...base, remindersSent: 0, today: "2026-12-16" }).kind, "reminder");
  assert.equal(nextStep({ ...base, remindersSent: 2, today: "2026-12-20" }).kind, "reminder");
  assert.equal(nextStep({ ...base, remindersSent: 3, today: "2026-12-20" }).kind, "flag");
  assert.equal(nextStep({ ...base, status: "Received", remindersSent: 0, today: "2027-01-30" }).kind, "none");
});

test("sheet dates", () => {
  assert.equal(parseSheetDate("22-Aug-2016"), "2016-08-22");
  assert.equal(parseSheetDate("24-Sept-2019"), "2019-09-24");
  assert.equal(parseSheetDate("17-Dec-16"), "2016-12-17");
  assert.equal(parseSheetDate("21-Feb-18"), "2018-02-21");
  for (const t of ["", "-", "soon", "31-Feb-2020"]) assert.equal(parseSheetDate(t), null);
});
