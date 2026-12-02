// BRS matcher: Federal Bank statement lines against ERP bank ledger (BCA02) lines. Pure and deterministic:
// same inputs, same output, so it can re-run after every load. Passes, in order: UTR / tran id, amount + direction
// + date window (nearest wins, one-to-one, forex via FC amount x rate), party bill no in the narration, group rules
// (lump entries), then duplicates and leftovers. Manual explanations survive a re-run through `rowKey`.

export const MATCH_STATUSES = ["Matched", "InBankNotErp", "InErpNotBank", "DuplicateErp", "AmountMismatch", "SameBillTwice"] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];
export type MatchKey = "utr" | "amount" | "forex" | "bill" | "group";

export interface BankLine {
  /** Stable id (BankStatementLine.rowHash). */
  id: string;
  date: string; // yyyy-mm-dd
  /** UTR / tran id as printed by the bank; may be empty. */
  utr?: string | null;
  narration?: string | null;
  withdrawal: number;
  deposit: number;
}

export interface ErpLine {
  /** Stable id (ErpBankLedgerLine.id). */
  id: string;
  vrNo: string;
  date: string; // yyyy-mm-dd
  utr?: string | null;
  narration?: string | null;
  partyBillNo?: string | null;
  drAmt: number; // receipt into the bank
  crAmt: number; // payment out of the bank
  /** Foreign-currency amount and rate: the INR value is fcAmount x exchangeRate. */
  fcAmount?: number | null;
  exchangeRate?: number | null;
}

/** A lump-entry rule from Base data: bank lines containing `bankContains` add up to ERP lines containing `erpContains`. */
export interface GroupRule {
  key: string;
  bankContains: string;
  erpContains: string;
}

export interface MatchOptions {
  windowDays?: number; // default 10
  /** Allowed difference for a "Matched" (bank charges, rounding, forex), in rupees. Default 0. */
  tolerance?: number;
  groupRules?: GroupRule[];
}

export interface MatchRow {
  bankId: string | null;
  erpId: string | null;
  status: MatchStatus;
  matchKey: MatchKey | null;
  /** bank signed minus ERP signed (deposit and debit positive). */
  difference: number;
  groupId: string | null;
}

