import test from "node:test";
import assert from "node:assert/strict";
import { boeStatus, boeVariance, diffFields, lcBillView, normaliseBoe, normaliseLc, pendingDays, presentLcValue, suggestsLc } from "../src/logic";

test("present LC value: latest amendment (or original) less every BOE lodged", () => {
  assert.equal(presentLcValue(5_000_000, null, [1_000_000, 503_137]), 3_496_863);
  assert.equal(presentLcValue(5_000_000, 4_000_000, [1_000_000]), 3_000_000); // amendment replaces the original amount
  assert.equal(presentLcValue(100, null, []), 100);
  assert.equal(presentLcValue(100, null, [150]), -50); // over-drawn is shown, not blocked
});

test("variance is shown, never forced to zero", () => {
  assert.equal(boeVariance(1000, [600, 400]), 0);
  assert.equal(boeVariance(950, [600, 400]), -50); // credit note for short material
  assert.equal(boeVariance(1000, []), 1000);
  assert.equal(boeVariance(0.3, [0.1, 0.2]), 0); // no float drift
});

test("BOE status follows the dates", () => {
  assert.equal(boeStatus({}), "Lodged");
  assert.equal(boeStatus({ acceptanceDate: "2026-07-01" }), "Accepted");
  assert.equal(boeStatus({ acceptanceDate: "2026-07-01", realisationDate: "2026-08-01" }), "Realised");
  assert.equal(boeStatus({ realisationDate: "2026-08-01" }), "Realised");
});

test("days pending: Lodged since BOE date, Accepted since acceptance, Realised none", () => {
  const b = { boeDate: "2026-11-01" };
  assert.equal(pendingDays(b, "2026-11-30"), 29);
  assert.equal(pendingDays({ ...b, acceptanceDate: "2026-11-10" }, "2026-11-30"), 20);
  assert.equal(pendingDays({ ...b, acceptanceDate: "2026-11-10", realisationDate: "2026-11-20" }, "2026-11-30"), null);
  assert.equal(pendingDays({ boeDate: "2026-10-31" }, "2026-11-01"), 1); // month edge
});

test("open bills: a debit with no BOE is flagged, a credit is not, a linked bill shows the BOE", () => {
  assert.deepEqual(lcBillView(500, null), { notLodged: true, lcNo: null, boeNo: null, boeDate: null, boeStatus: null, realisationDate: null, interestDeducted: null });
  assert.equal(lcBillView(-500, null), null);
  assert.equal(lcBillView(0, undefined), null);
  const link = { lcNo: "LC1", boeNo: "GMDSPL/SIB/018/26-27", boeDate: "2026-11-01", boeStatus: "Lodged", realisationDate: null, interestDeducted: null };
  assert.deepEqual(lcBillView(500, link), { notLodged: false, ...link });
});

test("LC suggestion from Contracts text", () => {
  assert.ok(suggestsLc("100% by irrevocable LC at sight", null));
  assert.ok(suggestsLc("L/C 90 days", ""));
  assert.ok(suggestsLc("Letter of Credit", null));
  assert.ok(suggestsLc("", "LOLC403012602533"));
  assert.ok(!suggestsLc("30 days from invoice", "SBIN12345"));
  assert.ok(!suggestsLc("Cash Credit", null)); // "c c" letters inside words do not count
  assert.ok(!suggestsLc("BLCK finish", null));
});

const boe = { boeNo: "GMDSPL/SIB/018/26-27", boeDate: "2026-11-01", lcId: "lc1", boeAmount: "1,00,000", invoices: [{ invoiceNo: "GD26Y-1", amount: "60000" }, { invoiceNo: "", amount: "" }, { invoiceNo: "GD26Y-2", amount: "40000" }] };

test("normaliseBoe: parses, skips blank invoice rows, defaults net credited", () => {
  const r = normaliseBoe({ ...boe, realisationDate: "2026-12-01", amountRealised: "100000", interestDeducted: "1500" });
  assert.ok(r.ok);
  assert.equal(r.data.boeAmount, 100000);
  assert.equal(r.data.invoices.length, 2);
  assert.equal(r.data.netCredited, 98500);
  const explicit = normaliseBoe({ ...boe, realisationDate: "2026-12-01", amountRealised: "100000", netCredited: "98000" });
  assert.ok(explicit.ok && explicit.data.netCredited === 98000);
});

test("normaliseBoe: rejects bad input, not a variance", () => {
  const err = (patch: object) => { const r = normaliseBoe({ ...boe, ...patch }); return r.ok ? null : r.error; };
  assert.match(err({ boeNo: " " })!, /BOE no/);
  assert.match(err({ lcId: "" })!, /LC/);
  assert.match(err({ boeAmount: "abc" })!, /BOE amount/);
  assert.match(err({ boeDate: "2026-02-30" })!, /boeDate/);
  assert.match(err({ realisationDate: "2026-12-01" })!, /amount realised/);
  assert.match(err({ invoices: [{ invoiceNo: "A", amount: "1" }, { invoiceNo: " a ", amount: "2" }] })!, /twice/);
  assert.match(err({ invoices: [{ invoiceNo: "A", amount: "" }] })!, /amount/);
  assert.equal(err({ invoices: [{ invoiceNo: "A", amount: "5" }] }), null); // 5 vs 100000: variance, still saved
});

test("normaliseLc", () => {
  const ok = normaliseLc({ accCode: "K1", lcNo: "LOLC403012602533", lcAmount: "50,00,000", lcDate: "2026-06-16" });
  assert.ok(ok.ok && ok.data.lcAmount === 5_000_000 && ok.data.amendedAmount === null);
  assert.ok(!normaliseLc({ accCode: "", lcNo: "x", lcAmount: 1 }).ok);
  assert.ok(!normaliseLc({ accCode: "K1", lcNo: "x", lcAmount: 0 }).ok);
  assert.ok(!normaliseLc({ accCode: "K1", lcNo: "x", lcAmount: 1, amendedAmount: "zz" }).ok);
});

test("diffFields logs only what changed", () => {
  assert.deepEqual(diffFields({ a: "1", b: null, c: 5 }, { a: "1", b: "x", c: 6, d: "" }), [
    { field: "b", oldValue: null, newValue: "x" },
    { field: "c", oldValue: "5", newValue: "6" },
  ]);
  assert.equal(diffFields(null, { a: "1" }).length, 1);
});
