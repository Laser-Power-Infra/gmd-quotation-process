"use server";

import * as lc from "@gmd/lc-boe/server";
import type { BoeInput, LcInput } from "@gmd/lc-boe/logic";
import type { ActionResult } from "@gmd/lc-boe/types";
import type { TabKey } from "@gmd/lc-boe/columns";
import type { TableQuery } from "@gmd/ui/components/data-table/types";
import { requireAccess } from "@/lib/access";

// LC / BOE page actions. Every one checks access (same rule as the Debtors page); the SQL lives in @gmd/lc-boe.

async function guarded<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    await requireAccess();
    return { success: true, data: await fn() };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** The save helpers return their own ok/error; flatten to the page's ActionResult. */
async function saved(fn: (userId: string | null) => Promise<{ ok: true; data: null } | { ok: false; error: string }>): Promise<ActionResult<null>> {
  const g = await guarded(async () => {
    let userId: string | null = null;
    try {
      const { auth } = await import("@/auth");
      userId = (await auth())?.user?.id ?? null;
    } catch {
      // open local deployment may have no session; the edit is still valid
    }
    return fn(userId);
  });
  if (!g.success) return g;
  return g.data.ok ? { success: true, data: null } : { success: false, error: g.data.error };
}

export const loadPage = async (tab: TabKey, query: TableQuery) => guarded(() => lc.loadPage(tab, query));
export const loadFacet = async (tab: TabKey, field: string, query: TableQuery) => guarded(() => lc.loadFacet(tab, field, query));
export const loadLcOptions = async () => guarded(() => lc.loadLcOptions());
export const loadClientOptions = async (search: string) => guarded(() => lc.loadClientOptions(search));
export const loadInvoiceOptions = async (accCode: string) => guarded(() => lc.loadInvoiceOptions(accCode));
export const loadBoeInvoices = async (boeId: string) => guarded(() => lc.loadBoeInvoices(boeId));
export const saveLc = async (input: LcInput) => saved((u) => lc.saveLc(input, u));
export const saveBoe = async (input: BoeInput) => saved((u) => lc.saveBoe(input, u));
export const setClientFlag = async (accCode: string, accName: string, lcApplicable: boolean) => saved((u) => lc.setClientFlag(accCode, accName, lcApplicable, u));
