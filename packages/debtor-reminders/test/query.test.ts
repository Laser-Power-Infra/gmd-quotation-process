import test from "node:test";
import assert from "node:assert/strict";
import { buildWhere, pageSql } from "../src/server/query";

const flat = (q: { sql: string }) => q.sql.replace(/\s+/g, " ");
const q = { filters: {}, search: "" };

test("held tab: only Held and Planned rows of DebtorReminder; default view is Held", () => {
  const p = pageSql("held", { ...q, page: 1, pageSize: 50, sort: null });
  assert.match(flat(p.rows), /FROM "DebtorReminder" d WHERE d\.status IN \('Held', 'Planned'\)/);
  assert.match(flat(p.rows), /r\.status = 'Held'/);
  assert.match(flat(p.rows), /LIMIT \? OFFSET \?/);
});

test("log tab: Sent / Failed / Stopped only; view narrows to one status", () => {
  const p = pageSql("log", { ...q, page: 1, pageSize: 50, sort: null });
  assert.match(flat(p.rows), /d\.status IN \('Sent', 'Failed', 'Stopped'\)/);
  assert.match(flat(buildWhere("log", { ...q, extra: { view: "failed" } })), /r\.status = 'Failed'/);
});

test("paging is in SQL: page 3 of 25 is OFFSET 50, page size is capped at 200", () => {
  const p = pageSql("held", { ...q, page: 3, pageSize: 25, sort: null });
  assert.deepEqual(p.rows.values.slice(-2), [25, 50]);
  assert.equal(pageSql("held", { ...q, page: 1, pageSize: 9999, sort: null }).rows.values.at(-2), 200);
});

test("facet filter skips its own column but keeps the others", () => {
  const where = flat(buildWhere("held", { filters: { status: ["Held"], stage: ["2"] }, search: "" }, "status"));
  assert.doesNotMatch(where, /r\."status"/);
  assert.match(where, /r\."stage"/);
});

test("reads only: no write statement in the query module", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../src/server/query.ts", import.meta.url), "utf8");
  assert.doesNotMatch(src, /INSERT|UPDATE |DELETE|\.create\(|\.update\(/);
});
