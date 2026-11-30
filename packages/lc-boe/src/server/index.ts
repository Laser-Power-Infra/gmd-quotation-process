import "server-only";
import { Prisma, prisma } from "@gmd/db-quotation";
import { prisma as tenderPrisma } from "@gmd/db-tender";
import type { TableQuery } from "@gmd/ui/components/data-table/types";
import type { TabKey } from "../columns";
import { diffFields, normaliseBoe, normaliseLc, suggestsLc, type BoeInput, type BoeLink, type LcInput, type Result } from "../logic";
import type { BoeDetail, ClientOption, InvoiceOption, LcBoePageData, LcOption } from "../types";
import { listFacet, listPage, normName, todayOf, type LcBoeContext } from "./query";

export { normName, todayOf };

const sql = Prisma.sql;
const iso = (s: string | null) => (s ? new Date(`${s}T00:00:00Z`) : null);

/** Names of clients whose Contracts (tender DB) payment terms / LC ref point at an LC. Only a suggestion; a user confirms it. */
export async function suggestedLcNames(): Promise<string[]> {
  const rows = await tenderPrisma.contractReview.findMany({
    where: { OR: [{ paymentTerms: { contains: "LC", mode: "insensitive" } }, { paymentTerms: { contains: "credit", mode: "insensitive" } }, { lcRtgsRefNo: { contains: "LC", mode: "insensitive" } }] },
    select: { partyNameDump: true, paymentTerms: true, lcRtgsRefNo: true },
    distinct: ["partyNameDump", "paymentTerms", "lcRtgsRefNo"],
  });
  return [...new Set(rows.filter((r) => r.partyNameDump && suggestsLc(r.paymentTerms, r.lcRtgsRefNo)).map((r) => normName(r.partyNameDump)))];
}

// The tender DB is only needed for the clients tab.
const context = async (tab: TabKey): Promise<LcBoeContext> => ({ today: todayOf(new Date()), lcNames: tab === "clients" ? await suggestedLcNames() : [] });

export async function loadPage(tab: TabKey, query: TableQuery): Promise<LcBoePageData> {
  return listPage(tab, query, await context(tab));
}
export async function loadFacet(tab: TabKey, field: string, query: TableQuery) {
  return listFacet(tab, field, query, await context(tab));
}

export const loadLcOptions = () => prisma.$queryRaw<LcOption[]>`SELECT id, "lcNo", "accCode", coalesce("accName", "accCode") AS "accName" FROM "LcRegister" ORDER BY "accName", "lcNo"`;

/** Ledger accounts for the client picker, filtered by what is typed. */
export const loadClientOptions = (search: string) =>
  prisma.$queryRaw<ClientOption[]>`SELECT "accCode", coalesce(max("accName"), "accCode") AS "accName" FROM "Debtor"
    WHERE "accName" ILIKE ${`%${search.trim().replace(/([\\%_])/g, "\\$1")}%`} OR "accCode" ILIKE ${`%${search.trim().replace(/([\\%_])/g, "\\$1")}%`}
    GROUP BY "accCode" ORDER BY 2 LIMIT 30`;

/** Open invoices of a client, to pick from in the BOE form. */
export const loadInvoiceOptions = (accCode: string) =>
  prisma.$queryRaw<InvoiceOption[]>`SELECT "vrNo" AS "invoiceNo", sum(coalesce("unAllocDr", 0) - coalesce("unAllocCr", 0))::float8 AS balance FROM "Debtor"
    WHERE "accCode" = ${accCode} AND "vrNo" IS NOT NULL GROUP BY 1 HAVING sum(coalesce("unAllocDr", 0) - coalesce("unAllocCr", 0)) > 0 ORDER BY 1 LIMIT 500`;

export async function loadBoeInvoices(boeId: string): Promise<BoeDetail> {
  const lines = await prisma.boeInvoice.findMany({ where: { boeId }, orderBy: { invoiceNo: "asc" } });
  return { id: boeId, invoices: lines.map((l) => ({ invoiceNo: l.invoiceNo, amount: Number(l.amount) })) };
}

