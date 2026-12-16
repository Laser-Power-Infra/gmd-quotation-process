import "server-only";
import { Prisma, prisma } from "@gmd/db-quotation";
import { BLANK, type TableQuery, type TableSort } from "@gmd/ui/components/data-table/types";
import { COLUMNS, SEARCH } from "../columns";
import { periodEnd, STATUSES } from "../rules";
import type { AnnexurePatch, AnnexureRow, OrderPatch, PcKpis, PcPageData, PcRow } from "../types";

// Page, facet, KPI and export queries: one CTE `r` computes every value (eligibility and the BG columns included),
// then it is filtered, sorted and paged in SQL, so the browser holds one page. Read-only on the PBG tables.

const sql = Prisma.sql;
const MAX_PAGE_SIZE = 200;
const MAX_EXPORT = 50_000;
const FACET_LIMIT = 500;

/** Today in India: the period ends on IST days whatever the server's time zone. */
const TODAY = sql`(now() AT TIME ZONE 'Asia/Kolkata')::date`;
const day = (e: Prisma.Sql) => sql`to_char(${e}, 'YYYY-MM-DD')`;
/** Status comes from tab BG of GMD EXECUTION TRACKING ("BankGuarantee"); only these are live (Puja, 16 Dec 2026). */
const BG_LIVE = sql`('OPEN', 'RUNNING')`;
const sameBg = (e: Prisma.Sql) => sql`lower(btrim(${e})) = lower(btrim(o."bgNo"))`;
const DERIVED = new Set(["eligibility", "bgStatus", "bgExpiry", "lastBgReminderOn"]);

const SELECT = Prisma.join(
  COLUMNS.filter((c) => !DERIVED.has(c.key)).map((c) => {
    const f = Prisma.raw(`o."${c.key}"`), k = Prisma.raw(`"${c.key}"`);
    return c.kind === "date" ? sql`${day(f)} AS ${k}` : c.bool ? sql`(CASE WHEN ${f} THEN 'Yes' ELSE 'No' END) AS ${k}` : sql`${f} AS ${k}`;
  }),
);

const CTE = sql`WITH r AS (
  SELECT o.id, ${SELECT},
    (CASE WHEN o.skip THEN 'Skip' WHEN o."termMonths" IS NULL OR o."periodEnd" IS NULL THEN 'Check term'
      WHEN o."periodEnd" <= ${TODAY} THEN 'Yes' ELSE 'Not yet' END) AS eligibility,
    s.status AS "bgStatus", b.expiry AS "bgExpiry", b.last_reminder AS "lastBgReminderOn"
  FROM "PcOrder" o
  LEFT JOIN LATERAL (
    SELECT ${day(sql`p.expiry_date`)} AS expiry,
      (SELECT ${day(sql`max(l.sent_at AT TIME ZONE 'Asia/Kolkata')`)} FROM pbg_reminder_log l WHERE l.pbg_id = p.id AND l.status = 'SENT') AS last_reminder
    FROM pbg_data p WHERE btrim(coalesce(o."bgNo", '')) <> '' AND ${sameBg(sql`p.bg_no`)}
    ORDER BY p.id DESC LIMIT 1
  ) b ON true
  LEFT JOIN LATERAL (
    SELECT (CASE WHEN upper(btrim(coalesce(g."cancelledStatus", ''))) IN ${BG_LIVE} THEN 'RUNNING' ELSE 'CLOSED' END) AS status
    FROM "BankGuarantee" g WHERE btrim(coalesce(o."bgNo", '')) <> '' AND ${sameBg(sql`g."bgNo"`)}
    ORDER BY status DESC LIMIT 1
  ) s ON true
)`;

const col = (key: string) => Prisma.raw(`r."${key}"`);
const text = (key: string) => sql`btrim(coalesce(${col(key)}::text, ''))`;
const escapeLike = (v: string) => v.replace(/([\\%_])/g, "\\$1");
const squish = (v: string) => v.replace(/\s+/g, "").toLowerCase();
const find = (key: string) => COLUMNS.find((c) => c.key === key);
const ORDER = sql`r."slNo" ASC NULLS LAST, r.id ASC`;

