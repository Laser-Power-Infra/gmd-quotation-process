import { Prisma } from "@gmd/db-tender";
import { prisma } from "@gmd/db-quotation";
import { day, num, qty } from "@gmd/order-status/server";
import type { TableQuery } from "@gmd/ui/components/data-table/types";
import { COLUMNS, type Row } from "../columns";
import type { LogisticsPageData } from "../types";
import { buildOrderBy, buildWhere, facetSql, isFacet, pageBounds, selectList, withBlank } from "./where";

// "Dispatched vehicles": one row per sale invoice, rolled up from SupplyHistoryItem lines. The fragments are
// built with the tender client's Prisma.sql (same runtime class as the quotation client's) and run on the quotation DB.
// truckNo and transporterCode are read in raw SQL only; acc_master is in the same database, so the code resolves to a name.

const sql = Prisma.sql;
const columns = COLUMNS.dispatched;
const SEARCH = ["invoiceNo", "party", "truckNo", "lrNoDt", "contractNo"];
const text = (c: string) => Prisma.raw(`coalesce(max(s."${c}"), '')`);

const BASE = sql`WITH x AS (
  SELECT s."invoiceNo", max(${day('s."date"')}) AS "invoiceDate", ${text("partyName")} AS "party", ${text("consigneeAddress")} AS "consignee",
    ${text("deliveryDestination")} AS "destination", ${text("state")} AS "state", ${text("truckNo")} AS "truckNo",
    coalesce(nullif(max(a."acc_name"), ''), max(s."transporterCode"), '') AS "transporter", ${text("lrNoDt")} AS "lrNoDt",
    ${text("erpContractNo")} AS "contractNo", count(*)::int AS "lines", sum(${qty('s."quantity"')}) AS "quantity",
    max(${num('s."grossTotalInvoiceValue"')}) AS "invoiceValue"
  FROM "SupplyHistoryItem" s LEFT JOIN "acc_master" a ON a."acc_code" = s."transporterCode"
  GROUP BY s."invoiceNo")`;

const FALLBACK = sql`x."invoiceDate" DESC NULLS LAST, x."invoiceNo"`;

export const dispatchedWhere = (query: TableQuery, skip?: string) => buildWhere(columns, query, SEARCH, skip);
export const dispatchedOrderBy = (query: TableQuery) => buildOrderBy(columns, query.sort, FALLBACK);

export function dispatchedSql(query: TableQuery) {
  return {
    rows: sql`${BASE} SELECT ${selectList(columns, 'x."invoiceNo"')} FROM x WHERE ${dispatchedWhere(query)} ORDER BY ${dispatchedOrderBy(query)} ${pageBounds(query)}`,
    head: sql`${BASE} SELECT count(*)::int AS total, (count(*) FILTER (WHERE x."truckNo" <> ''))::int AS "withTruck" FROM x WHERE ${dispatchedWhere(query)}`,
  };
}

export async function listDispatched(query: TableQuery): Promise<LogisticsPageData> {
  const q = dispatchedSql(query);
  const [rows, [head]] = await Promise.all([prisma.$queryRaw<Row[]>(q.rows), prisma.$queryRaw<Record<string, number>[]>(q.head)]);
  return { rows, total: Number(head.total), meta: { invoices: Number(head.total), withTruck: Number(head.withTruck) } };
}

export async function listDispatchedFacet(key: string, query: TableQuery): Promise<string[]> {
  if (!isFacet(columns, key)) return [];
  return withBlank(await prisma.$queryRaw<{ v: string }[]>(facetSql(key, BASE, dispatchedWhere(query, key), sql`1`)));
}
