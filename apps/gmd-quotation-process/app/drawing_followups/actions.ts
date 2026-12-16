"use server";

import * as df from "@gmd/drawing-followups/server";
import type { TabKey } from "@gmd/drawing-followups/columns";
import type { ActionResult, RowInput } from "@gmd/drawing-followups/types";
import type { TableQuery } from "@gmd/ui/components/data-table/types";
import { loginRequired, requireAccess } from "@/lib/access";
import { mailFromAddress } from "@/lib/services/mailer";

// Drawing Follow-ups page actions: every one checks access, edits also need a signed-in user.
// The logic lives in @gmd/drawing-followups; the weekly job is app/api/scheduler/drawing-followups.

async function guarded<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    await requireAccess();
    return { success: true, data: await fn() };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function edit(fn: (by: string) => Promise<void>): Promise<ActionResult<null>> {
  const refused = await loginRequired();
  if (refused) return refused;
  return guarded(async () => {
    const { auth } = await import("@/auth");
    const u = (await auth())?.user;
    await fn(u?.email ?? u?.name ?? "unknown");
    return null;
  });
}

export const loadPage = async (tab: TabKey, query: TableQuery) => guarded(() => df.loadPage(tab, query));
export const loadFacet = async (tab: TabKey, field: string, query: TableQuery) => guarded(() => df.loadFacet(tab, field, query));
export const previewMails = async () => guarded(() => df.previewMails());
export const loadSettings = async () => guarded(async () => ({ ...(await df.loadSettings()), mailFrom: mailFromAddress() }));
export const saveRow = async (contractNo: string, input: RowInput) => edit((by) => df.saveRow(contractNo, input, by));
export const saveSetting = async (key: string, value: string) => edit((by) => df.saveSetting(key, value, by));
