"use server";

import * as summary from "@gmd/accounts-summary/server";
import type { ActionResult } from "@gmd/accounts-summary/types";
import type { TableQuery } from "@gmd/ui/components/data-table/types";
import { requireAccess } from "@/lib/access";

// Daily Accounts Summary actions: read only. Every one checks access (same rule as the Debtors page).

async function guarded<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    await requireAccess();
    return { success: true, data: await fn() };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export const loadTiles = async () => guarded(() => summary.loadTiles());
export const loadPage = async (query: TableQuery) => guarded(() => summary.loadPage(query));
