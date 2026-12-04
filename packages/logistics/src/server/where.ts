import { Prisma } from "@gmd/db-tender";
import { BLANK, type TableQuery, type TableSort } from "@gmd/ui/components/data-table/types";
import { contains } from "@gmd/order-status/server";
import type { Column } from "../columns";

// Shared SQL parts. Each tab's rows are a CTE aliased `x` whose columns are named by the column keys,
// so only keys listed in ../columns reach the SQL; every value is a bound parameter.

const sql = Prisma.sql;
export const MAX_PAGE_SIZE = 200;
export const FACET_LIMIT = 500;

const ref = (key: string) => Prisma.raw(`x."${key}"`);
const alias = (key: string) => Prisma.raw(`"${key}"`);

/** WHERE over `x`; `skip` drops one key's own filter so its facet (or a tile) keeps every option. */
export function buildWhere(columns: Column[], query: TableQuery, searchKeys: string[], skip?: string, extra: Prisma.Sql[] = []): Prisma.Sql {
  const filterable = (key: string, date: boolean) => key !== skip && columns.some((c) => c.key === key && c.filter && (c.kind === "date") === date);
  const parts = [...extra];
  for (const [key, values] of Object.entries(query.filters ?? {})) {
    if (!values?.length || !filterable(key, false)) continue;
    parts.push(sql`(${Prisma.join(values.map((v) => (v === BLANK ? sql`${ref(key)} = ''` : sql`${ref(key)} = ${v}`)), " OR ")})`);
  }
  for (const [key, value] of Object.entries(query.columnSearch ?? {})) {
    if (value.trim() && filterable(key, false)) parts.push(contains(ref(key), value));
  }
  for (const [key, range] of Object.entries(query.dateRanges ?? {})) {
    if (!filterable(key, true)) continue;
    if (range.from) parts.push(sql`${ref(key)} >= ${range.from}::date`);
    if (range.to) parts.push(sql`${ref(key)} <= ${range.to}::date`);
  }
  const search = (query.search ?? "").trim();
  if (search) parts.push(contains(Prisma.raw(searchKeys.map((k) => `coalesce(x."${k}", '')`).join(" || ' ' || ")), search));
  return parts.length ? Prisma.join(parts, " AND ") : sql`TRUE`;
}

export function buildOrderBy(columns: Column[], sort: TableSort | null, fallback: Prisma.Sql): Prisma.Sql {
  const column = sort && columns.find((c) => c.key === sort.key && c.sortable);
  if (!sort || !column) return fallback;
  const asc = sort.dir === "asc";
  const c = ref(column.key);
  if (column.kind === "text") return sql`NULLIF(lower(${c}), '') ${Prisma.raw(asc ? "ASC NULLS LAST" : "DESC NULLS FIRST")}, ${fallback}`;
  return sql`${c} ${Prisma.raw(asc ? "ASC" : "DESC")} NULLS LAST, ${fallback}`;
}

/** The select list of a page: dates as yyyy-mm-dd text. */
export const selectList = (columns: Column[], id: string) =>
  Prisma.join(
    [sql`${Prisma.raw(id)} AS id`, ...columns.map((c) => (c.kind === "date" ? sql`to_char(${ref(c.key)}, 'YYYY-MM-DD') AS ${alias(c.key)}` : sql`${ref(c.key)} AS ${alias(c.key)}`))],
    ", ",
  );

export function pageBounds(query: TableQuery) {
  const pageSize = Math.min(Math.max(1, Math.floor(query.pageSize) || 1), MAX_PAGE_SIZE);
  return sql`LIMIT ${pageSize} OFFSET ${Math.max(0, (Math.floor(query.page) || 1) - 1) * pageSize}`;
}

/** Distinct values of a filter column under the other filters. */
export const facetSql = (key: string, base: Prisma.Sql, where: Prisma.Sql, order: Prisma.Sql) =>
  sql`${base} SELECT ${ref(key)} AS v FROM x WHERE ${where} GROUP BY 1 ORDER BY ${order} LIMIT ${FACET_LIMIT}`;

/** Empty cells first, as BLANK. */
export const withBlank = (rows: { v: string }[]) => {
  const values = rows.map((r) => r.v);
  return values.includes("") ? [BLANK, ...values.filter(Boolean)] : values;
};

export const isFacet = (columns: Column[], key: string) => columns.some((c) => c.key === key && c.filter && c.kind === "text");
