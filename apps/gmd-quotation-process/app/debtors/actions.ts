"use server";

import { contextFor, getDebtorSummary, listDebtorFacet, listDebtorPage } from "@gmd/debtors/server";
import { FOLLOW_UP_FIELDS } from "@gmd/debtors/columns";
import type { ActionResult, Bucket, DebtorBill, DebtorPartyRow, DebtorQuery, FollowUpHistoryRow } from "@gmd/debtors/types";
import type { TableQuery } from "@gmd/ui/components/data-table/types";
import { requireAccess } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { loadBillInfo, loadMsmeSettings } from "@/lib/debtors-server";
import { bucketOf, daysOverdue, outstanding } from "@/lib/debtorsAgeing";
import { billInfoFor, creditNoteRefOf, creditNotesByBill } from "@/lib/debtorJoins";
import { getLedgerFollowUpHistoryAction, saveLedgerFollowUpAction } from "@/app/actions/ledgerFollowUp";
import { saveLegalCaseAction } from "@/app/actions/partyLegalCase";
import { LEGAL_FIELDS, type LegalCaseView } from "@/lib/legalStatus";
import { isInvoiceUnderLitigation, vrKey } from "@/lib/legalCase";
import { lcLinksFor, normName } from "@gmd/lc-boe/server";
import { lcBillView } from "@gmd/lc-boe/logic";

// Debtors page actions. Every one checks access; the SQL lives in @gmd/debtors.

async function guarded<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    await requireAccess();
    return { success: true, data: await fn() };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

const context = async () => contextFor(new Date(), await loadMsmeSettings());

export async function loadPage(query: TableQuery) {
  return guarded(async () => listDebtorPage(query as DebtorQuery, await context()));
}

export async function loadFacet(field: string, query: TableQuery) {
  return guarded(async () => listDebtorFacet(field, query as DebtorQuery, await context()));
}

export async function loadSummary() {
  return guarded(async () => getDebtorSummary(await context()));
}

const DOC_LINKS = [["orderCopy", "Order copy"], ["invoice", "Invoice"], ["inspectionReport", "Inspection"], ["driveLink", "Drive"]] as const;
const iso = (d: Date | null) => d?.toISOString() ?? null;
const num = (d: { toString(): string } | null) => (d === null ? null : Number(d.toString()));

/** One party's open bills (and credits), oldest overdue first, with order / PO / documents and credit-note links. */
export async function loadBills(accCode: string, bucket: Bucket | null) {
  return guarded<DebtorBill[]>(async () => {
    const today = new Date();
    const rows = (await prisma.debtor.findMany({
      where: { accCode },
      select: { id: true, tCode: true, vrNo: true, vrDate: true, dueDate: true, particular: true, drAmt: true, drAllocAmt: true, unAllocDr: true, unAllocCr: true },
    })).map((r) => ({ ...r, vrDate: iso(r.vrDate), dueDate: iso(r.dueDate), drAmt: num(r.drAmt), drAllocAmt: num(r.drAllocAmt), unAllocDr: num(r.unAllocDr), unAllocCr: num(r.unAllocCr) }));
    const info = await loadBillInfo(rows);
    const legal = await prisma.partyLegalCase.findUnique({ where: { ledger_accCode: { ledger: "debtor", accCode } }, select: { status: true, id: true } });
    const covered = legal ? new Set((await prisma.partyLegalCaseInvoice.findMany({ where: { caseId: legal.id }, select: { vrNo: true } })).map((i) => vrKey(i.vrNo))) : undefined;
    const credits = creditNotesByBill(rows);
    const lcLinks = await lcLinksFor(accCode, rows.map((r) => r.vrNo ?? ""));
    return rows
      .map((r) => ({ r, bal: outstanding(r), days: daysOverdue(r.dueDate, today) }))
      .filter((b) => b.bal !== 0 && (!bucket || (b.bal > 0 && bucketOf(b.days) === bucket)))
      .sort((a, b) => (b.days ?? -1e9) - (a.days ?? -1e9))
      .map(({ r, bal, days }) => {
        const i = billInfoFor(info, r.vrNo);
        const ref = creditNoteRefOf(r.particular, r.tCode);
        return {
          id: r.id,
          vrNo: r.vrNo,
          vrDate: r.vrDate,
          dueDate: r.dueDate,
          orderNo: i?.orderNo ?? null, // no MC (opening balance, journal, TDS, credit note) shows "-"
          contractNo: i?.contracts.map((c) => c.no).join(", ") || null,
          contractDate: i?.contracts.map((c) => c.date ?? "-").join(", ") || null,
          poRef: i?.poRef ?? null,
          poDate: i?.contracts.map((c) => c.poDate ?? "-").join(", ") || null,
          poMismatch: i?.poMismatch ?? false,
          items: i?.items ?? null,
          drAmt: r.drAmt,
          drAllocAmt: r.drAllocAmt,
          bal,
          days,
          // Credit shown against its bill ("SR26Y-00009") and on the credit row itself ("Against GD26Y-00139").
          creditNote: ref ? `Against ${ref}` : (credits.get((r.vrNo ?? "").replace(/\s+/g, " ").trim().toUpperCase())?.join(", ") ?? ""),
          litigation: !!legal && bal > 0 && isInvoiceUnderLitigation(legal.status, covered, r.vrNo),
          links: DOC_LINKS.flatMap(([k, label]) => (i?.[k] ? [{ label, value: i[k]! }] : [])),
          lc: lcLinks && lcBillView(bal, lcLinks.get(normName(r.vrNo))),
        };
      });
  });
}

export async function loadHistory(accCode: string) {
  return guarded<FollowUpHistoryRow[]>(() => getLedgerFollowUpHistoryAction("debtor", accCode));
}

/** One edited cell: the whole party-level follow-up / legal record is re-sent, as the save actions upsert it. */
export async function saveField(row: DebtorPartyRow, field: string, value: string): Promise<ActionResult<null>> {
  const v = value.trim() || null;
  const rec = row as unknown as Record<string, string | null>;
  if (FOLLOW_UP_FIELDS.includes(field)) {
    const follow = Object.fromEntries(FOLLOW_UP_FIELDS.map((k) => [k, k === field ? v : rec[k]]));
    const res = await saveLedgerFollowUpAction({ ledger: "debtor", accCode: row.accCode, ...follow });
    return res.success ? { success: true, data: null } : { success: false, error: res.error ?? "Could not save the follow-up." };
  }
  const legalKey = field === "legalStatus" ? "status" : field;
  if ((LEGAL_FIELDS as readonly string[]).includes(legalKey)) {
    const legal = Object.fromEntries(LEGAL_FIELDS.map((k) => [k, k === legalKey ? v : rec[k === "status" ? "legalStatus" : k]])) as Partial<LegalCaseView>;
    const res = await saveLegalCaseAction({ ledger: "debtor", accCode: row.accCode, ...legal });
    return res.success ? { success: true, data: null } : { success: false, error: res.error ?? "Could not save the legal details." };
  }
  return { success: false, error: "This column cannot be edited." };
}
