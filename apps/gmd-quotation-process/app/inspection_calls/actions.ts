"use server";

import * as calls from "@gmd/inspection-calls/server";
import type { PlanInput, ActionResult } from "@gmd/inspection-calls/types";
import type { TabKey } from "@gmd/inspection-calls/columns";
import type { TableQuery } from "@gmd/ui/components/data-table/types";
import { requireAccess } from "@/lib/access";

// Inspection calls page actions. Every one checks access (same rule as the Debtors page); the logic lives in
// @gmd/inspection-calls. The daily job itself is app/api/scheduler/inspection-calls.

async function guarded<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    await requireAccess();
    return { success: true, data: await fn() };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Who made the change, for the settings and plan logs. */
async function who(): Promise<string> {
  try {
    const { auth } = await import("@/auth");
    const u = (await auth())?.user;
    return u?.email ?? u?.name ?? "unknown";
  } catch {
    return "unknown"; // open local deployment may have no session
  }
}

export const loadPage = async (tab: TabKey, query: TableQuery) => guarded(() => calls.loadCallsPage(tab, query));
export const loadFacet = async (tab: TabKey, field: string, query: TableQuery) => guarded(() => calls.loadCallsFacet(tab, field, query));
export const loadTile = async () => guarded(() => calls.loadTile());
export const loadSettings = async () => guarded(() => calls.loadSettings());
export const saveSetting = async (key: string, value: string) => guarded(async () => { await calls.saveSetting(key, value, await who()); return null; });
export const savePlan = async (input: PlanInput) => guarded(async () => { await calls.savePlan(input, await who()); return null; });
export const deletePlan = async (id: string) => guarded(async () => { await calls.deletePlan(id); return null; });
export const markNotReady = async (id: string, reason: string) => guarded(async () => { await calls.markNotReady(id, reason); return null; });
export const markReady = async (id: string) => guarded(async () => { await calls.markReady(id); return null; });
export const sendTest = async (contractNo: string) => guarded(() => calls.sendTestForContract(contractNo));