/** WHERE over `r`; `skip` drops one column's own filter so its facet keeps every option. */
function buildWhere(q: TableQuery, skip?: string): Prisma.Sql {
  const parts: Prisma.Sql[] = [sql`true`];
  for (const [key, values] of Object.entries(q.filters)) {
    if (key === skip || !values?.length || !find(key)?.filter) continue;
    parts.push(sql`(${Prisma.join(values.map((v) => (v === BLANK ? sql`${text(key)} = ''` : sql`${text(key)} = ${v}`)), " OR ")})`);
  }
  for (const [key, value] of Object.entries(q.columnSearch ?? {})) {
    if (key === skip || !value.trim() || !find(key)) continue;
    parts.push(sql`regexp_replace(lower(${text(key)}), '[[:space:]]', '', 'g') LIKE ${`%${escapeLike(squish(value))}%`}`);
  }
  for (const [key, range] of Object.entries(q.dateRanges ?? {})) {
    if (key === skip || find(key)?.kind !== "date") continue;
    if (range.from) parts.push(sql`${col(key)} >= ${range.from}`);
    if (range.to) parts.push(sql`${col(key)} <= ${range.to}`);
  }
  const search = squish(q.search);
  if (search) parts.push(sql`regexp_replace(lower(${Prisma.join(SEARCH.map((k) => sql`coalesce(${col(k)}::text, '')`), " || ' ' || ")}), '[[:space:]]', '', 'g') LIKE ${`%${escapeLike(search)}%`}`);
  return Prisma.join(parts, " AND ");
}

function buildOrderBy(sort: TableSort | null): Prisma.Sql {
  const c = sort ? find(sort.key) : undefined;
  if (!sort || !c?.sortable) return ORDER;
  const dir = Prisma.raw(sort.dir === "asc" ? "ASC" : "DESC");
  if (c.kind === "text") return sql`NULLIF(lower(${text(sort.key)}), '') ${dir} ${Prisma.raw(sort.dir === "asc" ? "NULLS LAST" : "NULLS FIRST")}, ${ORDER}`;
  return sql`${col(sort.key)} ${dir} NULLS LAST, ${ORDER}`;
}

export async function loadPage(q: TableQuery): Promise<PcPageData> {
  const pageSize = Math.min(Math.max(1, q.pageSize), MAX_PAGE_SIZE);
  const where = buildWhere(q);
  const [rows, [agg]] = await Promise.all([
    prisma.$queryRaw<PcRow[]>`${CTE} SELECT r.* FROM r WHERE ${where} ORDER BY ${buildOrderBy(q.sort)} LIMIT ${pageSize} OFFSET ${Math.max(0, q.page - 1) * pageSize}`,
    prisma.$queryRaw<{ total: number; today: string }[]>`${CTE} SELECT count(*)::int AS total, ${day(TODAY)} AS today FROM r WHERE ${where}`,
  ]);
  return { rows, total: agg.total, meta: { today: agg.today } };
}

/** Distinct values of `key` under every other active filter; empty cells come first as BLANK. */
export async function loadFacet(key: string, q: TableQuery): Promise<string[]> {
  if (!find(key)?.filter) return [];
  const rows = await prisma.$queryRaw<{ v: string }[]>`${CTE} SELECT DISTINCT ${text(key)} AS v FROM r WHERE ${buildWhere(q, key)} ORDER BY 1 LIMIT ${FACET_LIMIT}`;
  const values = rows.map((r) => r.v);
  return values.includes("") ? [BLANK, ...values.filter(Boolean)] : values;
}

/** The five KPI counts over the filtered set. */
export async function loadKpis(q: TableQuery): Promise<PcKpis> {
  const [k] = await prisma.$queryRaw<PcKpis[]>`${CTE} SELECT
    (count(*) FILTER (WHERE eligibility = 'Yes' AND status IN ('Pending', 'Letter ready')))::int AS eligible,
    (count(*) FILTER (WHERE status = 'Request sent'))::int AS "requestSent",
    (count(*) FILTER (WHERE status = 'Received'))::int AS received,
    (count(*) FILTER (WHERE status = 'Flagged to Puja'))::int AS flagged,
    (count(*) FILTER (WHERE eligibility = 'Not yet'))::int AS running
    FROM r WHERE ${buildWhere(q)}`;
  return k;
}

/** Every filtered row, for the Excel export (the host builds the workbook). */
export async function exportRows(q: TableQuery): Promise<PcRow[]> {
  return prisma.$queryRaw<PcRow[]>`${CTE} SELECT r.* FROM r WHERE ${buildWhere(q)} ORDER BY ${buildOrderBy(q.sort)} LIMIT ${MAX_EXPORT}`;
}

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export async function loadAnnexure(orderId: string): Promise<AnnexureRow[]> {
  const items = await prisma.pcAnnexureItem.findMany({ where: { orderId }, orderBy: [{ supplyDate: "asc" }, { item: "asc" }, { id: "asc" }] });
  return items.map((i) => ({ id: i.id, invoiceNos: i.invoiceNos, supplyDate: iso(i.supplyDate), item: i.item, size: i.size, pressureRating: i.pressureRating, ratingSource: i.ratingSource, qty: i.qty === null ? null : Number(i.qty), uom: i.uom }));
}

