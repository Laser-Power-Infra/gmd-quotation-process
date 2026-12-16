import assert from "node:assert/strict";
import { test } from "node:test";
import { pairReissued } from "../src/reissued";
import { isSkippedParty } from "../src/rules";

const l = (invoiceNo: string, date: string, qty: number, value: number) => ({ invoiceNo, date, qty, value });

test("pairs by content, not by number offset; merged lines and rounding still match", () => {
  const { pairs, unpaired } = pairReissued([
    l("155/2022-23", "28-Jan-23", 5, 100), l("157/2022-23", "29-Jan-23", 2, 900), // 156 was never issued
    l("GD22Y-00013", "28-Jan-23", 5, 100), l("GD22Y-00014", "29-Jan-23", 2, 900),
    l("212/2022-23", "31-Mar-23", 2, 51234), l("212/2022-23", "31-Mar-23", 4, 102468), l("GD22Y-00068", "31-Mar-23", 6, 153702),
    l("190/2022-23", "09-Mar-23", 6290, 191898), l("GD22Y-00046", "09-Mar-23", 6290, 191908),
  ]);
  assert.deepEqual([...pairs], [["155/2022-23", "GD22Y-00013"], ["157/2022-23", "GD22Y-00014"], ["190/2022-23", "GD22Y-00046"], ["212/2022-23", "GD22Y-00068"]]);
  assert.deepEqual(unpaired, []);
});

test("equal invoices of one day pair in order; an ERP number with no twin is reported; other years are left alone", () => {
  const { pairs, unpaired } = pairReissued([
    l("184/2022-23", "27-Feb-23", 2, 50), l("185/2022-23", "27-Feb-23", 2, 50), l("GD22Y-00040", "27-Feb-23", 2, 50), l("GD22Y-00041", "27-Feb-23", 2, 50),
    l("GD22Y-00099", "01-Mar-23", 1, 1), l("GD23Y-00002", "27-Feb-23", 2, 50), l("140/2022-23", "30-Dec-22", 7, 7),
  ]);
  assert.deepEqual([...pairs], [["184/2022-23", "GD22Y-00040"], ["185/2022-23", "GD22Y-00041"]]);
  assert.deepEqual(unpaired, ["GD22Y-00099"]);
});

test("Ceebuild and Suncity are left out like the group companies", () => {
  for (const p of ["CEEBUILD COMPANY PRIVATE LIMITED", "SUNCITY SHEETS PVT LTD"]) assert.ok(isSkippedParty(p, ["CEEBUILD", "SUNCITY SHEETS"]));
});
