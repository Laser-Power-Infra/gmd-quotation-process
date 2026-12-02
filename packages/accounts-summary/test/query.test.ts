import test from "node:test";
import assert from "node:assert/strict";
import { buildWhere, pageSql, tilesSql } from "../src/server/query";

const flat = (q: { sql: string }) => q.sql.replace(/\s+/g, " ");
const base = { page: 1, pageSize: 25, sort: null, search: "" };

test("view picks the ledger: creditors read Creditor + CreditorAdvance, debtors read Debtor", () => {
  const c = flat(pageSql({ ...base, extra: { view: "creditor" } }, "2026-12-02").rows);
  assert.match(c, /FROM "Creditor" c/);
  assert.match(c, /FROM "CreditorAdvance"/);
  const d = flat(pageSql({ ...base, extra: { view: "debtor" } }, "2026-12-02").rows);
  assert.match(d, /FROM "Debtor" d/);
  assert.doesNotMatch(d, /CreditorAdvance/);
  assert.match(flat(pageSql(base, "2026-12-02").rows), /FROM "Creditor" c/); // default view: creditors
});

test("ageing: days past due falls back to the voucher date; buckets and over-90 are SQL aggregates", () => {
  const s = flat(pageSql(base, "2026-12-02").rows);
  assert.match(s, /coalesce\(c\."dueDate", c\."vrDate"\)::date/);
  assert.match(s, /sum\(bal\) FILTER \(WHERE bal > 0 AND days > 90\)/);
});

test("paging in SQL: page 2 of 25 is OFFSET 25; page size capped at 200; search is a server predicate", () => {
  assert.deepEqual(pageSql({ ...base, page: 2 }, "2026-12-02").rows.values.slice(-2), [25, 25]);
  assert.equal(pageSql({ ...base, pageSize: 5000 }, "2026-12-02").rows.values.at(-2), 200);
  assert.match(flat(buildWhere("Acme Ltd")), /LIKE \?/);
  assert.deepEqual(buildWhere("Acme Ltd").values, ["%acmeltd%"]);
});

test("tiles: due today is days = 0, next 7 days is days -1..-7, all aggregated over the whole ledger", () => {
  const s = flat(tilesSql("creditor", "2026-12-02"));
  assert.match(s, /days = 0\), 0\)::float8 AS "dueToday"/);
  assert.match(s, /days < 0 AND days >= -7\), 0\)::float8 AS "dueNext7"/);
  assert.doesNotMatch(s, /LIMIT|OFFSET/);
});
