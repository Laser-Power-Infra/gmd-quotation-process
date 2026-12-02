import type { Prisma } from "@gmd/db-quotation";
import type { TablePage, TableQuery } from "@gmd/ui/components/data-table/types";
import type { AuditRow } from "../types";

// One page of MasterAuditLog, filtered and sorted in SQL (Prisma). The client holds one page only.

export const FACET_FIELDS = ["master", "by", "action"] as const;
export const SORT_FIELDS = ["at", "master", "recordKey", "action", "field", "by"] as const;
const MAX_PAGE_SIZE = 200;
const DAY = 86_400_000;

const isFacet = (f: string): f is (typeof FACET_FIELDS)[number] => (FACET_FIELDS as readonly string[]).includes(f);

/** WHERE for `query`; `skip` drops one facet's own filter so its option list cascades on the others. */
export function buildWhere(query: TableQuery, skip?: string): Prisma.MasterAuditLogWhereInput {
  const and: Prisma.MasterAuditLogWhereInput[] = [];
  for (const [field, values] of Object.entries(query.filters)) {
    if (field !== skip && values?.length && isFacet(field)) and.push({ [field]: { in: values } });
  }
  const at = query.dateRanges?.at;
  if (at?.from) and.push({ at: { gte: new Date(`${at.from}T00:00:00Z`) } });
  if (at?.to) and.push({ at: { lt: new Date(new Date(`${at.to}T00:00:00Z`).getTime() + DAY) } });
  const search = query.search.trim();
  if (search) {
    const contains = { contains: search, mode: "insensitive" as const };
    and.push({ OR: [{ recordKey: contains }, { field: contains }, { oldValue: contains }, { newValue: contains }, { master: contains }, { by: contains }] });
  }
  return and.length ? { AND: and } : {};
}

export function buildOrderBy(sort: TableQuery["sort"]): Prisma.MasterAuditLogOrderByWithRelationInput[] {
  const fallback = [{ at: "desc" as const }, { id: "asc" as const }];
  if (!sort || !(SORT_FIELDS as readonly string[]).includes(sort.key)) return fallback;
  return [{ [sort.key]: sort.dir }, ...fallback];
}

type Db = Pick<Prisma.TransactionClient, "masterAuditLog">;

export async function listAuditPage(db: Db, query: TableQuery): Promise<TablePage<AuditRow>> {
  const where = buildWhere(query);
  const take = Math.min(Math.max(1, query.pageSize), MAX_PAGE_SIZE);
  const [rows, total] = await Promise.all([
    db.masterAuditLog.findMany({ where, orderBy: buildOrderBy(query.sort), take, skip: Math.max(0, query.page - 1) * take }),
    db.masterAuditLog.count({ where }),
  ]);
  return { rows: rows.map((r) => ({ ...r, at: r.at.toISOString() })), total };
}

/** Distinct values of `field` under every other active filter. */
export async function listAuditFacet(db: Db, field: string, query: TableQuery): Promise<string[]> {
  if (!isFacet(field)) return [];
  const rows = await db.masterAuditLog.findMany({ where: buildWhere(query, field), distinct: [field], select: { [field]: true }, orderBy: { [field]: "asc" }, take: 500 });
  return rows.map((r) => (r as Record<string, string>)[field]);
}
