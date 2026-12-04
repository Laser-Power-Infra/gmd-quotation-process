import test from "node:test";
import assert from "node:assert/strict";
import { brsStatement, carryExplanations, matchBank, rowKey, type BankLine, type ErpLine } from "../src/match";

// Synthetic fixtures: Puja's 25-Nov BRS and duplicate list have not arrived, so these stand in for the golden files.
const bank = (id: string, date: string, deposit: number, withdrawal = 0, utr = "", narration = ""): BankLine => ({ id, date, deposit, withdrawal, utr, narration });
const erp = (id: string, date: string, drAmt: number, crAmt = 0, o: Partial<ErpLine> = {}): ErpLine => ({ id, vrNo: id, date, drAmt, crAmt, ...o });
const one = (rows: ReturnType<typeof matchBank>, f: (r: ReturnType<typeof matchBank>[number]) => boolean) => rows.find(f);

test("UTR match beats amount: same UTR pairs even when another line has the same amount", () => {
  const rows = matchBank([bank("b1", "2026-11-10", 1000, 0, "UTR123"), bank("b2", "2026-11-10", 1000, 0, "UTR999")], [erp("e1", "2026-11-10", 1000, 0, { utr: "utr-999" }), erp("e2", "2026-11-10", 1000, 0, { utr: "UTR123" })]);
  assert.equal(one(rows, (r) => r.bankId === "b1")?.erpId, "e2");
  assert.equal(one(rows, (r) => r.bankId === "b2")?.erpId, "e1");
  assert.ok(rows.every((r) => r.status === "Matched" && r.matchKey === "utr"));
});

test("UTR match with a different amount is an AmountMismatch with the difference", () => {
  const [r] = matchBank([bank("b1", "2026-11-10", 1000, 0, "U1")], [erp("e1", "2026-11-10", 900, 0, { utr: "U1" })]);
  assert.equal(r.status, "AmountMismatch");
  assert.equal(r.difference, 100);
});

test("amount + direction + window: nearest date wins, one-to-one", () => {
  const rows = matchBank([bank("b1", "2026-11-10", 500)], [erp("e1", "2026-11-03", 500), erp("e2", "2026-11-09", 500)]);
  assert.equal(one(rows, (r) => r.bankId === "b1")?.erpId, "e2");
  assert.equal(one(rows, (r) => r.erpId === "e1")?.status, "InErpNotBank");
});

test("window: 11 days apart does not match, 10 does", () => {
  assert.equal(matchBank([bank("b", "2026-11-20", 500)], [erp("e", "2026-11-09", 500)]).length, 2);
  assert.equal(matchBank([bank("b", "2026-11-20", 500)], [erp("e", "2026-11-10", 500)])[0].status, "Matched");
});

test("direction: a deposit never matches an ERP payment of the same amount", () => {
  const rows = matchBank([bank("b", "2026-11-10", 500)], [erp("e", "2026-11-10", 0, 500)]);
  assert.deepEqual(rows.map((r) => r.status).sort(), ["InBankNotErp", "InErpNotBank"]);
});

test("tolerance: bank charge of 5 matches with tolerance 10, not with 0", () => {
  assert.equal(matchBank([bank("b", "2026-11-10", 0, 995)], [erp("e", "2026-11-10", 0, 1000)], { tolerance: 10 })[0].status, "Matched");
  assert.equal(matchBank([bank("b", "2026-11-10", 0, 995)], [erp("e", "2026-11-10", 0, 1000)]).length, 2);
});

test("forex: ERP FC amount x rate matches the bank INR credit", () => {
  const [r] = matchBank([bank("b", "2026-11-10", 83_000)], [erp("e", "2026-11-10", 1, 0, { fcAmount: 1000, exchangeRate: 83 })]);
  assert.equal(r.status, "Matched");
  assert.equal(r.matchKey, "forex");
});

test("party bill no in narration pairs when amounts differ (AmountMismatch)", () => {
  const [r] = matchBank([bank("b", "2026-11-10", 0, 4000, "", "NEFT ACME INV/2026/77 PART")], [erp("e", "2026-11-10", 0, 5000, { partyBillNo: "INV/2026/77" })]);
  assert.equal(r.status, "AmountMismatch");
  assert.equal(r.matchKey, "bill");
  assert.equal(r.difference, 1000);
});

