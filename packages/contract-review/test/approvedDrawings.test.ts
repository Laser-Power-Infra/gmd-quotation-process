import test from "node:test";
import assert from "node:assert/strict";
import { lineFamily, planApprovedDrawings, poMatches, ratingBar, type ApprovedSheet, type ReviewLine } from "../src/lib/approvedDrawings";

const line = (over: Partial<ReviewLine> = {}): ReviewLine => ({
  id: "a", contractNo: "SD26Y-1", itemCode: "F1", poNo: "PO12345/ABC", status: "Live", item: "SLV", itemName: "SLUICE VALVE NON-RISING",
  partyItemName: null, size: "80", pnRating: "PN - 16", orderQty: "20", actuator: null, diagramUrl: null, ...over,
});
const sheet = (over: Partial<ApprovedSheet> = {}): ApprovedSheet => ({
  file: 0, page: 4, doc: "GAD", family: "SLV", pn: 16, sizes: [{ mm: 80, holes: 8, qty: null }, { mm: 100, holes: 8, qty: null }], rising: false, actuated: false,
  castSteel: false, drilling: "9523", drawingNo: null, ...over,
});
const cover = [{ file: 0, page: 1 }];
const known = new Set(["SLV", "SLV-9523"]);
const plan = (l: ReviewLine, s: ApprovedSheet[]) => planApprovedDrawings([l], s, cover, known)[0];

test("PO nos match as whole numbers only", () => {
  assert.ok(poMatches("ABPO01050/SITE-NORTH BLOCK", "ABPO01050"));
  assert.ok(poMatches("WXYZ/2026-27/0650", "WXYZ/2026-27/0650"));
  assert.ok(poMatches("PO No. WXYZ-2026-27-0650", "wxyz/2026-27/0650"));
  assert.ok(!poMatches("ABPO01050/X", "ABPO0105"));
  assert.ok(!poMatches("ABPO01050/X", "PO01050"));
  assert.ok(!poMatches("ORDER 2026", "2026"));
  assert.ok(!poMatches(null, "ABPO01050"));
});

test("ratings and families are read the way the app writes them", () => {
  assert.deepEqual(["PN - 16", "PN 1.6", "1.0 MPa", "PN-10", "PN 2.5"].map(ratingBar), [16, 16, 10, 10, 25]);
  assert.deepEqual(["PN-10/16", "CLASS-150#", null].map(ratingBar), [null, null, null]);
  assert.deepEqual(["TPAV+SLV-9523", "TPAV", "SLV-9523", "SLV METAL", "BFV", "", "XYZ"].map(lineFamily), ["TPAV+SLV", "TPAV", "SLV", "SLV METAL", "BFV", null, null]);
});

test("each line gets the letter and its own sheet, and 8 holes at DN 80 marks it 9523", () => {
  const p = plan(line(), [sheet(), sheet({ page: 5, pn: 10 }), sheet({ page: 6, family: "BFV" })]);
  assert.equal(p.action, "attach");
  assert.ok(p.action === "attach");
  assert.deepEqual(p.pages, [{ file: 0, page: 1 }, { file: 0, page: 4 }]);
  assert.equal(p.newItem, "SLV-9523");
});

test("anything short of one exact fit goes to review", () => {
  const reasons: [ReviewLine, ApprovedSheet[], RegExp][] = [
    [line(), [sheet({ pn: 10 })], /order PN 16, drawing PN 10/],
    [line(), [sheet(), sheet({ page: 9 })], /2 approved sheets/],
    [line({ itemName: "SLUICE VALVE RISING" }), [sheet()], /rising/],
    [line({ itemName: "SLUICE VALVE_ACT_" }), [sheet()], /actuator/],
    [line({ size: "150" }), [sheet()], /no approved sheet/],
    [line({ item: null }), [sheet()], /blank or unclear/],
    [line({ pnRating: "PN-10/16" }), [sheet()], /blank or unclear/],
  ];
  for (const [l, s, why] of reasons) {
    const p = plan(l, s);
    assert.ok(p.action === "review", why.source);
    assert.match(p.reason, why);
  }
});

test("an existing drawing is never replaced; only this intake's own GTP gives way to a drawing", () => {
  assert.equal(plan(line({ diagramUrl: "https://x/1-a.pdf" }), [sheet()]).action, "skip");
  const own = line({ diagramUrl: "https://x/1-F1_SLV_80_approved_GTP.pdf" });
  assert.equal(plan(own, [sheet()]).action, "attach");
  assert.equal(plan(own, [sheet({ doc: "GTP" })]).action, "skip");
});

test("a GTP travels with its drawing, or alone when the mail has no drawing for the line", () => {
  const gtp = sheet({ doc: "GTP", page: 8, pn: null, sizes: [] });
  const both = plan(line(), [sheet(), gtp]);
  assert.ok(both.action === "attach" && !both.gtpOnly);
  assert.deepEqual(both.pages.map((p) => p.page), [1, 4, 8]);
  const alone = plan(line(), [gtp]);
  assert.ok(alone.action === "attach" && alone.gtpOnly);
  assert.equal(alone.newItem, null);
});

test("a hole count that contradicts the standard is flagged, not changed", () => {
  const p = plan(line({ item: "SLV-9523" }), [sheet({ sizes: [{ mm: 80, holes: 4, qty: null }] })]);
  assert.ok(p.action === "attach");
  assert.equal(p.newItem, null);
  assert.match(p.notes.join(), /4 holes at DN 80/);
  const other = plan(line({ size: "100" }), [sheet()]);
  assert.ok(other.action === "attach" && other.newItem === null && !other.notes.length);
});

test("a printed PO quantity has to agree with the order", () => {
  const at = (pn: number, qty: number | null, page = 4) => sheet({ page, pn, sizes: [{ mm: 80, holes: 8, qty }] });
  // One approval set can cover two POs: a sheet printed for 2 nos is not this 20 nos order's.
  const other = plan(line(), [at(16, 2)]);
  assert.ok(other.action === "review");
  assert.match(other.reason, /order 20, drawing 2/);
  assert.equal(plan(line(), [at(16, 20)]).action, "attach");
  assert.equal(plan(line({ orderQty: "1,020" }), [at(16, 1020)]).action, "attach");
  assert.equal(plan(line({ orderQty: null }), [at(16, 20)]).action, "review");
  // Merged line: 13 at PN 10 and 7 at PN 16.
  const merged = plan(line(), [at(10, 13, 8), at(16, 7, 9)]);
  assert.ok(merged.action === "attach");
  assert.deepEqual(merged.pages.map((p) => p.page), [1, 8, 9]);
  assert.equal(merged.newItem, null);
});
