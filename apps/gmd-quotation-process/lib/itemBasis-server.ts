import "server-only";
import { normalizeUtility } from "@gmd/contract-review/utility-master";
import { prisma } from "@/lib/prisma";
import { syncCrRates } from "@/lib/crRates-server";
import { applyDetailChanges, proposeBlankDetails } from "@/lib/detailsFill-server";
import { BASIS_RUN, BASIS_SHOWN, basisIsCurrent, basisReasons, decideBasis, type BasisRun, type PastSupply } from "@/lib/itemBasis";
import { maybeUpdateProductCostFromNewCode } from "@/lib/itemBomSync";
import { isEnquiryFrozen } from "@/lib/oneClickAccess";
import { docketFiles, readSpecFiles } from "@/lib/specRead-server";

const BY = "app: item basis";

/** Item codes supplied to this utility before, with their master attributes. */
async function pastSupply(utility: string | null): Promise<PastSupply[]> {
  const want = utility ? normalizeUtility(utility) : "";
  if (!want) return [];
  const groups = await prisma.supplyHistoryItem.groupBy({ by: ["utility", "erpItemCode"], where: { utility: { not: null }, erpItemCode: { not: null } }, _count: { _all: true } });
  const lines = new Map<string, number>();
  for (const g of groups) if (normalizeUtility(g.utility!) === want) lines.set(g.erpItemCode!, (lines.get(g.erpItemCode!) ?? 0) + g._count._all);
  if (!lines.size) return [];
  const codes = await prisma.gmdItemCode.findMany({ where: { itemCode: { in: [...lines.keys()] } }, select: { itemCode: true, itemType: true, moc: true, operation: true, size: true, pnGmd: true } });
  // A code can sit on two master rows: count its invoices once.
  return [...new Map(codes.map((c) => [c.itemCode, c])).values()].map((c) => ({ itemType: c.itemType, moc: c.moc, size: c.size, pn: c.pnGmd, operation: c.operation, lines: lines.get(c.itemCode)! }));
}

export async function lastBasisRun(enquiryId: string): Promise<BasisRun | null> {
  const row = await prisma.itemChangeLog.findFirst({ where: { itemId: enquiryId, field: BASIS_RUN }, orderBy: { createdAt: "desc" } });
  try { return row?.newValue ? (JSON.parse(row.newValue) as BasisRun) : null; } catch { return null; }
}

const running = new Map<string, Promise<BasisRun | null>>();

/**
 * Compulsory before any offer: details from the data sheet, else the standard, else past supply to the utility. Saves them
 * with the reason in each item's history. Runs again only when an item or a file was added. Null = nothing to decide
 * (no items, already sent, frozen). Throws when the files cannot be read at all, so nothing goes out unread.
 */
export function ensureItemBasis(enquiryId: string): Promise<BasisRun | null> {
  const now = running.get(enquiryId);
  if (now) return now;
  const p = run(enquiryId).finally(() => running.delete(enquiryId));
  running.set(enquiryId, p);
  return p;
}

async function run(enquiryId: string): Promise<BasisRun | null> {
  const load = () => prisma.enquiry.findUnique({
    where: { id: enquiryId },
    select: {
      docketNumber: true, utility: true, sourceThreadId: true, emailSentBy: true, apm: true, offerPdfGeneratedAt: true,
      attachments: { select: { name: true, url: true }, orderBy: { createdAt: "desc" } },
      items: { select: { id: true, itemName: true, itemType: true, moc: true, size: true, pnRating: true, operationType: true, parentItemId: true, productCost: true }, orderBy: { position: "asc" } },
    },
  });
  let e = await load();
  if (!e || e.emailSentBy || isEnquiryFrozen(e.apm, e.offerPdfGeneratedAt) || !e.items.length) return null;
  const files = await docketFiles(e);
  const own = e.items.filter((i) => !i.parentItemId).map((i) => i.id);
  const last = await lastBasisRun(enquiryId);
  if (basisIsCurrent(last, own, files.map((f) => f[0]))) return last;

  // The files are read before anything is saved: if that fails, the docket is untouched.
  const spec = await readSpecFiles(files, e.docketNumber);
  // Blanks come from the item name first: the data sheet is matched by valve, PN and size. Filled values are left alone here.
  const blanks = (await proposeBlankDetails(own)).filter((c) => !c.oldValue || c.oldValue === "-");
  if (blanks.length) { await applyDetailChanges(blanks); e = (await load())!; }

  const { changes, notes, basis } = decideBasis(e.items, spec.rules, await pastSupply(e.utility), e.utility);
  const before = new Map(e.items.map((i) => [i.id, i]));
  if (changes.length) await applyDetailChanges(changes);

  const items = await prisma.enquiryItem.findMany({ where: { enquiryId }, select: { id: true, productCost: true, erpItemCode: true } });
  for (const i of items) if (i.productCost === null && i.erpItemCode) await maybeUpdateProductCostFromNewCode(i.id, i.erpItemCode, null);
  // The cost typed or fetched for the old item is not touched, but it is pointed out until it changes.
  const after = new Map(items.map((i) => [i.id, i.productCost]));
  const oldCost = [...new Set(changes.map((c) => c.itemId))].flatMap((id) => {
    const was = before.get(id)?.productCost, is = after.get(id);
    return was != null && is != null && Number(was) === Number(is) ? [{ itemId: id, name: before.get(id)!.itemName, cost: String(Number(was)) }] : [];
  });

  const record: BasisRun = { items: own, files: files.map((f) => f[0]), read: spec.read, unread: spec.unread, notes, oldCost, changed: new Set(changes.map((c) => c.itemId)).size };
  await prisma.itemChangeLog.createMany({
    data: [
      ...changes.map((c) => ({ itemId: c.itemId, enquiryId, field: c.field, oldValue: c.oldValue || null, newValue: c.newValue, changedBy: `${BY} (${c.reason ?? c.source ?? ""})` })),
      ...[...basis].map(([itemId, b]) => ({ itemId, enquiryId, field: "basis", oldValue: null, newValue: `${b.basis}: ${b.why}`, changedBy: BY })),
      { itemId: enquiryId, enquiryId, field: BASIS_RUN, oldValue: null, newValue: JSON.stringify(record), changedBy: BY },
    ],
  });
  console.log(`[item-basis] ${e.docketNumber}: ${record.changed} item(s) changed, ${notes.length} note(s), read ${spec.read.length}/${files.length} file(s)`);
  return record;
}

