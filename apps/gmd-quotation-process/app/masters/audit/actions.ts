"use server";

import * as core from "@gmd/masters-core/server";
import type { ActionResult } from "@gmd/masters-core";
import type { TableQuery } from "@gmd/ui/components/data-table/types";
import { requireAccess } from "@/lib/access";

async function guarded<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    await requireAccess();
    return { success: true, data: await fn() };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export const loadPage = async (query: TableQuery) => guarded(() => core.loadAuditPage(query));
export const loadFacet = async (field: string, query: TableQuery) => guarded(() => core.loadAuditFacet(field, query));
