"use server";

import * as ua from "@gmd/utility-approvals/server";
import type { ActionResult, RowInput } from "@gmd/utility-approvals/types";
import type { EditTab, TabKey } from "@gmd/utility-approvals/columns";
import type { TableQuery } from "@gmd/ui/components/data-table/types";
import { requireAccess } from "@/lib/access";

// Utility Approvals page actions. Every one checks access (same rule as the Inspection Calls page); the logic lives in
// @gmd/utility-approvals. The daily reminder job itself is app/api/scheduler/utility-approvals.

async function guarded<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    await requireAccess();
    return { success: true, data: await fn() };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Who made the change, for the follow-up history and the settings. */
async function who(): Promise<string> {
  try {
    const { auth } = await import("@/auth");
    const u = (await auth())?.user;
    return u?.email ?? u?.name ?? "unknown";
  } catch {
    return "unknown"; // open local deployment may have no session
  }
}

export const loadPage = async (tab: TabKey, query: TableQuery) => guarded(() => ua.loadPage(tab, query));
export const loadFacet = async (tab: TabKey, field: string, query: TableQuery) => guarded(() => ua.loadFacet(tab, field, query));
export const loadCounts = async () => guarded(() => ua.loadCounts());
export const loadHistory = async (tab: EditTab, id: string) => guarded(() => ua.loadHistory(tab, id));
export const saveRow = async (tab: EditTab, id: string | null, input: RowInput) => guarded(async () => { await ua.saveRow(tab, id, input, await who()); return null; });
export const loadSettings = async () => guarded(() => ua.loadSettings());
export const saveSetting = async (key: string, value: string) => guarded(async () => { await ua.saveSetting(key, value, await who()); return null; });
