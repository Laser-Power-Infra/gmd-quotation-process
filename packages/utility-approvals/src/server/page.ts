import "server-only";
import { prisma } from "@gmd/db-tender";
import { BLANK, type TableQuery } from "@gmd/ui/components/data-table/types";
import { COLUMNS, type EditTab, type TabKey } from "../columns";
import { addDays, daysBetween, isDay, renewalDueBy, RENEWAL_WINDOW_DAYS, VALIDITY, validityOf, type Counts, type Validity } from "../rules";
import type { HistoryEntry, RowInput, UaPageData, UaRow } from "../types";

// Page, facet, count and save functions: filtering, sorting, paging and counting run in the DB, the browser holds one page.

/** Today's date in India (yyyy-mm-dd): validity and due dates run on IST days whatever the server's time zone. */
export const istDay = (now: Date): string => new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);

type Delegate = {
  findMany(args: object): Promise<Record<string, unknown>[]>;
  count(args: { where: object }): Promise<number>;
  create(args: { data: object }): Promise<{ id: string }>;
  update(args: { where: { id: string }; data: object }): Promise<{ id: string }>;
};
const DELEGATES: Record<TabKey, Delegate> = {
  master: prisma.utilityApproval as unknown as Delegate,
  projects: prisma.utilityProjectApproval as unknown as Delegate,
  followups: prisma.utilityFollowUp as unknown as Delegate,
  puja: prisma.utilityPujaAction as unknown as Delegate,
  log: prisma.utilityMessageLog as unknown as Delegate,
};
const SEARCH: Record<TabKey, string[]> = {
  master: ["utilityCode", "utilityName", "state"],
  projects: ["utilityCode", "utilityName", "scheme", "contractor", "poRef", "contractNo"],
  followups: ["ref", "utilityCode", "item", "action", "who"],
  puja: ["what", "why", "reply"],
  log: ["person", "to", "body"],
};
const DEFAULT_SORT: Record<TabKey, object> = { master: { sl: "asc" }, projects: { sl: "asc" }, followups: { ref: "asc" }, puja: { no: "asc" }, log: { at: "desc" } };
const MAX_PAGE_SIZE = 200;
const FACET_LIMIT = 500;
const MAX_TEXT = 5000;

/** The DB predicate of each validity status: the same rule as `validityOf`. */
const validityWhere = (v: Validity, today: string): object => {
  const edge = addDays(today, RENEWAL_WINDOW_DAYS);
  switch (v) {
    case "Expired": return { validTill: { lt: today } };
    case "Renewal due": return { validTill: { gte: today, lte: edge } };
    case "Valid": return { validTill: { gt: edge } };
    case "No validity on record": return { validTill: null };
  }
};

function where(tab: TabKey, q: TableQuery, today: string, omit?: string): object {
  const and: object[] = [];
  for (const c of COLUMNS[tab]) {
    const picked = (q.filters[c.key] ?? []).filter((v) => v !== BLANK);
    if (c.key === omit || !c.filter || !picked.length) continue;
    and.push(c.key === "validity" ? { OR: picked.filter((v): v is Validity => (VALIDITY as readonly string[]).includes(v)).map((v) => validityWhere(v, today)) } : { [c.key]: { in: picked } });
  }
  if ((tab === "followups" || tab === "puja") && q.extra?.view !== "all") and.push({ status: { not: "Done" } });
  if (q.search.trim()) and.push({ OR: SEARCH[tab].map((f) => ({ [f]: { contains: q.search.trim(), mode: "insensitive" } })) });
  const real = (key: string, kind: string) => COLUMNS[tab].some((c) => c.key === key && c.kind === kind && !c.derived);
  for (const [key, r] of Object.entries(q.dateRanges ?? {})) {
    if (real(key, "date") && (r.from || r.to)) and.push({ [key]: { ...(r.from ? { gte: r.from } : {}), ...(r.to ? { lte: r.to } : {}) } });
  }
  for (const [key, text] of Object.entries(q.columnSearch ?? {})) {
    if (real(key, "text") && text.trim()) and.push({ [key]: { contains: text.trim(), mode: "insensitive" } });
  }
  return { AND: and };
}

