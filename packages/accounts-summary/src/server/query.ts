import "server-only";
import { Prisma, prisma } from "@gmd/db-quotation";
import type { TableSort } from "@gmd/ui/components/data-table/types";
import { PARTY_COLUMNS } from "../columns";
import type { PartyPageData, PartyRow, SummaryTiles } from "../types";

// Debtor and creditor O/S rolled up in SQL, then filtered, sorted and paged. Same ledger rules as the Debtors and
// Creditors pages (days = today - due date, falling back to the voucher date; no date counts as not due).
// Read only. test/query.test.ts pins the SQL.

const sql = Prisma.sql;
const MAX_PAGE_SIZE = 200;

export const todayOf = (now: Date) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

export type Side = "debtor" | "creditor";
export const sideOf = (v: unknown): Side => (v === "debtor" ? "debtor" : "creditor");

/** CTE `b`: one row per open bill with its signed balance and days past due. */
export function billsCte(side: Side, today: string): Prisma.Sql {
  const T = sql`${today}::date`;
  return side === "debtor"
    ? sql`b AS (SELECT d."accCode", d."accName", (coalesce(d."unAllocDr", 0) - coalesce(d."unAllocCr", 0))::float8 AS bal, (${T} - coalesce(d."dueDate", d."vrDate")::date) AS days
      FROM "Debtor" d WHERE coalesce(d."unAllocDr", 0) <> coalesce(d."unAllocCr", 0))`
    : sql`b AS (SELECT c."accCode", c."accName", coalesce(c."unAllocCr", 0)::float8 AS bal, (${T} - coalesce(c."dueDate", c."vrDate")::date) AS days
      FROM "Creditor" c WHERE coalesce(c."unAllocCr", 0) <> 0)`;
}

/** CTE `r`: one row per party; for creditors `credits` are the advances paid. */
export function partiesCte(side: Side, today: string): Prisma.Sql {
  const between = (lo: number, hi: number) => sql`coalesce(sum(bal) FILTER (WHERE bal > 0 AND days > ${lo} AND days <= ${hi}), 0)`;
  const credits = side === "debtor" ? sql`coalesce(-sum(b.bal) FILTER (WHERE b.bal < 0), 0)` : sql`coalesce(max(a.adv), 0)`;
  const join = side === "debtor" ? Prisma.empty : sql`LEFT JOIN (SELECT "accCode", sum(coalesce("unAllocDr", 0))::float8 AS adv FROM "CreditorAdvance" GROUP BY 1) a ON a."accCode" = b."accCode"`;
  return sql`WITH ${billsCte(side, today)},
  r AS (
    SELECT b."accCode" AS id, coalesce(max(b."accName"), b."accCode") AS "accName",
      coalesce(sum(bal) FILTER (WHERE bal > 0), 0) AS "totalDues",
      coalesce(sum(bal) FILTER (WHERE bal > 0 AND days > 0), 0) AS overdue,
      ${between(0, 30)} AS "b0_30", ${between(30, 60)} AS "b31_60", ${between(60, 90)} AS "b61_90",
      coalesce(sum(bal) FILTER (WHERE bal > 0 AND days > 90), 0) AS over90,
      ${credits} AS credits,
      coalesce(sum(bal) FILTER (WHERE bal > 0), 0) - ${credits} AS net
    FROM b ${join} GROUP BY b."accCode"
  )`;
}

const find = new Map(PARTY_COLUMNS.map((c) => [c.key, c] as const));
const col = (key: string) => Prisma.raw(`r."${key}"`);
const squish = (v: string) => v.replace(/\s+/g, "").toLowerCase();
const escapeLike = (v: string) => v.replace(/([\\%_])/g, "\\$1");
const ORDER = sql`r.overdue DESC, r."totalDues" DESC, r."accName" ASC`;

export function buildWhere(search: string): Prisma.Sql {
  const s = squish(search);
  return s ? sql`regexp_replace(lower(r."accName"), '[[:space:]]', '', 'g') LIKE ${`%${escapeLike(s)}%`}` : sql`true`;
}

export function buildOrderBy(sort: TableSort | null): Prisma.Sql {
  const c = sort ? find.get(sort.key) : undefined;
  if (!sort || !c?.sortable) return ORDER;
  const dir = Prisma.raw(sort.dir === "asc" ? "ASC" : "DESC");
  return c.kind === "text" ? sql`lower(r."accName") ${dir}, ${ORDER}` : sql`${col(sort.key)} ${dir} NULLS LAST, ${ORDER}`;
}

export function pageSql(q: { page: number; pageSize: number; sort: TableSort | null; search: string; extra?: Record<string, unknown> }, today: string) {
  const pageSize = Math.min(Math.max(1, q.pageSize), MAX_PAGE_SIZE);
  const offset = Math.max(0, q.page - 1) * pageSize;
  const cte = partiesCte(sideOf(q.extra?.view), today);
  const where = buildWhere(q.search);
  return {
    rows: sql`${cte} SELECT r.* FROM r WHERE ${where} ORDER BY ${buildOrderBy(q.sort)} LIMIT ${pageSize} OFFSET ${offset}`,
    count: sql`${cte} SELECT count(*)::int AS total FROM r WHERE ${where}`,
  };
}

export async function listPage(q: Parameters<typeof pageSql>[0], today: string): Promise<PartyPageData> {
  const p = pageSql(q, today);
  const [rows, [agg]] = await Promise.all([prisma.$queryRaw<PartyRow[]>(p.rows), prisma.$queryRaw<{ total: number }[]>(p.count)]);
  return { rows, total: agg.total };
}

/** Tiles: one aggregate query per side over the whole filtered set (no paging involved). */
export function tilesSql(side: Side, today: string) {
  return sql`WITH ${billsCte(side, today)}
    SELECT coalesce(sum(bal) FILTER (WHERE bal > 0), 0)::float8 AS "totalDues",
      coalesce(sum(bal) FILTER (WHERE bal > 0 AND days > 0), 0)::float8 AS overdue,
      coalesce(sum(bal) FILTER (WHERE bal > 0 AND days > 90), 0)::float8 AS over90,
      coalesce(-sum(bal) FILTER (WHERE bal < 0), 0)::float8 AS credits,
      coalesce(sum(bal) FILTER (WHERE bal > 0 AND days = 0), 0)::float8 AS "dueToday",
      coalesce(sum(bal) FILTER (WHERE bal > 0 AND days < 0 AND days >= -7), 0)::float8 AS "dueNext7"
    FROM b`;
}
export const advancesSql = sql`SELECT coalesce(sum(coalesce("unAllocDr", 0)), 0)::float8 AS adv FROM "CreditorAdvance"`;

export async function loadTiles(now: Date): Promise<SummaryTiles> {
  const today = todayOf(now);
  type T = { totalDues: number; overdue: number; over90: number; credits: number; dueToday: number; dueNext7: number };
  const [[d], [c], [a]] = await Promise.all([prisma.$queryRaw<T[]>(tilesSql("debtor", today)), prisma.$queryRaw<T[]>(tilesSql("creditor", today)), prisma.$queryRaw<{ adv: number }[]>(advancesSql)]);
  return {
    date: today,
    debtors: { totalDues: d.totalDues, overdue: d.overdue, over90: d.over90, credits: d.credits, net: d.totalDues - d.credits },
    creditors: { totalDues: c.totalDues, advances: a.adv, net: c.totalDues - a.adv, overdue: c.overdue, dueToday: c.dueToday, dueNext7: c.dueNext7 },
  };
}