const TEXT_FIELDS = ["epcEmail", "epcContact", "deptContact", "deptEmail", "deptPhone", "remarks", "project", "utility"] as const;
const MAX_TEXT = 5000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const clean = (v: unknown): string | null => (v === null || v === undefined ? null : String(v).trim() || null);
const flag = (v: unknown, label: string): boolean => {
  if (v === true || v === "Yes") return true;
  if (v === false || v === "No") return false;
  throw new Error(`${label}: choose Yes or No.`);
};

/** Edits the whitelisted fields of one order; each changed field gets an edit-log row. Throws the first problem as text. */
export async function updateOrder(orderId: string, patch: OrderPatch, user: { id: string | null; name: string }): Promise<void> {
  const order = await prisma.pcOrder.findUniqueOrThrow({ where: { id: orderId } });
  const data: Record<string, string | number | boolean | Date | null> = {};
  for (const f of TEXT_FIELDS) {
    if (!(f in patch)) continue;
    const v = clean(patch[f]);
    if (v && v.length > MAX_TEXT) throw new Error(`${f} is too long (max ${MAX_TEXT} characters).`);
    data[f] = v;
  }
  if ("status" in patch) {
    const s = clean(patch.status);
    if (!STATUSES.includes(s as never)) throw new Error(`Status: choose one of ${STATUSES.join(", ")}.`);
    data.status = s;
    if (s === "Skip") data.skip = true; // eligibility reads the flag
    else if (order.status === "Skip") data.skip = false; // moving off Skip brings the order back
  }
  if ("skip" in patch) data.skip = flag(patch.skip, "Skip");
  if ("publishOnWebsite" in patch) data.publishOnWebsite = flag(patch.publishOnWebsite, "Publish on website");
  if ("nextReminder" in patch) {
    const v = clean(patch.nextReminder);
    if (v && !DAY.test(v)) throw new Error("Next reminder: enter a date as yyyy-mm-dd.");
    data.nextReminder = v ? new Date(v) : null;
  }
  if ("termMonths" in patch) {
    const n = Number(clean(patch.termMonths));
    if (!Number.isInteger(n) || n < 1 || n > 120) throw new Error("Term: enter whole months, 1 to 120.");
    data.termMonths = n;
    data.termSource = "manual";
    const last = iso(order.lastSupply);
    data.periodEnd = last ? new Date(periodEnd(last, n)) : null;
  }
  const before = order as Record<string, unknown>;
  const show = (v: unknown) => (v instanceof Date ? iso(v) : v === null || v === undefined ? null : String(v));
  const changes = Object.entries(data).filter(([k, v]) => show(v) !== show(before[k]));
  if (!changes.length) return;
  await prisma.$transaction([
    prisma.pcOrder.update({ where: { id: orderId }, data: { ...data, updatedBy: user.name } }),
    prisma.pcEditLog.createMany({ data: changes.map(([field, v]) => ({ orderId, field, oldValue: show(before[field]), newValue: show(v), userId: user.id, userName: user.name })) }),
  ]);
}

export async function updateAnnexureItem(itemId: string, patch: AnnexurePatch, user: { id: string | null; name: string }): Promise<void> {
  const item = await prisma.pcAnnexureItem.findUniqueOrThrow({ where: { id: itemId } });
  const data: AnnexurePatch = {};
  for (const f of ["pressureRating", "ratingSource", "size"] as const) if (f in patch) data[f] = clean(patch[f]);
  if ("qty" in patch) {
    if (patch.qty !== null && patch.qty !== undefined && !Number.isFinite(patch.qty)) throw new Error("Qty: enter a number.");
    data.qty = patch.qty ?? null;
  }
  const before = item as Record<string, unknown>;
  const changes = Object.entries(data).filter(([k, v]) => String(v ?? "") !== String(before[k] ?? ""));
  if (!changes.length) return;
  await prisma.$transaction([
    prisma.pcAnnexureItem.update({ where: { id: itemId }, data: { ...data, updatedBy: user.name } }),
    prisma.pcEditLog.createMany({ data: changes.map(([field, v]) => ({ orderId: item.orderId, field: `annexure ${item.item.slice(0, 40)}: ${field}`, oldValue: before[field] === null ? null : String(before[field]), newValue: v === null ? null : String(v), userId: user.id, userName: user.name })) }),
  ]);
}
