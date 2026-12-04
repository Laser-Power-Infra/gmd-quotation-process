import { Prisma, prisma } from "@gmd/db-tender";
import { LINES } from "@gmd/order-status/server";
import { STAGES } from "@gmd/order-status/columns";
import type { TableQuery } from "@gmd/ui/components/data-table/types";
import { COLUMNS, type Row } from "../columns";
import type { LogisticsPageData } from "../types";
import { buildOrderBy, buildWhere, facetSql, isFacet, pageBounds, selectList, withBlank } from "./where";

// "To dispatch": ContractReview lines that are not fully billed, from order-status' per-line SQL.
// No auth here: the host's actions own it.

const sql = Prisma.sql;
const columns = COLUMNS.toDispatch;
const SEARCH = ["contractNo", "mcNo", "party", "itemCode", "itemName"];
const DONE = STAGES.length - 1;

// stageNo is not a column key, so no filter or sort can reach it.
const BASE = sql`WITH lines AS (${LINES}), x AS (
  SELECT l.id, l."contractNo", btrim(coalesce(c."mcNo", '')) AS "mcNo", l."party", l."itemCode", l."itemName", btrim(coalesce(c."state", '')) AS "state", l."contractDate",
    l."orderQty", l."mcQty", l."prodEntryQty",
    array_to_string(l."offerNumber", ', ') AS "offers", array_to_string(l."inspectionNumber", ', ') AS "inspections",
    l."diQty", array_to_string(l."diDate", ', ') AS "diDates", l."billedQty", greatest(l."diQty" - l."billedQty", 0) AS "toDispatchQty",
    (${[...STAGES]}::text[])[l."stageNo" + 1] AS "stage", l."stageNo"
  FROM lines l JOIN "ContractReview" c ON c.id = l.id)`;

const FALLBACK = sql`x."contractNo", x.id`;

/** Fully billed lines stay out until the Stage filter is used; `skip: "stage"` (tiles, stage facet) counts every stage. */
export function toDispatchWhere(query: TableQuery, skip?: string): Prisma.Sql {
  const stagePicked = Boolean(query.filters?.stage?.length || query.columnSearch?.stage?.trim());
  const hideDone = skip === "stage" || stagePicked ? [] : [sql`x."stageNo" < ${DONE}`];
  return buildWhere(columns, query, SEARCH, skip, hideDone);
}

export const toDispatchOrderBy = (query: TableQuery) => buildOrderBy(columns, query.sort, FALLBACK);

/** The statements behind one page: its rows, and the total + tiles over the filtered set (stage filter ignored by the tiles). */
export function toDispatchSql(query: TableQuery) {
  return {
    rows: sql`${BASE} SELECT ${selectList(columns, "x.id")} FROM x WHERE ${toDispatchWhere(query)} ORDER BY ${toDispatchOrderBy(query)} ${pageBounds(query)}`,
    head: sql`${BASE} SELECT (count(*) FILTER (WHERE ${toDispatchWhere(query)}))::int AS total,
      (count(*) FILTER (WHERE x."stageNo" = 4))::int AS "atDispatch",
      coalesce(sum(x."toDispatchQty") FILTER (WHERE x."stageNo" < ${DONE}), 0)::float8 AS "toDispatchQty"
      FROM x WHERE ${toDispatchWhere(query, "stage")}`,
  };
}

export async function listToDispatch(query: TableQuery): Promise<LogisticsPageData> {
  const q = toDispatchSql(query);
  const [rows, [head]] = await Promise.all([prisma.$queryRaw<Row[]>(q.rows), prisma.$queryRaw<Record<string, number>[]>(q.head)]);
  const { total, ...meta } = head;
  return { rows, total: Number(total), meta };
}

export async function listToDispatchFacet(key: string, query: TableQuery): Promise<string[]> {
  if (!isFacet(columns, key)) return [];
  const order = key === "stage" ? sql`min(x."stageNo")` : sql`1`;
  return withBlank(await prisma.$queryRaw<{ v: string }[]>(facetSql(key, BASE, toDispatchWhere(query, key), order)));
}
