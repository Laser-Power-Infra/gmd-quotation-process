import "server-only";
import { Prisma, prisma } from "@gmd/db-quotation";
import { BLANK, type TableSort } from "@gmd/ui/components/data-table/types";
import { COLUMNS, type ReminderColumn, type TabKey } from "../columns";
import type { ReminderPageData, ReminderRow } from "../types";

// Both screens read the append-only DebtorReminder table. Each tab is one CTE `r` (every value computed in SQL)
// that is then filtered, sorted and paged, so the browser never holds more than a page. test/query.test.ts pins the SQL.
// Read only: nothing here writes, and nothing sends.

const sql = Prisma.sql;
const MAX_PAGE_SIZE = 200;
const FACET_LIMIT = 500;

const day = (e: Prisma.Sql) => sql`to_char(${e}, 'YYYY-MM-DD')`;

const cte = (tab: TabKey): Prisma.Sql =>
  tab === "held"
    ? sql`WITH r AS (
    SELECT d.id, ${day(sql`d."createdAt"`)} AS day, coalesce(d."accName", d."accCode") AS "accName", d."invoiceNo", d."contractNo", d.stage,
      d.amount::float8 AS amount, d.status, d."holdReason", d.mode
    FROM "DebtorReminder" d WHERE d.status IN ('Held', 'Planned')
  )`
    : sql`WITH r AS (
    SELECT d.id, ${day(sql`coalesce(d."sentAt", d."createdAt")`)} AS day, coalesce(d."accName", d."accCode") AS "accName", d."invoiceNo", d.stage,
      d.channel, d.status, d.mode, d.mailbox, d."threadId", d."textSent", d."replyNote"
    FROM "DebtorReminder" d WHERE d.status IN ('Sent', 'Failed', 'Stopped')
  )`;

interface Spec {
  search: string[];
  order: Prisma.Sql;
  /** Predicates of `extra.view`; the first key is the default. */
  views: Record<string, Prisma.Sql>;
}

export const SPECS: Record<TabKey, Spec> = {
  held: {
    search: ["accName", "invoiceNo", "contractNo", "holdReason"],
    order: sql`r.day DESC, r."accName" ASC, r."invoiceNo" ASC`,
    views: { held: sql`r.status = 'Held'`, planned: sql`r.status = 'Planned'`, all: sql`true` },
  },
  log: {
    search: ["accName", "invoiceNo", "mailbox", "textSent", "replyNote"],
    order: sql`r.day DESC, r."accName" ASC, r."invoiceNo" ASC`,
    views: { all: sql`true`, sent: sql`r.status = 'Sent'`, failed: sql`r.status = 'Failed'`, stopped: sql`r.status = 'Stopped'` },
  },
};

const col = (key: string) => Prisma.raw(`r."${key}"`);
const text = (key: string) => sql`btrim(coalesce(${col(key)}::text, ''))`;
const escapeLike = (v: string) => v.replace(/([\\%_])/g, "\\$1");
const squish = (v: string) => v.replace(/\s+/g, "").toLowerCase();
const find = (tab: TabKey) => new Map(COLUMNS[tab].map((c) => [c.key, c] as const));

type Q = { filters: Record<string, string[]>; dateRanges?: Record<string, { from: string; to: string }>; columnSearch?: Record<string, string>; search: string; extra?: Record<string, unknown> };

/** WHERE over `r`; `skip` drops one column's own filter so its facet keeps every option. */
export function buildWhere(tab: TabKey, query: Q, skip?: string): Prisma.Sql {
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
    if (range.from) parts.push(sql`${col(key)} >= ${range.from}`);
    if (range.to) parts.push(sql`${col(key)} <= ${range.to}`);
  }
  const search = squish(query.search);
  if (search) parts.push(sql`regexp_replace(lower(${Prisma.join(SPECS[tab].search.map((k) => sql`coalesce(${col(k)}::text, '')`), " || ' ' || ")}), '[[:space:]]', '', 'g') LIKE ${`%${escapeLike(search)}%`}`);
  const views = SPECS[tab].views;
  parts.push(views[String(query.extra?.view ?? "")] ?? views[Object.keys(views)[0]]);
  return Prisma.join(parts, " AND ");
}

export function buildOrderBy(tab: TabKey, sort: TableSort | null): Prisma.Sql {
  const spec = SPECS[tab];
  const column: ReminderColumn | undefined = sort ? find(tab).get(sort.key) : undefined;
  if (!sort || !column?.sortable) return spec.order;
  const dir = Prisma.raw(sort.dir === "asc" ? "ASC" : "DESC");
  if (column.kind === "text") {
    const nulls = Prisma.raw(sort.dir === "asc" ? "NULLS LAST" : "NULLS FIRST");
    return sql`NULLIF(lower(${text(sort.key)}), '') ${dir} ${nulls}, ${spec.order}`;
  }
  return sql`${col(sort.key)} ${dir} NULLS LAST, ${spec.order}`;
}

export function pageSql(tab: TabKey, query: Q & { page: number; pageSize: number; sort: TableSort | null }) {
  const pageSize = Math.min(Math.max(1, query.pageSize), MAX_PAGE_SIZE);
  const offset = Math.max(0, query.page - 1) * pageSize;
  const where = buildWhere(tab, query);
  return {
    rows: sql`${cte(tab)} SELECT r.* FROM r WHERE ${where} ORDER BY ${buildOrderBy(tab, query.sort)} LIMIT ${pageSize} OFFSET ${offset}`,
    count: sql`${cte(tab)} SELECT count(*)::int AS total FROM r WHERE ${where}`,
  };
}

export async function listPage(tab: TabKey, query: Parameters<typeof pageSql>[1]): Promise<ReminderPageData> {
  const q = pageSql(tab, query);
  const [rows, [agg]] = await Promise.all([prisma.$queryRaw<ReminderRow[]>(q.rows), prisma.$queryRaw<{ total: number }[]>(q.count)]);
  return { rows, total: agg.total };
}

/** Distinct values of `key` under every other active filter; empty cells come first as BLANK. */
export async function listFacet(tab: TabKey, key: string, query: Q): Promise<string[]> {
  if (!find(tab).get(key)?.filter) return [];
  const rows = await prisma.$queryRaw<{ v: string }[]>`${cte(tab)} SELECT DISTINCT ${text(key)} AS v FROM r WHERE ${buildWhere(tab, query, key)} ORDER BY 1 LIMIT ${FACET_LIMIT}`;
  const values = rows.map((r) => r.v);
  return values.includes("") ? [BLANK, ...values.filter(Boolean)] : values;
}
