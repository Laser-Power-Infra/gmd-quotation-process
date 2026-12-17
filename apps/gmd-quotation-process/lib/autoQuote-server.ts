import "server-only";
import { prisma } from "@/lib/prisma";
import { planAutoQuote, type AutoPlan } from "@/lib/autoQuote";
import { NOT_SENT_CLOSURE_STATUS, SENT_CLOSURE_STATUS } from "@/lib/closureStatus";
import { missingValidationTerms } from "@/lib/commercialTerms";
import { evaluateCostWarnings } from "@/lib/costSanity";
import { sendDocketEmail } from "@/lib/docketEmailSend";
import { findLatestLinkedThread } from "@/lib/docketThreadResolver";
import { isBlockedPartyEmail } from "@/lib/enquiryEmailParty";
import { maybeUpdateProductCostFromNewCode } from "@/lib/itemBomSync";
import { logItemChanges } from "@/lib/itemChangeLog";
import { loadValidationBlockers } from "@/lib/validationBlockersLoad";
import { inOfficeHours } from "@/lib/waMessages";
import { loadWaSettings } from "@/lib/waMessages-server";

const BY = "auto-quotation";
const DAY_MS = 86_400_000;

export interface AutoQuoteRow extends AutoPlan { enquiryId: string; docketNumber: string; partyName: string; createdAt: string; totalItems: number }

/** Dockets made from an enquiry mail, never sent, created on or after `from`. */
async function candidates(from: Date) {
  return prisma.enquiry.findMany({
    where: {
      createdAt: { gte: from }, emailSentBy: null, sourceThreadId: { not: null },
      AND: [
        { OR: [{ closureStatus: null }, { closureStatus: { notIn: [SENT_CLOSURE_STATUS, NOT_SENT_CLOSURE_STATUS] } }] },
        { OR: [{ duplicate: null }, { duplicate: { not: "Yes" } }] },
      ],
    },
    include: { items: { orderBy: { position: "asc" } } },
    orderBy: { createdAt: "asc" },
  });
}

/** What the next run would do with each docket. Read only. */
export async function loadAutoQuotePlan(from: Date, now = new Date()): Promise<AutoQuoteRow[]> {
  const dockets = await candidates(from);
  if (!dockets.length) return [];
  const blockers = await loadValidationBlockers({ enquiryId: { in: dockets.map((d) => d.id) } });
  const num = (v: unknown) => { const n = parseFloat(String(v ?? "").replace(/[^0-9.-]/g, "")); return Number.isFinite(n) ? n : null; };
  const out: AutoQuoteRow[] = [];
  for (const d of dockets) {
    const holds: string[] = [];
    const to = (d.senderEmail ?? "").trim();
    if (!to || isBlockedPartyEmail(to)) holds.push("no client email");
    else if (!(await findLatestLinkedThread(d.docketNumber))) holds.push("enquiry mail thread not found");
    const terms = missingValidationTerms(d);
    if (terms.length) holds.push(`${terms.join(", ")} blank`);
    if (d.apm === "Yes") holds.push("APM docket");
    const warnings = evaluateCostWarnings(d.items.map((i) => ({
      ...i, productCost: num(i.productCost),
      cfSetBreakdown: i.cfSetBreakdown as { missing?: string[] } | null, actuatorBreakdown: i.actuatorBreakdown as { pending?: string[] } | null,
    })));
    const plan = planAutoQuote({
      createdAt: d.createdAt, holds,
      items: d.items.map((i) => ({
        id: i.id, name: [i.itemName, i.size && !i.itemName.includes(i.size) ? i.size : ""].filter(Boolean).join(" "), quantity: Number(i.quantity) || 0,
        cost: num(i.cost), quotedRate: num(i.quotedRate), validation: i.validation,
        blockers: blockers.get(i.id)?.reasons ?? [], warnings: warnings.get(i.id) ?? [],
      })),
    }, now);
    out.push({ ...plan, enquiryId: d.id, docketNumber: d.docketNumber, partyName: d.partyName, createdAt: d.createdAt.toISOString(), totalItems: d.items.length });
  }
  return out;
}

/** What the WhatsApp page previews while the switch is off: the last 3 days. */
export async function autoQuoteFrom(): Promise<{ live: boolean; from: Date }> {
  const cfg = await loadWaSettings();
  const since = Date.parse(cfg["wa:quoteSince"]);
  const live = cfg["wa:quoteLive"] === "true" && Number.isFinite(since);
  return { live, from: live ? new Date(since) : new Date(Date.now() - 3 * DAY_MS) };
}

async function sendOne(row: AutoQuoteRow): Promise<string | null> {
  const items = await prisma.enquiryItem.findMany({ where: { id: { in: row.sendIds } }, select: { id: true, validation: true } });
  await prisma.enquiryItem.updateMany({ where: { id: { in: row.sendIds } }, data: { validation: "Yes" } });
  await logItemChanges(items.map((i) => ({ itemId: i.id, enquiryId: row.enquiryId, field: "validation", oldValue: i.validation, newValue: "Yes" })), BY);
  await prisma.enquiry.update({ where: { id: row.enquiryId }, data: { emailApproved: true } });
  let error: string | null;
  try {
    const res = await sendDocketEmail(row.enquiryId, { userId: BY, itemIds: row.sendIds, leftOut: row.leftOut });
    error = res.success ? null : (res.error ?? "not sent");
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  // Not sent: take the approval tick back, unless the mail did go and only a later step failed.
  if (error) await prisma.enquiry.updateMany({ where: { id: row.enquiryId, emailSentBy: null }, data: { emailApproved: false } });
  return error;
}

/** Hourly. Off unless switched on in /whatsapp; only dockets created after the switch. Never throws. */
export async function runAutoQuotes(now = new Date()): Promise<{ live: boolean; sent: string[]; held: string[]; failed: string[] }> {
  const out = { live: false, sent: [] as string[], held: [] as string[], failed: [] as string[] };
  try {
    const { live, from } = await autoQuoteFrom();
    out.live = live;
    if (!live || !inOfficeHours(now)) return out;
    // A BOM approved or a rate filled since the last run: cost the blank lines first.
    for (const d of await candidates(from)) {
      for (const i of d.items) if (i.productCost === null && i.erpItemCode) await maybeUpdateProductCostFromNewCode(i.id, i.erpItemCode, null);
    }
    for (const row of await loadAutoQuotePlan(from, now)) {
      if (row.action === "HOLD") out.held.push(row.docketNumber);
      if (row.action !== "SEND") continue;
      const error = await sendOne(row);
      if (error) { out.failed.push(`${row.docketNumber}: ${error}`); console.error(`[auto-quote] ${row.docketNumber}: ${error}`); }
      else out.sent.push(row.docketNumber);
    }
  } catch (err) {
    console.error("[auto-quote] run failed:", err);
    out.failed.push(err instanceof Error ? err.message : String(err));
  }
  console.log(`[auto-quote] ${JSON.stringify(out)}`);
  return out;
}
