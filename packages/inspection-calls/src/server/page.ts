import "server-only";
import { prisma } from "@gmd/db-tender";
import { BLANK, type TableQuery } from "@gmd/ui/components/data-table/types";
import { COLUMNS, BUCKETS, type Bucket, type TabKey } from "../columns";
import { addWorkingDays, PAUSE_WORKING_DAYS } from "../rules";
import { PEOPLE, type CallRow, type CallsPageData, type PlanInput, type TileRow } from "../types";
import { istDay } from "./time";

// Page, facet and tile queries: filtering, sorting and paging run in the DB, the browser holds one page.

type Delegate = {
  findMany(args: object): Promise<Record<string, unknown>[]>;
  count(args: { where: object }): Promise<number>;
};
const DELEGATES: Record<TabKey, Delegate> = {
  calls: prisma.callTrigger as unknown as Delegate,
  plans: prisma.callPlan as unknown as Delegate,
  log: prisma.callMessageLog as unknown as Delegate,
};
const SEARCH: Record<TabKey, string[]> = { calls: ["contractNo", "itemCode"], plans: ["contractNo"], log: ["contractNo", "itemCode"] };
const DEFAULT_SORT: Record<TabKey, object> = { calls: { openedOn: "desc" }, plans: { windowStart: "desc" }, log: { at: "desc" } };
const MAX_PAGE_SIZE = 200;
const FACET_LIMIT = 500;

const notPaused = (today: string) => ({ OR: [{ pausedUntil: null }, { pausedUntil: { lte: today } }] });
/** The open-trigger predicate of each dashboard bucket. PREPARE rows are "Upcoming"; the rest are due from `openedOn`. */
const bucketWhere = (b: Bucket, today: string): object => {
  switch (b) {
    case "Not ready": return { pausedUntil: { gt: today } };
    case "Upcoming": return { type: "PREPARE", ...notPaused(today) };
    case "Due today": return { type: { not: "PREPARE" }, openedOn: today, ...notPaused(today) };
    case "Overdue": return { type: { not: "PREPARE" }, openedOn: { lt: today }, ...notPaused(today) };
  }
};

export function bucketOf(r: { type: string; openedOn: string; pausedUntil: string | null }, today: string): Bucket {
  if (r.pausedUntil && r.pausedUntil > today) return "Not ready";
  if (r.type === "PREPARE") return "Upcoming";
  return r.openedOn < today ? "Overdue" : "Due today";
}

function where(tab: TabKey, q: TableQuery, today: string, omit?: string): object {
  const and: object[] = [];
  for (const c of COLUMNS[tab]) {
    const picked = (q.filters[c.key] ?? []).filter((v) => v !== BLANK);
    if (c.key === omit || !picked.length) continue;
    and.push(c.key === "bucket" ? { OR: picked.filter((v): v is Bucket => (BUCKETS as readonly string[]).includes(v)).map((b) => bucketWhere(b, today)) } : { [c.key]: { in: picked } });
  }
  if (tab === "calls") and.push({ status: q.extra?.view === "closed" ? "closed" : "open" });
  if (q.search.trim()) and.push({ OR: SEARCH[tab].map((f) => ({ [f]: { contains: q.search.trim(), mode: "insensitive" } })) });
  for (const [key, r] of Object.entries(q.dateRanges ?? {})) {
    if (!COLUMNS[tab].some((c) => c.key === key && c.kind === "date")) continue;
    if (r.from || r.to) and.push({ [key]: { ...(r.from ? { gte: r.from } : {}), ...(r.to ? { lte: r.to } : {}) } });
  }
  for (const [key, text] of Object.entries(q.columnSearch ?? {})) {
    if (COLUMNS[tab].some((c) => c.key === key && c.kind === "text" && c.key !== "bucket") && text.trim()) and.push({ [key]: { contains: text.trim(), mode: "insensitive" } });
  }
  return { AND: and };
}

export async function loadCallsPage(tab: TabKey, q: TableQuery, now = new Date()): Promise<CallsPageData> {
  const today = istDay(now), d = DELEGATES[tab], w = where(tab, q, today);
  const pageSize = Math.min(Math.max(1, q.pageSize), MAX_PAGE_SIZE);
  const sortable = COLUMNS[tab].find((c) => c.key === q.sort?.key && c.sortable);
  const [rows, total] = await Promise.all([
    d.findMany({
      where: w, take: pageSize, skip: (Math.max(1, q.page) - 1) * pageSize,
      orderBy: [sortable ? { [sortable.key]: q.sort!.dir } : DEFAULT_SORT[tab], { id: "asc" }],
    }),
    d.count({ where: w }),
  ]);
  return {
    total,
    rows: rows.map((r) => {
      const row = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : (v as string | number | null)])) as CallRow;
      if (tab === "calls") row.bucket = row.status === "open" ? bucketOf({ type: String(row.type), openedOn: String(row.openedOn), pausedUntil: (row.pausedUntil as string | null) ?? null }, today) : "";
      return row;
    }),
  };
}