export async function loadPage(tab: TabKey, q: TableQuery, now = new Date()): Promise<UaPageData> {
  const today = istDay(now), d = DELEGATES[tab], w = where(tab, q, today);
  const pageSize = Math.min(Math.max(1, q.pageSize), MAX_PAGE_SIZE);
  const sortable = COLUMNS[tab].find((c) => c.key === q.sort?.key && c.sortable && !c.derived);
  const [rows, total] = await Promise.all([
    d.findMany({
      where: w, take: pageSize, skip: (Math.max(1, q.page) - 1) * pageSize,
      orderBy: [sortable ? { [sortable.key]: q.sort!.dir } : DEFAULT_SORT[tab], { id: "asc" }],
    }),
    d.count({ where: w }),
  ]);
  return {
    total,
    meta: { today },
    rows: rows.map((r) => {
      const row = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : (v as string | number | null)])) as UaRow;
      if (tab === "master") {
        const validTill = (row.validTill as string | null) || null;
        row.validity = validityOf(validTill, today);
        row.daysToExpiry = validTill ? daysBetween(today, validTill) : null;
        row.renewalDueBy = renewalDueBy(validTill);
      }
      return row;
    }),
  };
}

/** Options of one filter column under the other active filters. */
export async function loadFacet(tab: TabKey, key: string, q: TableQuery, now = new Date()): Promise<string[]> {
  if (!COLUMNS[tab].some((c) => c.key === key && c.filter)) return [];
  if (key === "validity") return [...VALIDITY];
  const rows = await DELEGATES[tab].findMany({ where: where(tab, q, istDay(now), key), distinct: [key], select: { [key]: true }, orderBy: { [key]: "asc" }, take: FACET_LIMIT });
  return rows.map((r) => r[key]).filter((v): v is string => typeof v === "string" && v !== "");
}

/** The four dashboard counts, counted in the DB. */
export async function loadCounts(now = new Date()): Promise<Counts> {
  const today = istDay(now);
  const [expired, renewalDue, applied, waitingOnPuja] = await Promise.all([
    prisma.utilityApproval.count({ where: validityWhere("Expired", today) }),
    prisma.utilityApproval.count({ where: validityWhere("Renewal due", today) }),
    prisma.utilityApproval.count({ where: { applicationStatus: "Applied - awaiting" } }),
    prisma.utilityFollowUp.count({ where: { status: "Waiting on Puja" } }),
  ]);
  return { expired, renewalDue, applied, waitingOnPuja };
}

/** Form values to DB values: only editable columns, each checked by its kind. Throws the first problem as text. */
function clean(tab: EditTab, input: RowInput, creating: boolean): Record<string, string | number | null> {
  const data: Record<string, string | number | null> = {};
  for (const c of COLUMNS[tab]) {
    if (!c.field || (!creating && !(c.key in input))) continue;
    const raw = input[c.key];
    const text = raw === null || raw === undefined ? "" : String(raw).trim();
    if (!text) {
      if (c.required) throw new Error(`${c.label} is required.`);
      data[c.key] = null;
    } else if (c.field === "number") {
      const n = Number(text.replace(/,/g, ""));
      if (!Number.isFinite(n)) throw new Error(`${c.label}: enter a number.`);
      data[c.key] = n;
    } else if (c.field === "date") {
      if (!isDay(text)) throw new Error(`${c.label}: pick a date.`);
      data[c.key] = text;
    } else if (c.field === "select") {
      if (!c.options?.includes(text)) throw new Error(`${c.label}: pick one of ${c.options?.join(", ")}.`);
      data[c.key] = text;
    } else {
      if (text.length > MAX_TEXT) throw new Error(`${c.label} is too long (max ${MAX_TEXT} characters).`);
      data[c.key] = text;
    }
  }
  return data;
}