test("group rule: salary lines add up to one ERP lump", () => {
  const rows = matchBank(
    [bank("b1", "2026-11-30", 0, 300, "", "SALARY A"), bank("b2", "2026-11-30", 0, 700, "", "SALARY B")],
    [erp("e1", "2026-11-30", 0, 1000, { narration: "Salary for Nov" })],
    { groupRules: [{ key: "salary", bankContains: "SALARY", erpContains: "Salary" }] },
  );
  assert.equal(rows.length, 2);
  assert.ok(rows.every((r) => r.status === "Matched" && r.groupId === "salary:out"));
});

test("group rule that does not add up leaves everything as exceptions", () => {
  const rows = matchBank([bank("b1", "2026-11-30", 0, 300, "", "SALARY A")], [erp("e1", "2026-11-30", 0, 1000, { narration: "Salary" })], { groupRules: [{ key: "salary", bankContains: "SALARY", erpContains: "Salary" }] });
  assert.deepEqual(rows.map((r) => r.status).sort(), ["InBankNotErp", "InErpNotBank"]);
});

test("duplicate ERP entry: second line with the same UTR is DuplicateErp pointing at the bank line", () => {
  const rows = matchBank([bank("b", "2026-11-10", 1000, 0, "U1")], [erp("e1", "2026-11-10", 1000, 0, { utr: "U1" }), erp("e2", "2026-11-11", 1000, 0, { utr: "U1" })]);
  const d = one(rows, (r) => r.status === "DuplicateErp");
  assert.equal(d?.erpId, "e2");
  assert.equal(d?.bankId, "b");
  assert.equal(rows.filter((r) => r.status === "Matched").length, 1);
});

test("same bill paid twice: two payments on one bill no, flagged on the later; both stay matched to the bank", () => {
  const rows = matchBank(
    [bank("b1", "2026-11-05", 0, 2000), bank("b2", "2026-11-12", 0, 2000)],
    [erp("e1", "2026-11-05", 0, 2000, { partyBillNo: "BILL-9" }), erp("e2", "2026-11-12", 0, 2000, { partyBillNo: "BILL-9" })],
  );
  assert.equal(rows.filter((r) => r.status === "Matched").length, 2);
  const t = rows.filter((r) => r.status === "SameBillTwice");
  assert.equal(t.length, 1);
  assert.equal(t[0].erpId, "e2");
});

test("leftovers: bank-only and ERP-only", () => {
  const rows = matchBank([bank("b", "2026-11-10", 100)], [erp("e", "2026-11-10", 0, 77)]);
  assert.equal(one(rows, (r) => r.bankId === "b")?.status, "InBankNotErp");
  assert.equal(one(rows, (r) => r.erpId === "e")?.status, "InErpNotBank");
});

test("deterministic and re-runnable: input order does not change the result", () => {
  const b = [bank("b1", "2026-11-10", 500), bank("b2", "2026-11-10", 500)];
  const e = [erp("e1", "2026-11-10", 500), erp("e2", "2026-11-10", 500)];
  assert.deepEqual(matchBank(b, e), matchBank([...b].reverse(), [...e].reverse()));
});

test("re-run keeps a manual explanation by stable row key, and a new result gets none", () => {
  const rows = matchBank([bank("b", "2026-11-10", 100)], []);
  const saved = new Map([[rowKey(rows[0]), { comment: "bank charge, booked next month", explained: true }]]);
  const again = carryExplanations(matchBank([bank("b", "2026-11-10", 100), bank("c", "2026-11-11", 50)], []), saved);
  assert.equal(again.find((r) => r.bankId === "b")?.explanation?.explained, true);
  assert.equal(again.find((r) => r.bankId === "c")?.explanation, null);
});

test("BRS as on date: difference is 0 when every one-sided item is accounted for", () => {
  // common 10000; ERP booked a 500 receipt the bank has not credited; bank charged 40 that ERP lacks
  const s = brsStatement({ bankBalance: 9_960, erpBalance: 10_500, inErpNotBank: [500], inBankNotErp: [-40] });
  assert.equal(s.difference, 0);
  assert.equal(brsStatement({ bankBalance: 10_000, erpBalance: 10_000, inErpNotBank: [500], inBankNotErp: [] }).difference, 500);
});
