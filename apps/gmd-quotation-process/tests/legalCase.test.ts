import { test } from "node:test";
import assert from "node:assert/strict";
import { isInvoiceUnderLitigation, normaliseCaseInvoices, normaliseTrailEntry, TRAIL_TYPES } from "../lib/legalCase";
import { LEGAL_STAGES, normaliseLegalCase } from "../lib/legalStatus";

const data = (r: object) => (r as { data: Record<string, any> }).data; // eslint-disable-line @typescript-eslint/no-explicit-any
test("stage must come from the fixed list; blank clears", () => {
  assert.deepEqual([...LEGAL_STAGES], ["Reference filed", "Conciliation", "Arbitration", "Award", "Challenge / appeal", "Settled"]);
  assert.ok("error" in normaliseLegalCase({ ledger: "debtor", accCode: "A", stage: "Hearing" }));
  const ok = normaliseLegalCase({ ledger: "debtor", accCode: "A", stage: "Award" });
  assert.equal(data(ok).stage, "Award");
  const blank = normaliseLegalCase({ ledger: "debtor", accCode: "A", stage: " " });
  assert.equal(data(blank).stage, null);
});

test("an invoice is litigated only when the case is live and covers it; no invoice rows = the whole client", () => {
  const covered = new Set(["GD-1", "GD-2"]);
  assert.equal(isInvoiceUnderLitigation("MSEFC arbitration", covered, "GD-1"), true);
  assert.equal(isInvoiceUnderLitigation("MSEFC arbitration", covered, " gd-2 "), true); // same key rule as the ledger: trim, upper-case
  assert.equal(isInvoiceUnderLitigation("MSEFC arbitration", covered, "GD-3"), false);
  assert.equal(isInvoiceUnderLitigation("MSEFC arbitration", new Set(), "GD-3"), true);
  assert.equal(isInvoiceUnderLitigation("MSEFC arbitration", undefined, "GD-3"), true);
  assert.equal(isInvoiceUnderLitigation("Closed", covered, "GD-1"), false);
  assert.equal(isInvoiceUnderLitigation(null, covered, "GD-1"), false);
});

test("normaliseCaseInvoices trims, upper-cases, rejects duplicates, bad or negative principal", () => {
  const r = normaliseCaseInvoices([{ vrNo: " gd-1 ", principalClaimed: "1,00,000.50" }, { vrNo: "GD-2", principalClaimed: "0" }, { vrNo: "", principalClaimed: "" }]);
  assert.deepEqual(data(r), [{ vrNo: "GD-1", principalClaimed: 100000.5 }, { vrNo: "GD-2", principalClaimed: 0 }]); // blank row dropped
  assert.ok("error" in normaliseCaseInvoices([{ vrNo: "GD-1", principalClaimed: "1" }, { vrNo: "gd-1", principalClaimed: "2" }]));
  assert.ok("error" in normaliseCaseInvoices([{ vrNo: "GD-1", principalClaimed: "-5" }]));
  assert.ok("error" in normaliseCaseInvoices([{ vrNo: "GD-1", principalClaimed: "" }])); // a covered invoice needs its principal
  assert.deepEqual(normaliseCaseInvoices([]), { data: [] });
});

test("trail entry: type from the list (mail sent included), real date, and a note or a link", () => {
  assert.deepEqual([...TRAIL_TYPES], ["filing", "notice", "hearing", "mail_sent", "reply", "payment", "settlement_talk", "other"]);
  const ok = normaliseTrailEntry({ caseId: "c1", entryType: "mail_sent", entryDate: "2026-11-30", note: " Reminder sent ", link: "https://mail.google.com/x" });
  assert.ok("data" in ok);
  assert.equal(data(ok).note, "Reminder sent");
  assert.equal(data(ok).entryDate.toISOString(), "2026-11-30T00:00:00.000Z");
  assert.ok("error" in normaliseTrailEntry({ caseId: "c1", entryType: "gossip", entryDate: "2026-11-30", note: "x" }));
  assert.ok("error" in normaliseTrailEntry({ caseId: "c1", entryType: "notice", entryDate: "30/11/2026", note: "x" }));
  assert.ok("error" in normaliseTrailEntry({ caseId: "c1", entryType: "notice", entryDate: "2026-11-30" })); // empty entry
  assert.ok("error" in normaliseTrailEntry({ caseId: "c1", entryType: "notice", entryDate: "2026-11-30", link: "javascript:alert(1)" }));
  assert.ok("data" in normaliseTrailEntry({ caseId: "c1", entryType: "notice", entryDate: "2026-11-30", link: "https://drive.google.com/f" }));
});