/** The contract and drawing a project approval points at must exist. */
async function checkLinks(data: Record<string, string | number | null>): Promise<void> {
  if (typeof data.contractNo === "string") {
    const cr = await prisma.contractReview.findFirst({ where: { contractNo: { equals: data.contractNo, mode: "insensitive" } }, select: { contractNo: true } });
    if (!cr) throw new Error(`Contract ${data.contractNo} is not in Contract Review.`);
    data.contractNo = cr.contractNo.trim().toUpperCase();
  }
  if (typeof data.drawingNo === "string") {
    const dr = await prisma.contractDrawing.findFirst({ where: { drawingNo: { equals: data.drawingNo, mode: "insensitive" } }, select: { drawingNo: true } });
    if (!dr) throw new Error(`Drawing ${data.drawingNo} is not in Drawings.`);
    data.drawingNo = dr.drawingNo;
  }
}

/** The next serial of a new row: SL, #, or follow-up ID (F01, F02, ...). */
async function nextNumber(tab: EditTab): Promise<Record<string, string | number>> {
  if (tab === "master") return { sl: ((await prisma.utilityApproval.aggregate({ _max: { sl: true } }))._max.sl ?? 0) + 1 };
  if (tab === "projects") return { sl: ((await prisma.utilityProjectApproval.aggregate({ _max: { sl: true } }))._max.sl ?? 0) + 1 };
  if (tab === "puja") return { no: ((await prisma.utilityPujaAction.aggregate({ _max: { no: true } }))._max.no ?? 0) + 1 };
  const refs = await prisma.utilityFollowUp.findMany({ select: { ref: true } });
  const max = Math.max(0, ...refs.map((r) => Number(/^F(\d+)$/.exec(r.ref)?.[1] ?? 0)));
  return { ref: `F${String(max + 1).padStart(2, "0")}` };
}

/** Adds (`id` null) or updates one row. Every follow-up save also writes a history snapshot. */
export async function saveRow(tab: EditTab, id: string | null, input: RowInput, by: string): Promise<void> {
  const data = clean(tab, input, id === null);
  if (tab === "projects") await checkLinks(data);
  if (tab === "followups" && id === null && !data.dateRaised) data.dateRaised = istDay(new Date());
  const saved = id === null
    ? await DELEGATES[tab].create({ data: { ...data, ...(await nextNumber(tab)), updatedBy: by } })
    : await DELEGATES[tab].update({ where: { id }, data: { ...data, updatedBy: by } });
  if (tab !== "followups") return;
  const f = await prisma.utilityFollowUp.findUniqueOrThrow({ where: { id: saved.id } });
  await prisma.utilityFollowUpLog.create({ data: { followUpId: f.id, ref: f.ref, utilityCode: f.utilityCode, status: f.status, lastUpdate: f.lastUpdate, nextFollowUp: f.nextFollowUp, remarks: f.remarks, by } });
}

/** History log: of one follow-up, or (for an approval) of every follow-up on its utility code. Newest first. */
export async function loadHistory(tab: EditTab, id: string): Promise<HistoryEntry[]> {
  let w: object;
  if (tab === "followups") w = { followUpId: id };
  else if (tab === "master") {
    const a = await prisma.utilityApproval.findUnique({ where: { id }, select: { utilityCode: true } });
    if (!a) return [];
    w = { utilityCode: a.utilityCode };
  } else return [];
  const rows = await prisma.utilityFollowUpLog.findMany({ where: w, orderBy: { at: "desc" }, take: 100 });
  return rows.map((r) => ({ at: r.at.toISOString(), by: r.by, ref: r.ref, status: r.status, lastUpdate: r.lastUpdate, nextFollowUp: r.nextFollowUp, remarks: r.remarks }));
}
