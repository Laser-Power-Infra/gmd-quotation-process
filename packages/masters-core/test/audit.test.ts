import { test } from "node:test";
import assert from "node:assert/strict";
import { diffMaster, logMasterChange, type AuditEntry } from "../src/audit";
import { buildOrderBy, buildWhere } from "../src/server/query";

const at = new Date("2026-12-03T10:00:00Z");
const base = { master: "utility", recordKey: "UTL-1", by: "asmita@x.com", at };

test("create writes one row, no field", () => {
  const rows = diffMaster({ ...base, before: null, after: { name: "NTPC" } });
  assert.deepEqual(rows, [{ ...base, action: "create", field: null, oldValue: null, newValue: null }]);
});

test("delete writes one row, no field", () => {
  const rows = diffMaster({ ...base, before: { name: "NTPC" }, after: null });
  assert.deepEqual(rows, [{ ...base, action: "delete", field: null, oldValue: null, newValue: null }]);
});

test("update writes one row per changed field with old/new, user and date", () => {
  const rows = diffMaster({ ...base, before: { name: "NTPC", state: "UP", n: 1 }, after: { name: "NTPC", state: "MP", n: 2 } });
  assert.deepEqual(
    rows.map((r) => [r.action, r.field, r.oldValue, r.newValue, r.by, r.at]),
    [["update", "state", "UP", "MP", "asmita@x.com", at], ["update", "n", "1", "2", "asmita@x.com", at]],
  );
});

test("no change writes nothing; null and undefined are the same", async () => {
  assert.deepEqual(diffMaster({ ...base, before: { a: null }, after: { a: undefined } }), []);
  const calls: AuditEntry[][] = [];
  await logMasterChange({ masterAuditLog: { createMany: async ({ data }) => void calls.push(data) } }, { ...base, before: { a: 1 }, after: { a: 1 } });
  assert.equal(calls.length, 0);
});

test("active flip is a deactivate/reactivate row; dates compare by value", () => {
  const d = new Date("2026-01-01T00:00:00Z");
  assert.deepEqual(diffMaster({ ...base, before: { active: true, d }, after: { active: false, d: new Date(d) } }).map((r) => [r.action, r.field]), [["deactivate", null]]);
  assert.equal(diffMaster({ ...base, before: { active: false }, after: { active: true } })[0].action, "reactivate");
});

test("logMasterChange hands the diff to createMany once", async () => {
  const calls: AuditEntry[][] = [];
  const rows = await logMasterChange({ masterAuditLog: { createMany: async ({ data }) => void calls.push(data) } }, { ...base, before: { a: 1 }, after: { a: 2 } });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], rows);
});

test("audit query: facets cascade, unknown keys ignored, date range inclusive", () => {
  const q = { page: 1, pageSize: 50, sort: null, search: "", filters: { master: ["flange"], by: ["a"], bogus: ["x"] }, dateRanges: { at: { from: "2026-12-01", to: "2026-12-02" } } };
  const w = buildWhere(q, "master") as { AND: object[] };
  assert.equal(w.AND.length, 3); // by + from + to
  assert.deepEqual(buildWhere({ ...q, filters: {}, dateRanges: {} }), {});
  assert.deepEqual(buildOrderBy({ key: "nope", dir: "asc" }), [{ at: "desc" }, { id: "asc" }]);
  assert.deepEqual(buildOrderBy({ key: "by", dir: "asc" })[0], { by: "asc" });
});
