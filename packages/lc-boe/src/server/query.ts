import "server-only";
import { Prisma, prisma } from "@gmd/db-quotation";
import { BLANK, type TableSort } from "@gmd/ui/components/data-table/types";
import { COLUMNS, type LcColumn, type TabKey } from "../columns";
import type { LcBoePageData, LcBoeRow } from "../types";

// Each tab is one CTE `r` (one row per LC / BOE / client / client-month, every value computed in SQL)
// that is then filtered, sorted and paged, so the browser never holds more than a page.
// test/query.test.ts pins the SQL.

const sql = Prisma.sql;
const MAX_PAGE_SIZE = 200;
const FACET_LIMIT = 500;

export interface LcBoeContext {
  today: string; // yyyy-mm-dd, local
  /** Normalised client names whose Contracts text suggests an LC (read from the tender DB). */
  lcNames: string[];
}

export const todayOf = (now: Date) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
/** Same as the debtors join key: collapse whitespace, trim, upper-case. */
export const normName = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toUpperCase();
const normSql = (e: Prisma.Sql) => sql`upper(btrim(regexp_replace(coalesce(${e}, ''), '[[:space:]]+', ' ', 'g')))`;
const day = (e: Prisma.Sql) => sql`to_char(${e}, 'YYYY-MM-DD')`;
const money = (e: Prisma.Sql) => sql`round((${e})::numeric, 2)::float8`;

/** Status rule, mirrors logic.boeStatus. */
export const STATUS_SQL = sql`CASE WHEN b."realisationDate" IS NOT NULL THEN 'Realised' WHEN b."acceptanceDate" IS NOT NULL THEN 'Accepted' ELSE 'Lodged' END`;
/** BOE amounts of one LC; present value = latest LC amount less these, mirrors logic.presentLcValue. */
const lcCte = () => sql`WITH u AS (SELECT "lcId", sum("boeAmount") AS used, count(*)::int AS n FROM "Boe" GROUP BY 1),
  r AS (
    SELECT l.id, l."accCode", coalesce(l."accName", l."accCode") AS "accName", l."lcNo", l."issuingBank", ${day(sql`l."lcDate"`)} AS "lcDate",
      l."lcAmount"::float8 AS "lcAmount", l."amendmentNo", ${day(sql`l."amendmentDate"`)} AS "amendmentDate", l."amendedAmount"::float8 AS "amendedAmount",
      coalesce(l."amendedAmount", l."lcAmount")::float8 AS "lcValue", coalesce(u.n, 0) AS "boeCount", coalesce(u.used, 0)::float8 AS "boesLodged",
      ${money(sql`coalesce(l."amendedAmount", l."lcAmount") - coalesce(u.used, 0)`)} AS "presentValue",
      ${day(sql`l."expiryDate"`)} AS "expiryDate", l."contractNos"
    FROM "LcRegister" l LEFT JOIN u ON u."lcId" = l.id
  )`;

const boeCte = (c: LcBoeContext) => {
  const T = sql`${c.today}::date`;
  return sql`WITH bi AS (
    SELECT "boeId", sum(amount)::float8 AS total, string_agg("invoiceNo", ', ' ORDER BY "invoiceNo") AS nos FROM "BoeInvoice" GROUP BY 1),
  bb AS (
    SELECT bi."boeId", sum(coalesce(d."unAllocDr", 0) - coalesce(d."unAllocCr", 0))::float8 AS bal
    FROM "BoeInvoice" bi JOIN "Boe" b ON b.id = bi."boeId" JOIN "LcRegister" l ON l.id = b."lcId"
    JOIN "Debtor" d ON d."accCode" = l."accCode" AND ${normSql(sql`d."vrNo"`)} = ${normSql(sql`bi."invoiceNo"`)}
    GROUP BY 1),
  r AS (
    SELECT b.id, b."lcId", b."boeNo", ${day(sql`b."boeDate"`)} AS "boeDate", l."accCode", coalesce(l."accName", l."accCode") AS "accName", l."lcNo",
      b."boeAmount"::float8 AS "boeAmount", coalesce(bi.nos, '') AS "invoiceNos", coalesce(bi.total, 0) AS "invoiceTotal",
      ${money(sql`b."boeAmount" - coalesce(bi.total, 0)`)} AS variance,
      bb.bal AS "invoiceBalance", ${money(sql`b."boeAmount" - bb.bal`)} AS "balanceVariance",
      b."courierDocketNo", ${day(sql`b."acceptanceDate"`)} AS "acceptanceDate", ${day(sql`b."dueDate"`)} AS "dueDate", x.status,
      CASE x.status WHEN 'Realised' THEN NULL WHEN 'Accepted' THEN ${T} - b."acceptanceDate"::date ELSE ${T} - b."boeDate"::date END AS "pendingDays",
      ${day(sql`b."realisationDate"`)} AS "realisationDate", b."amountRealised"::float8 AS "amountRealised", b."interestDeducted"::float8 AS "interestDeducted",
      b."netCredited"::float8 AS "netCredited", b.remarks
    FROM "Boe" b JOIN "LcRegister" l ON l.id = b."lcId" LEFT JOIN bi ON bi."boeId" = b.id LEFT JOIN bb ON bb."boeId" = b.id
    CROSS JOIN LATERAL (SELECT ${STATUS_SQL} AS status) x
  )`;
};