/** Options of one filter column under the other active filters. */
export async function loadCallsFacet(tab: TabKey, key: string, q: TableQuery, now = new Date()): Promise<string[]> {
  if (!COLUMNS[tab].some((c) => c.key === key && c.filter)) return [];
  if (key === "bucket") return [...BUCKETS];
  const rows = await DELEGATES[tab].findMany({ where: where(tab, q, istDay(now), key), distinct: [key], select: { [key]: true }, orderBy: { [key]: "asc" }, take: FACET_LIMIT });
  return rows.map((r) => r[key]).filter((v): v is string => typeof v === "string" && v !== "");
}

/** "Calls due" tile: open calls per person and bucket, counted in the DB. */
export async function loadTile(now = new Date()): Promise<TileRow[]> {
  const today = istDay(now);
  const open = { status: "open" };
  const [counts, reasons] = await Promise.all([
    Promise.all(BUCKETS.map((b) => prisma.callTrigger.groupBy({ by: ["person"], where: { AND: [open, bucketWhere(b, today)] }, _count: { _all: true } }))),
    prisma.callTrigger.findMany({ where: { AND: [open, bucketWhere("Not ready", today)] }, select: { person: true, contractNo: true, notReadyReason: true }, orderBy: { pausedUntil: "asc" }, take: 100 }),
  ]);
  const n = (i: number, person: string) => counts[i].find((c) => c.person === person)?._count._all ?? 0;
  return PEOPLE.map((person) => ({
    person, dueToday: n(0, person), overdue: n(1, person), upcoming: n(2, person), notReady: n(3, person),
    notReadyReasons: reasons.filter((r) => r.person === person).map((r) => `${r.contractNo}: ${r.notReadyReason ?? ""}`),
  })).filter((r) => r.dueToday + r.overdue + r.upcoming + r.notReady > 0 || r.person !== "Puja");
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export async function savePlan(input: PlanInput, by: string): Promise<void> {
  const contractNo = input.contractNo.trim().toUpperCase(), lotNo = input.lotNo.trim();
  if (!contractNo || !lotNo) throw new Error("Contract and lot no. are required.");
  if (!(input.qty > 0)) throw new Error("Qty must be above 0.");
  if (!DAY.test(input.windowStart) || !DAY.test(input.windowEnd) || input.windowEnd < input.windowStart) throw new Error("Window end must be on or after window start.");
  const data = { qty: input.qty, windowStart: input.windowStart, windowEnd: input.windowEnd };
  await prisma.callPlan.upsert({ where: { contractNo_lotNo: { contractNo, lotNo } }, create: { contractNo, lotNo, createdBy: by, ...data }, update: data });
}

export const deletePlan = (id: string) => prisma.callPlan.delete({ where: { id } }).then(() => undefined);

/** "Not ready - reason": pauses reminders for 3 working days and restarts the reminder and escalation clocks after the pause. */
export async function markNotReady(id: string, reason: string, now = new Date()): Promise<void> {
  if (!reason.trim()) throw new Error("Give the reason.");
  const t = await prisma.callTrigger.findUnique({ where: { id } });
  if (!t || t.status !== "open") throw new Error("This call is already closed.");
  const pausedUntil = addWorkingDays(istDay(now), PAUSE_WORKING_DAYS);
  await prisma.callTrigger.update({
    where: { id },
    data: { pausedUntil, notReadyReason: reason.trim(), ...(t.firstSentOn ? { firstSentOn: pausedUntil, lastSentOn: pausedUntil } : {}) },
  });
}

/** Washim marks the assembly Ready: closes it, which releases the call to Tridip at the next run. */
export async function markReady(id: string, now = new Date()): Promise<void> {
  const t = await prisma.callTrigger.findUnique({ where: { id } });
  if (!t || t.type !== "ASSEMBLY") throw new Error("Only an assembly call can be marked Ready.");
  if (t.status !== "open") throw new Error("This call is already closed.");
  await prisma.callTrigger.update({ where: { id }, data: { status: "closed", closedReason: "ready", closedOn: istDay(now), pausedUntil: null } });
}
