import "server-only";
import { Prisma, prisma } from "@gmd/db-tender";
import { BLANK, type TableQuery } from "@gmd/ui/components/data-table/types";
import { COLUMNS, CONTRACT_COLUMNS, type TabKey } from "../columns";
import { addDays, isDay, istDay, MAX_REMINDERS, parseEmails, REMINDER_GAP_DAYS, STATES, type DueContract, type State } from "../rules";
import type { DfPageData, DfRow, RowInput } from "../types";

// Both tables in SQL: one row per live contract that still has an undrawn line with balance, and the mail log.
// CTE `l` names its columns by the column keys, so only keys listed in ../columns reach the SQL.

const sql = Prisma.sql;
const MAX_PAGE_SIZE = 200;
const FACET_LIMIT = 500;
const MAX_TEXT = 2000;
const NOT_READY = "The database update for Drawing Follow-ups is not applied on the server yet.";

/** The module's tables are added by a migration run by hand after the deploy. */
export async function tablesReady(): Promise<boolean> {
  const [row] = await prisma.$queryRaw<{ ok: boolean }[]>(sql`SELECT to_regclass('"DrawingFollowUpSetting"') IS NOT NULL AS ok`);
  return row?.ok === true;
}
export async function assertReady(): Promise<void> {
  if (!(await tablesReady())) throw new Error(NOT_READY);
}

/** Contract / item code key: the same normalising as the Drawings module. */
const key = (column: string) => sql`upper(btrim(regexp_replace(coalesce(${Prisma.raw(column)}, ''), '[[:space:]]+', ' ', 'g')))`;
const filled = (column: string) => {
  const v = sql`nullif(btrim(r.${Prisma.raw(`"${column}"`)}), '')`;
  return sql`coalesce((array_agg(${v} ORDER BY r."itemCode", r.id) FILTER (WHERE ${v} IS NOT NULL))[1], '')`;
};
const BALANCE = sql`(CASE WHEN replace(btrim(coalesce(r."balBillAgCont", '')), ',', '') ~ '^-?[0-9]+([.][0-9]+)?$' THEN replace(btrim(r."balBillAgCont"), ',', '')::numeric END)`;
const NO_FOLLOW_UPS = sql`(SELECT NULL::text AS "contractNo", NULL::text AS "approvalNeeded", NULL::text AS "hold", NULL::text AS "drawingNo",
  NULL::text AS "submittedOn", NULL::text AS "contactName", NULL::text AS "toEmail", NULL::text AS "ccEmail", NULL::int AS "remindersSent",
  NULL::text AS "lastReminderOn", NULL::text AS "remarks" WHERE false)`;
const is = (s: State) => sql`${s}::text`;

