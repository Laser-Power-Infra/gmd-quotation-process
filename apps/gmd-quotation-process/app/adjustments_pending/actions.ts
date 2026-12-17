"use server";

import { requireAccess } from "@/lib/access";
import { loadAccountsPending, type AccountsPending } from "@/lib/accountsPending-server";

export async function loadAccountsPendingAction(): Promise<{ success: true; data: AccountsPending } | { success: false; error: string }> {
  try {
    await requireAccess();
    return { success: true, data: await loadAccountsPending() };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}
