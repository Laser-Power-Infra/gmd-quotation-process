"use server";

import * as reminders from "@gmd/debtor-reminders/server";
import type { ActionResult } from "@gmd/debtor-reminders/types";
import type { TabKey } from "@gmd/debtor-reminders/columns";
import type { TableQuery } from "@gmd/ui/components/data-table/types";
import { requireAccess } from "@/lib/access";

// Held reminders / Send log actions: read only. Every one checks access (same rule as the Debtors page).

async function guarded<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    await requireAccess();
    return { success: true, data: await fn() };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export const loadPage = async (tab: TabKey, query: TableQuery) => guarded(() => reminders.loadPage(tab, query));
export const loadFacet = async (tab: TabKey, field: string, query: TableQuery) => guarded(() => reminders.loadFacet(tab, field, query));
