import test from "node:test";
import assert from "node:assert/strict";
import { crUpdate, newestCrRates, pdVariance, type CrItem } from "../lib/crRates";

const row = (itemCode: string, rate: string | null, d: string | null) => ({ itemCode, rate, dateOfContract: d, createdAt: new Date("2025-01-01") });
const item = (o: Partial<CrItem> = {}): CrItem => ({ erpItemCode: "A1", contractReviewRate: null, pdcostValidation: null, productCost: 100, sent: false, contractLinked: false, ...o });

test("newest contract with a rate wins", () => {
  const r = newestCrRates([row("A1", "120", "2026-01-01"), row("a1 ", "150", "2026-06-01"), row("A1", null, "2026-09-01"), row("B2", "9", null)]);
  assert.equal(r.get("A1"), "150");
  assert.equal(r.get("B2"), "9");
});

test("variance", () => {
  assert.equal(pdVariance("1,50", 100), "50.00%");
  assert.equal(pdVariance("150", 0), null);
  assert.equal(pdVariance(null, 10), null);
});

test("open docket follows the contract; sent or linked only fills a blank", () => {
  const rates = new Map([["A1", "150"]]);
  assert.deepEqual(crUpdate(item(), rates), { contractReviewRate: "150", pdcostValidation: "50.00%" });
  assert.equal(crUpdate(item({ contractReviewRate: "140" }), rates)?.contractReviewRate, "150");
  assert.equal(crUpdate(item({ contractReviewRate: "140", sent: true }), rates), null);
  assert.equal(crUpdate(item({ contractReviewRate: "140", contractLinked: true }), rates), null);
  assert.equal(crUpdate(item({ sent: true }), rates)?.contractReviewRate, "150");
  assert.equal(crUpdate(item({ contractReviewRate: "150", pdcostValidation: "50.00%" }), rates), null);
});

test("a rate of another code is cleared; no code is left alone", () => {
  assert.deepEqual(crUpdate(item({ erpItemCode: "Z9", contractReviewRate: "150" }), new Map()), { contractReviewRate: null, pdcostValidation: null });
  assert.equal(crUpdate(item({ erpItemCode: null, contractReviewRate: "150" }), new Map()), null);
});
