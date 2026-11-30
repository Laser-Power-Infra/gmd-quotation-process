import test from "node:test";
import assert from "node:assert/strict";
import { casesCte, hearingsSql, staleSql } from "../src/server/litigation";

const flat = (q: { sql: string }) => q.sql.replace(/\s+/g, " ");

test("live cases: debtor ledger, status not blank / None / Closed; principal prefers the covered invoices", () => {
  const s = flat(casesCte());
  assert.match(s, /lc\.ledger = 'debtor' AND lc\.status IS NOT NULL AND lc\.status NOT IN \('', 'None', 'Closed'\)/);
  assert.match(s, /coalesce\(\(SELECT sum\(i\."principalClaimed"\) FROM "PartyLegalCaseInvoice" i WHERE i\."caseId" = lc\.id\), lc\."claimAmount", 0\)/);
  assert.match(s, /max\(coalesce\(l\."entryDate", l\."changedAt"\)\)/); // a hand entry counts by its own date, a field edit by when it was made
});

test("hearings bucket: today through today + 30 days, soonest first", () => {
  const q = hearingsSql("2026-11-30");
  assert.match(flat(q), /WHERE hearing BETWEEN \?::date AND \?::date \+ 30 ORDER BY hearing/);
  assert.deepEqual(q.values.slice(0, 2), ["2026-11-30", "2026-11-30"]);
});

test("stale bucket: never touched or last activity before today - 30; settled cases left out", () => {
  const q = staleSql("2026-11-30");
  assert.match(flat(q), /coalesce\(stage, ''\) <> 'Settled' AND \("lastActivity" IS NULL OR "lastActivity" < \?::date - 30\)/);
  assert.match(flat(q), /ORDER BY "lastActivity" NULLS FIRST/);
});