const interestCte = () => sql`WITH r AS (
    SELECT l."accCode" || '|' || to_char(b."realisationDate", 'YYYY-MM') AS id, coalesce(l."accName", l."accCode") AS "accName",
      to_char(b."realisationDate", 'YYYY-MM') AS month, count(*)::int AS boes, sum(b."amountRealised")::float8 AS "amountRealised",
      sum(coalesce(b."interestDeducted", 0))::float8 AS "interestDeducted", sum(b."netCredited")::float8 AS "netCredited"
    FROM "Boe" b JOIN "LcRegister" l ON l.id = b."lcId"
    WHERE b."realisationDate" IS NOT NULL GROUP BY l."accCode", coalesce(l."accName", l."accCode"), to_char(b."realisationDate", 'YYYY-MM')
  )`;

const clientsCte = (c: LcBoeContext) => sql`WITH k AS (
    SELECT "accCode", max("accName") AS "accName" FROM (
      SELECT "accCode", "accName" FROM "Debtor" UNION ALL SELECT "accCode", "accName" FROM "ClientLcFlag" UNION ALL SELECT "accCode", "accName" FROM "LcRegister"
    ) z GROUP BY 1),
  n AS (SELECT "accCode", count(*)::int AS n FROM "LcRegister" GROUP BY 1),
  r AS (
    SELECT k."accCode" AS id, k."accCode", coalesce(k."accName", k."accCode") AS "accName",
      CASE WHEN n.n IS NOT NULL ${c.lcNames.length ? sql`OR ${normSql(sql`k."accName"`)} IN (${Prisma.join(c.lcNames)})` : Prisma.empty} THEN 'Yes' ELSE 'No' END AS suggested,
      CASE WHEN f.id IS NULL THEN 'Unconfirmed' WHEN f."lcApplicable" THEN 'Yes' ELSE 'No' END AS "lcApplicable",
      coalesce(n.n, 0) AS "lcCount", ${day(sql`f."confirmedAt"`)} AS "confirmedAt"
    FROM k LEFT JOIN n ON n."accCode" = k."accCode" LEFT JOIN "ClientLcFlag" f ON f."accCode" = k."accCode"
  )`;

interface Spec {
  cte: (c: LcBoeContext) => Prisma.Sql;
  /** Columns the free-text search looks in. */
  search: string[];
  order: Prisma.Sql;
  /** Predicates of `extra.view`. */
  views?: Record<string, Prisma.Sql>;
}

export const SPECS: Record<TabKey, Spec> = {
  clients: {
    cte: clientsCte,
    search: ["accName", "accCode"],
    order: sql`r."accName" ASC`,
    // Default view: clients Contracts point at (or that already have an LC / a decision); "all" is every ledger account.
    views: { lc: sql`(r.suggested = 'Yes' OR r."lcApplicable" <> 'Unconfirmed')` },
  },
  lc: { cte: lcCte, search: ["accName", "lcNo", "issuingBank", "contractNos"], order: sql`r."accName" ASC, r."lcDate" DESC NULLS LAST, r."lcNo" ASC` },
  boe: {
    cte: boeCte,
    search: ["boeNo", "accName", "lcNo", "invoiceNos", "courierDocketNo"],
    order: sql`r."boeDate" DESC, r."boeNo" DESC`,
    // Pending reports: lodged but not accepted, accepted but not realised (days pending column), longest wait first via the sort.
    views: { notAccepted: sql`r.status = 'Lodged'`, notRealised: sql`r.status = 'Accepted'` },
  },
  interest: { cte: interestCte, search: ["accName", "month"], order: sql`r.month DESC, r."accName" ASC` },
};

const col = (key: string) => Prisma.raw(`r."${key}"`);
const text = (key: string) => sql`btrim(coalesce(${col(key)}::text, ''))`;
const escapeLike = (v: string) => v.replace(/([\\%_])/g, "\\$1");
const squish = (v: string) => v.replace(/\s+/g, "").toLowerCase();
const find = (tab: TabKey) => new Map(COLUMNS[tab].map((c) => [c.key, c] as const));

