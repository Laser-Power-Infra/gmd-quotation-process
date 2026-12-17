import "server-only";
import { prisma } from "@/lib/prisma";
import { MAX_PER_RUN, planAutoQuote, saysDoNotQuote, tooLowVsContract, type AutoPlan } from "@/lib/autoQuote";
import { NOT_SENT_CLOSURE_STATUS, SENT_CLOSURE_STATUS } from "@/lib/closureStatus";
import { basisHolds, lastBasisRun } from "@/lib/itemBasis-server";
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

export interface AutoQuoteRow extends AutoPlan { enquiryId: string; docketNumber: string; partyName: string; createdAt: string; totalItems: number; value: number }

/** Dockets never sent, created on or after `from`. One without its enquiry mail thread is held in the plan, not hidden. */
async function candidates(from: Date, only?: string) {
  return prisma.enquiry.findMany({
    where: {
      createdAt: { gte: from }, emailSentBy: null, ...(only ? { id: only } : {}),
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
export async function loadAutoQuotePlan(from: Date, now = new Date(), only?: string): Promise<AutoQuoteRow[]> {
  const dockets = await candidates(from, only);
  if (!dockets.length) return [];
  const blockers = await loadValidationBlockers({ enquiryId: { in: dockets.map((d) => d.id) } });
  const num = (v: unknown) => { const n = parseFloat(String(v ?? "").replace(/[^0-9.-]/g, "")); return Number.isFinite(n) ? n : null; };
  const out: AutoQuoteRow[] = [];
  const cfg = await loadWaSettings();
  const on = Date.parse(cfg["wa:quoteSince"]);
  const since = cfg["wa:quoteLive"] === "true" && Number.isFinite(on) ? on : null;
  for (const d of dockets) {
    const holds: string[] = [];
    const to = (d.senderEmail ?? "").trim();
    if (!to || isBlockedPartyEmail(to)) holds.push("no client email");
    const linked = await findLatestLinkedThread(d.docketNumber);
    if (!linked) { if (to) holds.push("enquiry mail thread not found"); }
    const threadIds = [d.sourceThreadId, linked?.threadId].filter((v): v is string => !!v);
    const mails = threadIds.length ? await prisma.docketQuotationThread.findMany({ where: { threadId: { in: threadIds } }, select: { body: true, bodyPreview: true } }) : [];
    if (mails.some((m) => saysDoNotQuote(m.body) || saysDoNotQuote(m.bodyPreview))) holds.push("the mail says not to quote");
    const terms = missingValidationTerms(d);
    if (terms.length) holds.push(`${terms.join(", ")} blank`);
    if (d.apm === "Yes") holds.push("APM docket");
    const warnings = evaluateCostWarnings(d.items.map((i) => ({
      ...i, productCost: num(i.productCost),
      cfSetBreakdown: i.cfSetBreakdown as { missing?: string[] } | null, actuatorBreakdown: i.actuatorBreakdown as { pending?: string[] } | null,
    })));
    const plan = planAutoQuote({
      createdAt: d.createdAt, holds, pending: since === null || d.createdAt.getTime() < since,
      items: d.items.map((i) => ({
        id: i.id, name: [i.itemName, i.size && !i.itemName.includes(i.size) ? i.size : ""].filter(Boolean).join(" "), quantity: Number(i.quantity) || 0,
        cost: num(i.cost), quotedRate: num(i.quotedRate), validation: i.validation,
        blockers: blockers.get(i.id)?.reasons ?? [], warnings: [...(warnings.get(i.id) ?? []), ...[tooLowVsContract(num(i.quotedRate), num(i.contractReviewRate))].filter((x): x is string => !!x)],
      })),
    }, now);
    const value = d.items.filter((i) => plan.sendIds.includes(i.id)).reduce((n, i) => n + (Number(i.quantity) || 0) * (num(i.quotedRate) ?? 0), 0);
    out.push({ ...plan, enquiryId: d.id, docketNumber: d.docketNumber, partyName: d.partyName, createdAt: d.createdAt.toISOString(), totalItems: d.items.length, value: Math.round(value) });
  }
  return out;
}

/** From the chosen day (pending dockets included), else from the switch. While it is off: what the page previews, the last 3 days. */
export async function autoQuoteFrom(): Promise<{ live: boolean; from: Date }> {
  const cfg = await loadWaSettings();
  const since = Date.parse(cfg["wa:quoteSince"]);
  const live = cfg["wa:quoteLive"] === "true" && Number.isFinite(since);
  const chosen = Date.parse(`${cfg["wa:quoteFrom"]}T00:00:00+05:30`);
  return { live, from: Number.isFinite(chosen) ? new Date(chosen) : live ? new Date(since) : new Date(Date.now() - 3 * DAY_MS) };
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
      if (out.sent.length >= MAX_PER_RUN) break; // the rest in the next run
      // Data sheet, standard, past supply: read and decided before anything goes. A docket it changed is planned again next hour.
      const had = await lastBasisRun(row.enquiryId);
      let holds: string[];
      try { holds = await basisHolds(row.enquiryId); } catch (e) { holds = [e instanceof Error ? e.message : String(e)]; }
      if (holds.length || (!had && (await lastBasisRun(row.enquiryId))?.changed)) { out.held.push(row.docketNumber); continue; }
      // Steps above can re-price a line: send only what still passes.
      const fresh = (await loadAutoQuotePlan(from, now, row.enquiryId))[0];
      if (fresh?.action !== "SEND") { out.held.push(row.docketNumber); continue; }
      const error = await sendOne(fresh);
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
