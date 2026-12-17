"use server";

import { requireAdminOrDeveloper } from "@/lib/auth-helpers";
import type { WaKey } from "@/lib/waMessages";
import { autoQuoteFrom, loadAutoQuotePlan } from "@/lib/autoQuote-server";
import { loadWaPage, saveWaSetting, sendWaTest } from "@/lib/waMessages-server";

async function guarded<T>(fn: (by: string) => Promise<T>) {
  try {
    const { user } = await requireAdminOrDeveloper();
    return { success: true as const, data: await fn(user?.email ?? user?.name ?? "unknown") };
  } catch (err) {
    return { success: false as const, error: err instanceof Error ? err.message : String(err) };
  }
}

export const loadWaPageAction = async () => guarded(() => loadWaPage());
export const saveWaSettingAction = async (key: WaKey, value: string) => guarded(async (by) => { await saveWaSetting(key, value, by); return loadWaPage(); });
/** What the app would do with each new docket on its next run. */
export const loadAutoQuoteAction = async () => guarded(async () => { const { live, from } = await autoQuoteFrom(); return { live, from: from.toISOString(), rows: await loadAutoQuotePlan(from) }; });
export const sendWaTestAction = async () => guarded(() => sendWaTest());