/** WHERE over `r`; `skip` drops one column's own filter so its facet keeps every option. */
export function buildWhere(tab: TabKey, query: { filters: Record<string, string[]>; dateRanges?: Record<string, { from: string; to: string }>; columnSearch?: Record<string, string>; search: string; extra?: Record<string, unknown> }, skip?: string): Prisma.Sql {
  const columns = find(tab);
  const parts: Prisma.Sql[] = [sql`true`];
  for (const [key, values] of Object.entries(query.filters)) {
    if (key === skip || !values?.length || !columns.get(key)?.filter) continue;
    parts.push(sql`(${Prisma.join(values.map((v) => (v === BLANK ? sql`${text(key)} = ''` : sql`${text(key)} = ${v}`)), " OR ")})`);
  }
  for (const [key, value] of Object.entries(query.columnSearch ?? {})) {
    if (key === skip || !value.trim() || !columns.has(key)) continue;
    parts.push(sql`regexp_replace(lower(${text(key)}), '[[:space:]]', '', 'g') LIKE ${`%${escapeLike(squish(value))}%`}`);
  }
  for (const [key, range] of Object.entries(query.dateRanges ?? {})) {
    if (key === skip || columns.get(key)?.kind !== "date") continue;
    // yyyy-mm-dd text compares in date order
    if (range.from) parts.push(sql`${col(key)} >= ${range.from}`);
    if (range.to) parts.push(sql`${col(key)} <= ${range.to}`);
  }
  const search = squish(query.search);
  if (search) parts.push(sql`regexp_replace(lower(${Prisma.join(SPECS[tab].search.map((k) => sql`coalesce(${col(k)}::text, '')`), " || ' ' || ")}), '[[:space:]]', '', 'g') LIKE ${`%${escapeLike(search)}%`}`);
  const view = SPECS[tab].views?.[String(query.extra?.view ?? "")];
  if (view) parts.push(view);
  return Prisma.join(parts, " AND ");
}

export function buildOrderBy(tab: TabKey, sort: TableSort | null): Prisma.Sql {
  const spec = SPECS[tab];
  const column: LcColumn | undefined = sort ? find(tab).get(sort.key) : undefined;
  if (!sort || !column?.sortable) return spec.order;
  const dir = Prisma.raw(sort.dir === "asc" ? "ASC" : "DESC");
  if (column.kind === "text") {
    const nulls = Prisma.raw(sort.dir === "asc" ? "NULLS LAST" : "NULLS FIRST");
    return sql`NULLIF(lower(${text(sort.key)}), '') ${dir} ${nulls}, ${spec.order}`;
  }
  return sql`${col(sort.key)} ${dir} NULLS LAST, ${spec.order}`; // numbers and yyyy-mm-dd dates
}

export function pageSql(tab: TabKey, query: Parameters<typeof buildWhere>[1] & { page: number; pageSize: number; sort: TableSort | null }, c: LcBoeContext) {
  const pageSize = Math.min(Math.max(1, query.pageSize), MAX_PAGE_SIZE);
  const offset = Math.max(0, query.page - 1) * pageSize;
  const cte = SPECS[tab].cte(c);
  const where = buildWhere(tab, query);
  return {
    rows: sql`${cte} SELECT r.* FROM r WHERE ${where} ORDER BY ${buildOrderBy(tab, query.sort)} LIMIT ${pageSize} OFFSET ${offset}`,
    count: sql`${cte} SELECT count(*)::int AS total FROM r WHERE ${where}`,
  };
}

export async function listPage(tab: TabKey, query: Parameters<typeof pageSql>[1], c: LcBoeContext): Promise<LcBoePageData> {
  const q = pageSql(tab, query, c);
  const [rows, [agg]] = await Promise.all([prisma.$queryRaw<LcBoeRow[]>(q.rows), prisma.$queryRaw<{ total: number }[]>(q.count)]);
  return { rows, total: agg.total };
}

/** Distinct values of `key` under every other active filter; empty cells come first as BLANK. */
export async function listFacet(tab: TabKey, key: string, query: Parameters<typeof buildWhere>[1], c: LcBoeContext): Promise<string[]> {
  if (!find(tab).get(key)?.filter) return [];
  const rows = await prisma.$queryRaw<{ v: string }[]>`${SPECS[tab].cte(c)} SELECT DISTINCT ${text(key)} AS v FROM r WHERE ${buildWhere(tab, query, key)} ORDER BY 1 LIMIT ${FACET_LIMIT}`;
  const values = rows.map((r) => r.v);
  return values.includes("") ? [BLANK, ...values.filter(Boolean)] : values;
}