type Saved = Result<null>;
const fail = (e: unknown, what: string): Saved => ({ ok: false, error: e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" ? `${what} already exists.` : `Could not save the ${what}.` });
const LOG_LC = ["accCode", "lcNo", "issuingBank", "lcDate", "lcAmount", "expiryDate", "amendmentNo", "amendmentDate", "amendedAmount", "contractNos"] as const;

/** Adds or edits an LC and logs every changed field with the user, in one transaction. */
export async function saveLc(input: LcInput, userId: string | null): Promise<Saved> {
  const r = normaliseLc(input);
  if (!r.ok) return r;
  const { lcDate, expiryDate, amendmentDate, ...rest } = r.data;
  const data = { ...rest, lcDate: iso(lcDate), expiryDate: iso(expiryDate), amendmentDate: iso(amendmentDate), updatedById: userId };
  try {
    await prisma.$transaction(async (tx) => {
      const old = input.id ? await tx.lcRegister.findUnique({ where: { id: input.id } }) : null;
      if (input.id && !old) throw new Error("LC not found");
      const shown = (o: typeof old | typeof data) => o && Object.fromEntries(LOG_LC.map((k) => [k, o[k] instanceof Date ? (o[k] as Date).toISOString().slice(0, 10) : o[k] == null ? null : String(o[k])]));
      const changes = diffFields(shown(old), shown(data)!);
      if (old && !changes.length) return;
      const saved = old ? await tx.lcRegister.update({ where: { id: old.id }, data }) : await tx.lcRegister.create({ data });
      await tx.lcBoeLog.createMany({ data: changes.map((c) => ({ ...c, entity: "LC", recordId: saved.id, changedById: userId })) });
    });
    return { ok: true, data: null };
  } catch (e) {
    console.error("saveLc", e);
    return fail(e, "LC no.");
  }
}

const LOG_BOE = ["boeNo", "boeDate", "lcId", "boeAmount", "courierDocketNo", "acceptanceDate", "dueDate", "realisationDate", "amountRealised", "interestDeducted", "netCredited", "remarks", "invoices"] as const;

/** Adds or edits a BOE with its invoice lines and logs every changed field with the user, in one transaction. */
export async function saveBoe(input: BoeInput, userId: string | null): Promise<Saved> {
  const r = normaliseBoe(input);
  if (!r.ok) return r;
  const { invoices, boeDate, acceptanceDate, dueDate, realisationDate, ...rest } = r.data;
  const data = { ...rest, boeDate: iso(boeDate)!, acceptanceDate: iso(acceptanceDate), dueDate: iso(dueDate), realisationDate: iso(realisationDate), updatedById: userId };
  const linesText = (l: { invoiceNo: string; amount: number | Prisma.Decimal }[]) => l.map((x) => `${x.invoiceNo}=${Number(x.amount)}`).sort().join("; ");
  try {
    await prisma.$transaction(async (tx) => {
      const old = input.id ? await tx.boe.findUnique({ where: { id: input.id }, include: { invoices: true } }) : null;
      if (input.id && !old) throw new Error("BOE not found");
      const shown = (o: Record<string, unknown>, lines: string) => ({ ...Object.fromEntries(LOG_BOE.map((k) => [k, o[k] instanceof Date ? (o[k] as Date).toISOString().slice(0, 10) : o[k] == null ? null : String(o[k])])), invoices: lines });
      const changes = diffFields(old && shown(old, linesText(old.invoices)), shown(data, linesText(invoices)));
      if (old && !changes.length) return;
      const saved = old ? await tx.boe.update({ where: { id: old.id }, data }) : await tx.boe.create({ data });
      await tx.boeInvoice.deleteMany({ where: { boeId: saved.id } });
      await tx.boeInvoice.createMany({ data: invoices.map((l) => ({ ...l, boeId: saved.id })) });
      await tx.lcBoeLog.createMany({ data: changes.map((c) => ({ ...c, entity: "BOE", recordId: saved.id, changedById: userId })) });
    });
    return { ok: true, data: null };
  } catch (e) {
    console.error("saveBoe", e);
    return fail(e, "BOE no.");
  }
}

/** Records the user's confirmation that a client pays against an LC (or does not), with the log row. */
export async function setClientFlag(accCode: string, accName: string, lcApplicable: boolean, userId: string | null): Promise<Saved> {
  if (!accCode.trim()) return { ok: false, error: "Pick the client." };
  try {
    await prisma.$transaction(async (tx) => {
      const old = await tx.clientLcFlag.findUnique({ where: { accCode } });
      if (old?.lcApplicable === lcApplicable) return;
      const saved = await tx.clientLcFlag.upsert({ where: { accCode }, create: { accCode, accName, lcApplicable, confirmedById: userId }, update: { accName, lcApplicable, confirmedById: userId, confirmedAt: new Date() } });
      await tx.lcBoeLog.create({ data: { entity: "CLIENT", recordId: saved.id, field: "lcApplicable", oldValue: old ? String(old.lcApplicable) : null, newValue: String(lcApplicable), changedById: userId } });
    });
    return { ok: true, data: null };
  } catch (e) {
    console.error("setClientFlag", e);
    return { ok: false, error: "Could not save the LC flag." };
  }
}

/**
 * Open-bills columns: null when the client is not confirmed LC-applicable, else the BOE linked to each invoice
 * (key = vrNo normalised as normName). Invoices missing from the map have no BOE yet.
 */
export async function lcLinksFor(accCode: string, vrNos: string[]): Promise<Map<string, BoeLink> | null> {
  const flag = await prisma.clientLcFlag.findUnique({ where: { accCode }, select: { lcApplicable: true } });
  if (!flag?.lcApplicable) return null;
  const keys = [...new Set(vrNos.map(normName).filter(Boolean))];
  const out = new Map<string, BoeLink>();
  if (!keys.length) return out;
  const rows = await prisma.$queryRaw<{ k: string; lcNo: string; boeNo: string; boeDate: string; statuses: string; realisationDate: string | null; interest: number | null }[]>(sql`
    SELECT upper(btrim(regexp_replace(bi."invoiceNo", '[[:space:]]+', ' ', 'g'))) AS k, string_agg(DISTINCT l."lcNo", ', ') AS "lcNo",
      string_agg(b."boeNo", ', ' ORDER BY b."boeDate") AS "boeNo", to_char(min(b."boeDate"), 'YYYY-MM-DD') AS "boeDate",
      string_agg(DISTINCT CASE WHEN b."realisationDate" IS NOT NULL THEN 'Realised' WHEN b."acceptanceDate" IS NOT NULL THEN 'Accepted' ELSE 'Lodged' END, ' / ') AS statuses,
      to_char(max(b."realisationDate"), 'YYYY-MM-DD') AS "realisationDate", sum(b."interestDeducted")::float8 AS interest
    FROM "BoeInvoice" bi JOIN "Boe" b ON b.id = bi."boeId" JOIN "LcRegister" l ON l.id = b."lcId"
    WHERE l."accCode" = ${accCode} AND upper(btrim(regexp_replace(bi."invoiceNo", '[[:space:]]+', ' ', 'g'))) IN (${Prisma.join(keys)})
    GROUP BY 1`);
  for (const r of rows) out.set(r.k, { lcNo: r.lcNo, boeNo: r.boeNo, boeDate: r.boeDate, boeStatus: r.statuses, realisationDate: r.realisationDate, interestDeducted: r.interest });
  return out;
}
