import "server-only";
import { Prisma, prisma } from "@gmd/db-quotation";

// Litigation summary, aggregated in SQL over the live legal cases (same "live" rule as lib/legalStatus.ts
// isUnderLitigation). Principal = sum of the covered invoices, else the case's claim amount.

const sql = Prisma.sql;
const LIST_LIMIT = 200;
const day = (e: Prisma.Sql) => sql`to_char(${e}, 'YYYY-MM-DD')`;

/** CTE `c`: one row per live debtor case with the party name, amounts claimed and the last trail activity. */
export function casesCte(): Prisma.Sql {
  return sql`WITH c AS (
    SELECT lc.id, lc."accCode", coalesce((SELECT max(d."accName") FROM "Debtor" d WHERE d."accCode" = lc."accCode"), lc."accCode") AS "accName",
      lc.status, lc.stage, lc."caseNo", lc.advocate, lc."nextHearingDate"::date AS hearing,
      coalesce((SELECT sum(i."principalClaimed") FROM "PartyLegalCaseInvoice" i WHERE i."caseId" = lc.id), lc."claimAmount", 0)::float8 AS principal,
      coalesce(lc."interestClaimed", 0)::float8 AS interest,
      (SELECT max(coalesce(l."entryDate", l."changedAt"))::date FROM "PartyLegalCaseLog" l WHERE l."caseId" = lc.id) AS "lastActivity"
    FROM "PartyLegalCase" lc
    WHERE lc.ledger = 'debtor' AND lc.status IS NOT NULL AND lc.status NOT IN ('', 'None', 'Closed')
  )`;
}

export interface LitigationCaseRow {
  accCode: string;
  accName: string;
  stage: string | null;
  caseNo: string | null;
  advocate: string | null;
  nextHearingDate: string | null;
  lastActivity: string | null;
  principal: number;
  interest: number;
}
export interface LitigationReport {
  clients: number;
  principal: number;
  interest: number;
  /** Hearings from today to 30 days ahead, soonest first. */
  hearings: LitigationCaseRow[];
  /** Open cases (stage not Settled) with no trail entry or update in the last 30 days, never-touched first. */
  stale: LitigationCaseRow[];
}

const pick = sql`SELECT "accCode", "accName", stage, "caseNo", advocate, ${day(sql`hearing`)} AS "nextHearingDate", ${day(sql`"lastActivity"`)} AS "lastActivity", principal, interest FROM c`;

export function hearingsSql(today: string) {
  return sql`${casesCte()} ${pick} WHERE hearing BETWEEN ${today}::date AND ${today}::date + 30 ORDER BY hearing, "accName" LIMIT ${LIST_LIMIT}`;
}
export function staleSql(today: string) {
  return sql`${casesCte()} ${pick} WHERE coalesce(stage, '') <> 'Settled' AND ("lastActivity" IS NULL OR "lastActivity" < ${today}::date - 30)
    ORDER BY "lastActivity" NULLS FIRST, "accName" LIMIT ${LIST_LIMIT}`;
}

/** `today` is the local yyyy-mm-dd, as in DebtorContext. */
export async function getLitigationReport(today: string): Promise<LitigationReport> {
  const [[t], hearings, stale] = await Promise.all([
    prisma.$queryRaw<{ clients: number; principal: number; interest: number }[]>`${casesCte()}
      SELECT count(DISTINCT "accCode")::int AS clients, coalesce(sum(principal), 0) AS principal, coalesce(sum(interest), 0) AS interest FROM c`,
    prisma.$queryRaw<LitigationCaseRow[]>(hearingsSql(today)),
    prisma.$queryRaw<LitigationCaseRow[]>(staleSql(today)),
  ]);
  return { clients: Number(t.clients), principal: Number(t.principal), interest: Number(t.interest), hearings, stale };
}