function contractsCte(ready: boolean, today: string): Prisma.Sql {
  const before = addDays(today, -REMINDER_GAP_DAYS);
  return sql`WITH c AS (
    SELECT ${key('r."contractNo"')} AS "contractNo", ${filled("partyNameDump")} AS "party", ${filled("poNo")} AS "poNo",
      ${filled("projectReference")} AS "project", count(*)::int AS "lines", sum(${BALANCE})::float8 AS "balance",
      bool_or(coalesce(r."mailDocs", '') LIKE '%"Drawing approval"%') AS "approvalMail"
    FROM "ContractReview" r
    WHERE btrim(coalesce(r."status", '')) = '' AND btrim(coalesce(r."contractNo", '')) <> ''
      AND btrim(coalesce(r."diagramUrl", '')) = '' AND ${BALANCE} > 0
      AND NOT EXISTS (SELECT 1 FROM "ContractDrawing" d WHERE d."contractNo" = ${key('r."contractNo"')} AND d."status" = 'Approved by client'
        AND (cardinality(d."itemCodes") = 0 OR ${key('r."itemCode"')} = ANY (d."itemCodes")))
    GROUP BY 1
  ), l AS (
    SELECT c."contractNo" AS id, c."contractNo", c."party", c."poNo", c."project", c."lines", c."balance",
      coalesce(f."approvalNeeded", 'Yes') AS "approvalNeeded", coalesce(f."hold", 'No') AS "hold", coalesce(f."drawingNo", '') AS "drawingNo",
      f."submittedOn", coalesce(f."contactName", '') AS "contactName", coalesce(f."toEmail", '') AS "toEmail", coalesce(f."ccEmail", '') AS "ccEmail",
      coalesce(f."remindersSent", 0) AS "remindersSent", f."lastReminderOn", coalesce(f."remarks", '') AS "remarks",
      CASE WHEN f."hold" = 'Yes' THEN ${is("On hold")}
        WHEN f."approvalNeeded" = 'No' THEN ${is("Approval not needed")}
        WHEN c."approvalMail" THEN ${is("Approval mail received - attach it")}
        WHEN f."submittedOn" IS NULL THEN ${is("Drawing not submitted")}
        WHEN coalesce(f."toEmail", '') = '' THEN ${is("Client email missing")}
        WHEN greatest(f."submittedOn", f."lastReminderOn") > ${before} THEN ${is("Waiting for client")}
        WHEN f."remindersSent" >= ${MAX_REMINDERS} THEN ${is("Reminders over - call client")}
        ELSE ${is("Reminder due")} END AS "state"
    FROM c LEFT JOIN ${ready ? sql`"DrawingFollowUp"` : NO_FOLLOW_UPS} f ON f."contractNo" = c."contractNo"
  )`;
}
const logCte = (ready: boolean) =>
  ready
    ? sql`WITH l AS (SELECT id, "day", "status", "toEmail", array_to_string("contracts", ', ') AS "contracts", "subject", coalesce("error", '') AS "error", "body" FROM "DrawingFollowUpLog")`
    : sql`WITH l AS (SELECT NULL::text AS id, NULL::text AS "day", NULL::text AS "status", NULL::text AS "toEmail", NULL::text AS "contracts", NULL::text AS "subject", NULL::text AS "error", NULL::text AS "body" WHERE false)`;
const cte = (tab: TabKey, ready: boolean, now: Date) => (tab === "log" ? logCte(ready) : contractsCte(ready, istDay(now)));

const SEARCH: Record<TabKey, string[]> = { contracts: ["contractNo", "party", "poNo", "project", "drawingNo", "toEmail"], log: ["toEmail", "contracts", "subject"] };
const col = (k: string) => Prisma.raw(`l."${k}"`);
const contains = (expr: Prisma.Sql, v: string) =>
  sql`regexp_replace(${expr}, '[[:space:]]', '', 'g') ILIKE ${`%${v.replace(/\s+/g, "").replace(/([\\%_])/g, "\\$1")}%`}`;

/** WHERE over `l`; `skip` drops one facet's own selection so its list keeps every option. */
function where(tab: TabKey, q: TableQuery, skip?: string): Prisma.Sql {
  const parts: Prisma.Sql[] = [];
  for (const c of COLUMNS[tab]) {
    const picked = q.filters?.[c.key] ?? [];
    if (c.filter && c.key !== skip && picked.length) parts.push(sql`(${Prisma.join(picked.map((v) => sql`coalesce(${col(c.key)}, '') = ${v === BLANK ? "" : v}`), " OR ")})`);
    const text = q.columnSearch?.[c.key]?.trim();
    if (c.kind === "text" && text && c.key !== skip) parts.push(contains(col(c.key), text));
    const range = q.dateRanges?.[c.key];
    if (c.kind === "date" && range?.from) parts.push(sql`${col(c.key)} >= ${range.from}`);
    if (c.kind === "date" && range?.to) parts.push(sql`${col(c.key)} <= ${range.to}`);
  }
  const search = (q.search ?? "").trim();
  if (search) parts.push(contains(Prisma.join(SEARCH[tab].map((k) => sql`coalesce(${col(k)}, '')`), " || ' ' || "), search));
  return parts.length ? Prisma.join(parts, " AND ") : sql`TRUE`;
}
/** "Reminder due" and the other states a person acts on first. */
const STATE_ORDER: State[] = [...STATES].reverse();
const stateOrder = sql`array_position(${STATE_ORDER}::text[], l."state")`;

