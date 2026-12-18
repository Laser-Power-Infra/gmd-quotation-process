import { test } from "node:test";
import assert from "node:assert/strict";
import { topupMessage, topupQty } from "../lib/waMessages";

test("top-up qty asks only for the growth of the gap", () => {
  assert.equal(topupQty(540, 0), 540);
  assert.equal(topupQty(540, 540), 0);
  assert.equal(topupQty(600, 540), 60);
  assert.equal(topupQty(400, 540), 0);
});

test("top-up message has item and qty, no client or price", () => {
  const m = topupMessage("Tina", [{ code: "FSD040001", name: "Resilient seated sluice valve DN50 PN10", qty: 540 }]);
  assert.match(m, /Dear Tina,/);
  assert.match(m, /\(1\) Resilient seated sluice valve DN50 PN10\nQty: 540 nos/);
  assert.doesNotMatch(m, /FSD040001|Kalpataru|Rs|USD/);
});
