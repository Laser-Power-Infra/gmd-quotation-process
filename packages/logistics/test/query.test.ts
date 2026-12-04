import test from "node:test";
import assert from "node:assert/strict";
import { Prisma as Tender } from "@gmd/db-tender";
import { Prisma as Quotation } from "@gmd/db-quotation";
import { BLANK } from "@gmd/ui/components/data-table/types";
import { dispatchedOrderBy, dispatchedSql, dispatchedWhere } from "../src/server/dispatched";
import { toDispatchOrderBy, toDispatchSql, toDispatchWhere } from "../src/server/toDispatch";
import reducer, { setTab, tableActions } from "../src/state/slice";

const base = { page: 1, pageSize: 50, sort: null, search: "", filters: {} };
const flat = (q: { sql: string }) => q.sql.replace(/\s+/g, " ");
const HOSTILE = `x"; DROP TABLE "ContractReview"; --`;

test("tender and quotation Prisma.sql are the same runtime class, so fragments mix", () => {
  assert.equal(Tender.Sql, Quotation.Sql);
});

for (const [name, where, orderBy] of [
  ["toDispatch", toDispatchWhere, toDispatchOrderBy],
  ["dispatched", dispatchedWhere, dispatchedOrderBy],
] as const) {
  test(`${name}: hostile or unlisted filter, column search, date range and sort keys never reach the SQL`, () => {
    const w = where({
      ...base,
      filters: { [HOSTILE]: ["a"], stageNo: ["4"], diQty: ["1"] },
      columnSearch: { [HOSTILE]: "b", stageNo: "c" },
      dateRanges: { [HOSTILE]: { from: "2026-01-01", to: "" } },
    });
    assert.ok(!w.sql.includes("DROP") && !w.sql.includes("diQty") && !/x\."stageNo" = \?/.test(w.sql));
    assert.ok(!w.values.some((v) => ["a", "b", "c", "2026-01-01", "4", "1"].includes(v as string)));
    const o = orderBy({ ...base, sort: { key: HOSTILE, dir: "asc" } });
    assert.ok(!o.sql.includes("DROP"));
    assert.equal(flat(o), flat(orderBy(base)));
    assert.equal(flat(orderBy({ ...base, sort: { key: "stageNo", dir: "asc" } })), flat(orderBy(base)));
  });
}

test("toDispatch: listed filters are bound values; fully billed hidden unless the stage filter is used", () => {
  const w = toDispatchWhere({ ...base, filters: { party: ["ACME", BLANK] }, search: "ab c" });
  assert.match(flat(w), /\(x\."party" = \? OR x\."party" = ''\)/);
  assert.deepEqual(w.values, [5, "ACME", "%abc%"]);
  assert.match(flat(toDispatchWhere(base)), /x\."stageNo" < \?/);
  assert.doesNotMatch(flat(toDispatchWhere({ ...base, filters: { stage: ["Fully billed"] } })), /x\."stageNo" < \?/);
  assert.doesNotMatch(flat(toDispatchWhere(base, "stage")), /x\."stageNo" < \?/);
});

test("toDispatch: tiles ignore the stage filter; sort whitelists columns with a stable fallback", () => {
  const { head } = toDispatchSql({ ...base, filters: { stage: ["Bill"], state: ["WB"] } });
  assert.match(flat(head), /FROM x WHERE \(x\."state" = \?\)$/);
  assert.match(flat(toDispatchOrderBy({ ...base, sort: { key: "orderQty", dir: "desc" } })), /^x\."orderQty" DESC NULLS LAST, x\."contractNo", x\.id$/);
  assert.match(flat(toDispatchOrderBy({ ...base, sort: { key: "party", dir: "asc" } })), /^NULLIF\(lower\(x\."party"\), ''\) ASC NULLS LAST, /);
});

test("dispatched: default order is newest invoice first; date range and facets bind values", () => {
  assert.match(flat(dispatchedOrderBy(base)), /^x\."invoiceDate" DESC NULLS LAST, x\."invoiceNo"$/);
  const w = dispatchedWhere({ ...base, filters: { transporter: ["T1"] }, dateRanges: { invoiceDate: { from: "2026-01-01", to: "2026-01-31" } }, columnSearch: { truckNo: "wb 12" } });
  assert.deepEqual(w.values, ["T1", "%wb12%", "2026-01-01", "2026-01-31"]);
  assert.match(flat(dispatchedSql(base).rows), /LEFT JOIN "acc_master" a ON a\."acc_code" = s\."transporterCode"/);
  // Valve serials are read from the register by invoice no, ignoring spaces and case.
  assert.match(flat(dispatchedSql(base).rows), /FROM "valve_serial" .* LEFT JOIN v ON v\.k = upper\(regexp_replace\(g\."invoiceNo"/);
  assert.match(flat(toDispatchSql(base).rows), /x\."mcNo" AS "mcNo"/);
});

test("slice: To dispatch opens on the Dispatch stage and the user can clear it", () => {
  let s = reducer(undefined, { type: "init" });
  assert.deepEqual(s.toDispatch.filters, { stage: ["Bill"] });
  assert.deepEqual(s.dispatched.filters, {});
  s = reducer(s, setTab("dispatched"));
  assert.equal(s.tab, "dispatched");
  s = reducer(s, tableActions("toDispatch").setFilter({ key: "stage", values: [] }));
  assert.deepEqual(s.toDispatch.filters, {});
});