function orderBy(tab: TabKey, q: TableQuery): Prisma.Sql {
  const c = COLUMNS[tab].find((x) => x.sortable && x.key === q.sort?.key);
  const dir = Prisma.raw(q.sort?.dir === "desc" ? "DESC" : "ASC");
  const fallback = tab === "log" ? sql`l."day" DESC, l.id` : sql`${stateOrder}, l."contractNo"`;
  if (!c) return fallback;
  if (c.key === "state") return sql`${stateOrder} ${dir}, l."contractNo"`;
  return sql`${c.kind === "text" ? sql`nullif(lower(${col(c.key)}), '')` : col(c.key)} ${dir} NULLS LAST, l.id`;
}

export async function loadPage(tab: TabKey, q: TableQuery, now = new Date()): Promise<DfPageData> {
  const ready = await tablesReady();
  const size = Math.min(Math.max(1, Math.floor(q.pageSize) || 1), MAX_PAGE_SIZE);
  const offset = (Math.max(1, Math.floor(q.page) || 1) - 1) * size;
  const base = cte(tab, ready, now), w = where(tab, q);
  const [rows, [head]] = await Promise.all([
    prisma.$queryRaw<DfRow[]>(sql`${base} SELECT * FROM l WHERE ${w} ORDER BY ${orderBy(tab, q)} LIMIT ${size} OFFSET ${offset}`),
    prisma.$queryRaw<{ n: number }[]>(sql`${base} SELECT count(*)::int AS n FROM l WHERE ${w}`),
  ]);
  return { rows, total: head?.n ?? 0, meta: { ready } };
}

/** Options of one filter column under the other active filters. */
export async function loadFacet(tab: TabKey, k: string, q: TableQuery, now = new Date()): Promise<string[]> {
  if (!COLUMNS[tab].some((c) => c.key === k && c.filter)) return [];
  const rows = await prisma.$queryRaw<{ v: string }[]>(
    sql`${cte(tab, await tablesReady(), now)} SELECT coalesce(${col(k)}, '') AS v FROM l WHERE ${where(tab, q, k)} GROUP BY 1 ORDER BY 1 LIMIT ${FACET_LIMIT}`,
  );
  return rows.map((r) => r.v || BLANK);
}

/** Contracts whose reminder is due today. */
export async function dueContracts(now: Date): Promise<DueContract[]> {
  return prisma.$queryRaw<DueContract[]>(
    sql`${contractsCte(await tablesReady(), istDay(now))} SELECT l."contractNo", l."poNo", l."project", l."drawingNo", l."submittedOn", l."remindersSent", l."toEmail", l."ccEmail", l."contactName"
      FROM l WHERE l."state" = ${"Reminder due" satisfies State} ORDER BY l."contractNo"`,
  );
}

/** Form values to DB values, each checked by its kind. Throws the first problem as text. */
export function clean(input: RowInput, today: string): Record<string, string | number | null> {
  const data: Record<string, string | number | null> = {};
  for (const c of CONTRACT_COLUMNS) {
    if (!c.field || !(c.key in input)) continue;
    const text = String(input[c.key] ?? "").trim();
    if (c.field === "yesno") {
      if (text !== "Yes" && text !== "No") throw new Error(`${c.label} Pick Yes or No.`);
      data[c.key] = text;
    } else if (c.field === "number") {
      if (!/^\d{0,3}$/.test(text)) throw new Error(`${c.label}: enter a whole number.`);
      data[c.key] = Number(text || 0);
    } else if (c.field === "date") {
      if (text && (!isDay(text) || text > today)) throw new Error(`${c.label}: pick today or an earlier date.`);
      data[c.key] = text || null;
    } else {
      if (text.length > MAX_TEXT) throw new Error(`${c.label} is too long.`);
      data[c.key] = (c.key === "toEmail" || c.key === "ccEmail" ? parseEmails(text).join(", ") : text) || null;
    }
  }
  return data;
}

export async function saveRow(contractNo: string, input: RowInput, by: string, now = new Date()): Promise<void> {
  await assertReady();
  const data = clean(input, istDay(now));
  const [known] = await prisma.$queryRaw<{ no: string }[]>(sql`SELECT ${key('r."contractNo"')} AS no FROM "ContractReview" r WHERE ${key('r."contractNo"')} = ${contractNo} LIMIT 1`);
  if (!known) throw new Error(`Contract ${contractNo} is not in Contract Review.`);
  await prisma.drawingFollowUp.upsert({ where: { contractNo }, create: { contractNo, ...data, updatedBy: by }, update: { ...data, updatedBy: by } });
}