/** Reasons a person has to look at this docket before its offer goes. Runs the step first when it is due. */
export async function basisHolds(enquiryId: string): Promise<string[]> {
  const rec = await ensureItemBasis(enquiryId);
  if (!rec) return [];
  return basisReasons(rec, await prisma.enquiryItem.findMany({ where: { enquiryId }, select: { id: true, productCost: true } }));
}

/**
 * The Send button and Generate PDF: stop once for each run that changed items or left something to decide, also one that ran
 * in the background, and say what; the next press goes through. Null = go ahead. A long first run is finished in the background.
 */
export async function basisStop(enquiryId: string): Promise<string | null> {
  await syncCrRates({ enquiryId }); // the CR rate is there before every quotation
  const WAIT = Symbol();
  const rec = await Promise.race([ensureItemBasis(enquiryId), new Promise<typeof WAIT>((r) => setTimeout(() => r(WAIT), 70_000))]);
  if (rec === WAIT) return "Not sent yet. The data sheet is still being read. Press Send again in two minutes.";
  if (!rec) return null;
  const last = await prisma.itemChangeLog.findFirst({ where: { itemId: enquiryId, field: { in: [BASIS_RUN, BASIS_SHOWN] } }, orderBy: { createdAt: "desc" }, select: { field: true } });
  if (last?.field === BASIS_SHOWN) return null;
  const reasons = await basisHolds(enquiryId);
  if (!rec.changed && !reasons.length) return null;
  await prisma.itemChangeLog.create({ data: { itemId: enquiryId, enquiryId, field: BASIS_SHOWN, newValue: String(reasons.length), changedBy: BY } });
  return `Not sent yet. ${rec.changed ? `${rec.changed} item(s) were corrected as per the data sheet / standard / past supply (see each item's history). ` : ""}${reasons.slice(0, 6).join(" ")} Check the rates, then press Send again.`;
}

/** After a docket, item or file is added: done in the background, the user does not wait. Never throws. */
export async function basisInBackground(enquiryId: string): Promise<void> {
  const job = () => ensureItemBasis(enquiryId).then(() => undefined, (e) => console.warn(`[item-basis] ${enquiryId}:`, e instanceof Error ? e.message : e));
  const { after } = await import("next/server");
  try { after(job); } catch { void job(); } // after() throws outside a request (jobs, scripts)
}

const START = new Date("2026-12-17T00:00:00+05:30");
const PER_RUN = 15;
/** Hourly: new dockets whose items have not been through the step yet (mail dockets, Excel imports). Never throws. */
export async function runItemBasis(): Promise<{ done: number; failed: string[] }> {
  const out = { done: 0, failed: [] as string[] };
  try {
    const open = await prisma.enquiry.findMany({ where: { createdAt: { gte: START }, emailSentBy: null, items: { some: {} } }, select: { id: true, docketNumber: true }, orderBy: { createdAt: "desc" } });
    const seen = new Set((await prisma.itemChangeLog.findMany({ where: { itemId: { in: open.map((e) => e.id) }, field: BASIS_RUN }, select: { itemId: true } })).map((r) => r.itemId));
    for (const e of open.filter((x) => !seen.has(x.id)).slice(0, PER_RUN)) {
      try { await ensureItemBasis(e.id); out.done++; } catch (err) { out.failed.push(`${e.docketNumber}: ${err instanceof Error ? err.message : err}`); }
    }
  } catch (err) { console.error("[item-basis] run failed:", err); out.failed.push(err instanceof Error ? err.message : String(err)); }
  if (out.failed.length) console.warn(`[item-basis] ${JSON.stringify(out)}`);
  return out;
}
