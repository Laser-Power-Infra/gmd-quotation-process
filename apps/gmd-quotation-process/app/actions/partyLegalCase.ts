"use server";
import { requireAccess } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { diffLegalCase, legalCaseToView, normaliseLegalCase } from "@/lib/legalStatus";
import type { LegalCaseInput, LegalCaseView } from "@/lib/legalStatus";
import { normaliseCaseInvoices, normaliseTrailEntry } from "@/lib/legalCase";
import type { TrailInput } from "@/lib/legalCase";

/**
 * Upserts a party's legal case and logs every changed field with the user, in one transaction.
 * shortcut: gated on requireAccess() (admin/developer on a restricted deployment) because there is no Legal role, a `legal` role is the upgrade.
 */
export async function saveLegalCaseAction(input: LegalCaseInput): Promise<{ success: boolean; error?: string }> {
  await requireAccess();
  const r = normaliseLegalCase(input);
  if ("error" in r) return { success: false, error: r.error };
  try {
    let userId: string | null = null;
    try {
      const { auth } = await import("@/auth");
      userId = (await auth())?.user?.id ?? null;
    } catch {
      // open local deployment may have no session; the edit is still valid
    }
    const { ledger, accCode, ...fields } = r.data;
    await prisma.$transaction(async (tx) => {
      const existing = await tx.partyLegalCase.findUnique({ where: { ledger_accCode: { ledger, accCode } } });
      const changes = diffLegalCase(existing ? legalCaseToView(existing) : null, legalCaseToView(fields));
      if (changes.length === 0) return;
      const saved = await tx.partyLegalCase.upsert({
        where: { ledger_accCode: { ledger, accCode } },
        create: { ledger, accCode, ...fields, updatedById: userId },
        update: { ...fields, updatedById: userId },
      });
      await tx.partyLegalCaseLog.createMany({ data: changes.map((c) => ({ ...c, caseId: saved.id, changedById: userId })) });
    });
    return { success: true };
  } catch (e) {
    console.error("saveLegalCaseAction", e);
    return { success: false, error: "Could not save the legal details." };
  }
}

async function currentUserId(): Promise<string | null> {
  try {
    const { auth } = await import("@/auth");
    return (await auth())?.user?.id ?? null;
  } catch {
    return null; // open local deployment may have no session
  }
}

export type LegalCaseDetail = {
  caseId: string | null;
  case: LegalCaseView | null;
  invoices: { vrNo: string; principalClaimed: string }[];
  trail: { id: string; at: string; type: string | null; note: string | null; link: string | null; by: string | null }[];
};

/** One party's case, covered invoices and trail (hand entries and field changes together, newest first). */
export async function getLegalCaseDetailAction(accCode: string): Promise<LegalCaseDetail> {
  await requireAccess();
  const c = await prisma.partyLegalCase.findUnique({ where: { ledger_accCode: { ledger: "debtor", accCode } } });
  if (!c) return { caseId: null, case: null, invoices: [], trail: [] };
  const [invoices, log] = await Promise.all([
    prisma.partyLegalCaseInvoice.findMany({ where: { caseId: c.id }, orderBy: { vrNo: "asc" } }),
    prisma.partyLegalCaseLog.findMany({ where: { caseId: c.id } }),
  ]);
  const ids = [...new Set(log.flatMap((l) => (l.changedById ? [l.changedById] : [])))];
  const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true } }) : [];
  const who = new Map(users.map((u) => [u.id, u.name ?? u.email ?? u.id]));
  const trail = log
    .map((l) => ({
      id: l.id, at: (l.entryDate ?? l.changedAt).toISOString(), type: l.entryType,
      note: l.entryType ? l.note : `${l.field}: ${l.oldValue ?? "-"} -> ${l.newValue ?? "-"}`, link: l.link, by: l.changedById ? (who.get(l.changedById) ?? l.changedById) : null,
    }))
    .sort((a, b) => b.at.localeCompare(a.at));
  return { caseId: c.id, case: legalCaseToView(c), invoices: invoices.map((i) => ({ vrNo: i.vrNo, principalClaimed: i.principalClaimed.toString() })), trail };
}

/** Replaces the covered-invoice list of an existing case. */
export async function saveCaseInvoicesAction(caseId: string, rows: { vrNo: string; principalClaimed: string }[]): Promise<{ success: boolean; error?: string }> {
  await requireAccess();
  const r = normaliseCaseInvoices(rows);
  if ("error" in r) return { success: false, error: r.error };
  try {
    const userId = await currentUserId();
    await prisma.$transaction(async (tx) => {
      const before = await tx.partyLegalCaseInvoice.findMany({ where: { caseId } });
      const fmt = (x: { vrNo: string; principalClaimed: { toString(): string } }[]) => x.map((i) => `${i.vrNo}=${i.principalClaimed}`).sort().join(", ") || null;
      const [o, n] = [fmt(before), fmt(r.data)];
      if (o === n) return;
      await tx.partyLegalCaseInvoice.deleteMany({ where: { caseId } });
      await tx.partyLegalCaseInvoice.createMany({ data: r.data.map((i) => ({ ...i, caseId })) });
      await tx.partyLegalCaseLog.create({ data: { caseId, field: "invoices", oldValue: o, newValue: n, changedById: userId } });
    });
    return { success: true };
  } catch (e) {
    console.error("saveCaseInvoicesAction", e);
    return { success: false, error: "Could not save the covered invoices." };
  }
}

/** Adds a dated trail entry. The future accounts@ mail sender calls this with entryType "mail_sent". */
export async function addTrailEntryAction(input: TrailInput): Promise<{ success: boolean; error?: string }> {
  await requireAccess();
  const r = normaliseTrailEntry(input);
  if ("error" in r) return { success: false, error: r.error };
  try {
    const exists = await prisma.partyLegalCase.findUnique({ where: { id: r.data.caseId }, select: { id: true } });
    if (!exists) return { success: false, error: "Save the case first." };
    await prisma.partyLegalCaseLog.create({ data: { caseId: r.data.caseId, field: "entry", entryType: r.data.entryType, entryDate: r.data.entryDate, note: r.data.note, link: r.data.link, changedById: await currentUserId() } });
    return { success: true };
  } catch (e) {
    console.error("addTrailEntryAction", e);
    return { success: false, error: "Could not save the entry." };
  }
}
