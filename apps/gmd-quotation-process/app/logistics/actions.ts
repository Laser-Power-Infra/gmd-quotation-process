"use server";

import { loadLogisticsFacet, loadLogisticsPage } from "@gmd/logistics/server";
import type { TabKey } from "@gmd/logistics/columns";
import type { Result } from "@gmd/logistics/types";
import type { TableQuery } from "@gmd/ui/components/data-table/types";
import { requireAccess } from "@/lib/access";

// Logistics is read-only. Access is checked here; the package accepts only the column keys it lists.

async function guarded<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    await requireAccess();
    return { success: true, data: await fn() };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export const loadPage = async (tab: TabKey, query: TableQuery) => guarded(() => loadLogisticsPage(tab, query));
export const loadFacet = async (tab: TabKey, field: string, query: TableQuery) => guarded(() => loadLogisticsFacet(tab, field, query));