const DAY = 86_400_000;
const dayNum = (ymd: string) => Math.floor(Date.parse(`${ymd.slice(0, 10)}T00:00:00Z`) / DAY);
const norm = (s: string | null | undefined) => (s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const money = (n: number) => Math.round(n * 100) / 100;
const bankSigned = (b: BankLine) => money(b.deposit - b.withdrawal);
const erpSigned = (e: ErpLine) => money(e.drAmt - e.crAmt);
const erpInr = (e: ErpLine) => (e.fcAmount && e.exchangeRate ? money(Math.sign(erpSigned(e) || 1) * Math.abs(e.fcAmount) * e.exchangeRate) : null);
const byDateId = <T extends { date: string; id: string }>(a: T, b: T) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Stable key of one result row; exceptions and explanations hang on it. */
export const rowKey = (r: Pick<MatchRow, "status" | "bankId" | "erpId">) => `${r.status}|${r.bankId ?? ""}|${r.erpId ?? ""}`;

export function matchBank(bankIn: BankLine[], erpIn: ErpLine[], opts: MatchOptions = {}): MatchRow[] {
  const windowDays = opts.windowDays ?? 10;
  const tol = opts.tolerance ?? 0;
  const bank = [...bankIn].sort(byDateId);
  const erp = [...erpIn].sort(byDateId);
  const usedB = new Set<string>();
  const usedE = new Set<string>();
  const rows: MatchRow[] = [];
  const pair = (b: BankLine, e: ErpLine, matchKey: MatchKey, groupId: string | null = null, amount: number = erpSigned(e)) => {
    usedB.add(b.id);
    usedE.add(e.id);
    const difference = money(bankSigned(b) - amount);
    // outside tolerance, a pair found by UTR or bill no is an exception, not a clean match
    rows.push({ bankId: b.id, erpId: e.id, status: Math.abs(difference) <= tol ? "Matched" : "AmountMismatch", matchKey, difference, groupId });
  };
  const sameDirection = (b: BankLine, e: ErpLine) => Math.sign(bankSigned(b)) === Math.sign(erpSigned(e));

  // 1. UTR / tran id (a second ERP line on the same UTR is left for the duplicate pass)
  const erpByUtr = new Map<string, ErpLine[]>();
  for (const e of erp) {
    const u = norm(e.utr);
    if (u) erpByUtr.set(u, [...(erpByUtr.get(u) ?? []), e]);
  }
  for (const b of bank) {
    const u = norm(b.utr);
    const e = u ? erpByUtr.get(u)?.find((x) => !usedE.has(x.id) && sameDirection(b, x)) : undefined;
    if (e) pair(b, e, "utr");
  }

  // 2. amount + direction + window, nearest date first, one-to-one; the FC value counts as a second amount for forex lines
  const cands: { b: BankLine; e: ErpLine; dist: number; key: MatchKey; amount: number }[] = [];
  for (const b of bank) {
    if (usedB.has(b.id)) continue;
    for (const e of erp) {
      if (usedE.has(e.id) || !sameDirection(b, e)) continue;
      const dist = Math.abs(dayNum(b.date) - dayNum(e.date));
      if (dist > windowDays) continue;
      const fx = erpInr(e);
      if (Math.abs(bankSigned(b) - erpSigned(e)) <= tol) cands.push({ b, e, dist, key: "amount", amount: erpSigned(e) });
      else if (fx !== null && Math.abs(bankSigned(b) - fx) <= tol) cands.push({ b, e, dist, key: "forex", amount: fx });
    }
  }
  cands.sort((x, y) => x.dist - y.dist || (x.b.id < y.b.id ? -1 : x.b.id > y.b.id ? 1 : 0) || (x.e.id < y.e.id ? -1 : 1));
  for (const c of cands) if (!usedB.has(c.b.id) && !usedE.has(c.e.id)) pair(c.b, c.e, c.key, null, c.amount);

  // 3. party bill no found in the bank narration (amount may differ: AmountMismatch)
  for (const e of erp) {
    const bill = norm(e.partyBillNo);
    if (usedE.has(e.id) || bill.length < 3) continue;
    const hits = bank.filter((b) => !usedB.has(b.id) && sameDirection(b, e) && norm(b.narration).includes(bill) && Math.abs(dayNum(b.date) - dayNum(e.date)) <= windowDays * 3);
    if (hits.length) pair(hits.sort((p, q) => Math.abs(dayNum(p.date) - dayNum(e.date)) - Math.abs(dayNum(q.date) - dayNum(e.date)))[0], e, "bill");
  }

  // 4. group rules: all open lines of a rule add up. shortcut: one group per rule and direction over every open line, split by month when real data needs it.
  for (const rule of opts.groupRules ?? []) {
    for (const dir of [1, -1]) {
      const gb = bank.filter((b) => !usedB.has(b.id) && Math.sign(bankSigned(b)) === dir && norm(b.narration).includes(norm(rule.bankContains)));
      const ge = erp.filter((e) => !usedE.has(e.id) && Math.sign(erpSigned(e)) === dir && norm(e.narration).includes(norm(rule.erpContains)));
      if (!gb.length || !ge.length) continue;
      const diff = money(gb.reduce((s, b) => s + bankSigned(b), 0) - ge.reduce((s, e) => s + erpSigned(e), 0));
      if (Math.abs(diff) > tol) continue;
      const groupId = `${rule.key}:${dir > 0 ? "in" : "out"}`;
      // pair every bank line with the first ERP line; the group id ties the rest so none shows as an exception
      const n = Math.max(gb.length, ge.length);
      for (let i = 0; i < n; i++) {
        const b = gb[i] ?? null;
        const e = ge[i] ?? null;
        if (b) usedB.add(b.id);
        if (e) usedE.add(e.id);
        rows.push({ bankId: b?.id ?? null, erpId: e?.id ?? null, status: "Matched", matchKey: "group", difference: i === 0 ? diff : 0, groupId });
      }
    }
  }

  // 5. duplicates: an open ERP line that repeats an already matched one (same UTR, same bill no, or same day + narration + amount)
  const matchedErp = erp.filter((e) => usedE.has(e.id));
  const bankOf = new Map(rows.filter((r) => r.erpId && r.bankId).map((r) => [r.erpId as string, r.bankId as string]));
  for (const e of erp) {
    if (usedE.has(e.id)) continue;
    const twin = matchedErp.find(
      (m) =>
        Math.abs(erpSigned(m) - erpSigned(e)) <= tol &&
        Math.sign(erpSigned(m)) === Math.sign(erpSigned(e)) &&
        ((norm(e.utr) && norm(e.utr) === norm(m.utr)) || (norm(e.partyBillNo) && norm(e.partyBillNo) === norm(m.partyBillNo)) || (m.date === e.date && norm(m.narration) !== "" && norm(m.narration) === norm(e.narration))),
    );
    if (twin) {
      usedE.add(e.id);
      rows.push({ bankId: bankOf.get(twin.id) ?? null, erpId: e.id, status: "DuplicateErp", matchKey: null, difference: erpSigned(e) * -1, groupId: null });
    }
  }

  // 6. leftovers
  for (const b of bank) if (!usedB.has(b.id)) rows.push({ bankId: b.id, erpId: null, status: "InBankNotErp", matchKey: null, difference: bankSigned(b), groupId: null });
  for (const e of erp) if (!usedE.has(e.id)) rows.push({ bankId: null, erpId: e.id, status: "InErpNotBank", matchKey: null, difference: money(-erpSigned(e)), groupId: null });

  // 7. same bill paid twice: payments (credits) on the same party bill no, flagged on the later line; extra row, the line keeps its own status
  const paid = new Map<string, ErpLine[]>();
  for (const e of erp) {
    const bill = norm(e.partyBillNo);
    if (bill.length >= 3 && e.crAmt > 0) paid.set(bill, [...(paid.get(bill) ?? []), e]);
  }
  for (const list of paid.values()) {
    for (const e of list.slice(1)) {
      if (rows.some((r) => r.erpId === e.id && r.status === "DuplicateErp")) continue;
      rows.push({ bankId: null, erpId: e.id, status: "SameBillTwice", matchKey: null, difference: money(-erpSigned(e)), groupId: null });
    }
  }
  return rows;
}

export interface Explanation {
  comment: string | null;
  explained: boolean;
  resolvedById?: string | null;
  resolvedAt?: string | null;
}

/** Re-run support: explanations saved against earlier exception keys carry over to the rows that still exist. */
export function carryExplanations(rows: MatchRow[], saved: Map<string, Explanation>): (MatchRow & { key: string; explanation: Explanation | null })[] {
  return rows.map((r) => {
    const key = rowKey(r);
    return { ...r, key, explanation: saved.get(key) ?? null };
  });
}

/** BRS as on a date: bank balance and ERP balance each adjusted for what only the other side holds. Must be 0. */
export function brsStatement(i: { bankBalance: number; erpBalance: number; inErpNotBank: number[]; inBankNotErp: number[] }) {
  const sum = (a: number[]) => money(a.reduce((s, n) => s + n, 0));
  const adjustedBank = money(i.bankBalance + sum(i.inErpNotBank));
  const adjustedErp = money(i.erpBalance + sum(i.inBankNotErp));
  return { adjustedBank, adjustedErp, difference: money(adjustedBank - adjustedErp) };
}
