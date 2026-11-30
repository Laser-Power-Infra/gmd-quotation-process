import test from "node:test";
import assert from "node:assert/strict";
import { BLANK } from "@gmd/ui/components/data-table/types";
import { buildOrderBy, buildWhere, pageSql, SPECS, todayOf } from "../src/server/query";

const c = { today: "2026-11-30", lcNames: ["KALPATARU PROJECTS INTERNATIONAL LIMITED"] };
const base = { page: 1, pageSize: 50, sort: null, search: "", filters: {} };
const flat = (q: { sql: string }) => q.sql.replace(/\s+/g, " ");

test("todayOf: local date", () => assert.equal(todayOf(new Date(2026, 10, 5)), "2026-11-05"));

test("LC tab: present value is the latest LC amount less every BOE, in SQL", () => {
  const s = flat(SPECS.lc.cte(c));
  assert.match(s, /coalesce\(l\."amendedAmount", l\."lcAmount"\) - coalesce\(u\.used, 0\)/);
  assert.match(s, /FROM "Boe" GROUP BY 1/);
});

test("BOE tab: status, days pending and both variances come from SQL", () => {
  const s = flat(SPECS.boe.cte(c));
  assert.match(s, /WHEN b\."realisationDate" IS NOT NULL THEN 'Realised' WHEN b\."acceptanceDate" IS NOT NULL THEN 'Accepted' ELSE 'Lodged'/);
  assert.match(s, /CASE x\.status WHEN 'Realised' THEN NULL WHEN 'Accepted' THEN \?::date - b\."acceptanceDate"::date ELSE \?::date - b\."boeDate"::date END/);
  assert.match(s, /b\."boeAmount" - coalesce\(bi\.total, 0\)/); // vs invoice amounts on the BOE
  assert.match(s, /b\."boeAmount" - bb\.bal/); // vs invoice balance in the ledger
  assert.deepEqual(SPECS.boe.cte(c).values.filter((v) => v === "2026-11-30"), ["2026-11-30", "2026-11-30"]);
});

test("BOE pending reports are views on the status", () => {
  assert.equal(buildWhere("boe", { ...base, extra: { view: "notAccepted" } }).sql, "true AND r.status = 'Lodged'");
  assert.equal(buildWhere("boe", { ...base, extra: { view: "notRealised" } }).sql, "true AND r.status = 'Accepted'");
  assert.equal(buildWhere("boe", { ...base, extra: { view: "bogus" } }).sql, "true");
});

test("interest report: realised BOEs only, grouped by client and month", () => {
  const s = flat(SPECS.interest.cte(c));
  assert.match(s, /WHERE b\."realisationDate" IS NOT NULL GROUP BY l\."accCode", .*to_char\(b\."realisationDate", 'YYYY-MM'\)/);
  assert.match(s, /sum\(coalesce\(b\."interestDeducted", 0\)\)/);
});

test("clients tab: suggestion binds the names; none = no name test", () => {
  assert.ok(SPECS.clients.cte(c).values.includes("KALPATARU PROJECTS INTERNATIONAL LIMITED"));
  assert.ok(!flat(SPECS.clients.cte({ ...c, lcNames: [] })).includes(" IN ()"));
  assert.match(flat(buildWhere("clients", { ...base, extra: { view: "lc" } })), /r\.suggested = 'Yes' OR r\."lcApplicable" <> 'Unconfirmed'/);
  assert.equal(buildWhere("clients", { ...base, extra: { view: "all" } }).sql, "true");
});

test("buildWhere: facets, blank, search, dates; unknown / non-filter columns ignored; facet drops its own filter", () => {
  const w = buildWhere("boe", { ...base, filters: { status: ["Lodged", BLANK], boeNo: ["x"], bogus: ["y"] }, search: "Ab C", dateRanges: { boeDate: { from: "2026-04-01", to: "" }, status: { from: "a", to: "b" } } });
  assert.match(flat(w), /\(btrim\(coalesce\(r\."status"::text, ''\)\) = \? OR btrim\(coalesce\(r\."status"::text, ''\)\) = ''\)/);
  assert.ok(!w.sql.includes("bogus"));
  assert.match(flat(w), /r\."boeDate" >= \?/);
  assert.deepEqual(w.values, ["Lodged", "2026-04-01", "%abc%"]);
  assert.equal(buildWhere("boe", { ...base, filters: { status: ["Lodged"] } }, "status").sql, "true");
});

test("buildOrderBy: text, number, fallback", () => {
  assert.match(flat(buildOrderBy("boe", { key: "pendingDays", dir: "desc" })), /^r\."pendingDays" DESC NULLS LAST, r\."boeDate" DESC/);
  assert.match(flat(buildOrderBy("boe", { key: "status", dir: "asc" })), /NULLIF\(lower\(.*\), ''\) ASC NULLS LAST/);
  assert.equal(buildOrderBy("lc", { key: "nope", dir: "asc" }).sql, buildOrderBy("lc", null).sql);
});

test("pageSql clamps the page size", () => {
  assert.deepEqual(pageSql("lc", { ...base, pageSize: 9999, page: 3 }, c).rows.values.slice(-2), [200, 400]);
});
