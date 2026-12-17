"use server";
import { loginRequired, requireAccess } from "@/lib/access";
import { masterUser } from "@/lib/masterUser";
import { updateCostsNow } from "@/lib/productCost/run";

/** Raw Material "Update costs now": latest supplier rates onto Raw Material cost, then onto pending quotation lines. */
export async function updateCostsNowAction() {
  await requireAccess();
  const denied = await loginRequired(); if (denied) return denied;
  try {
    return { success: true as const, data: await updateCostsNow(await masterUser()) };
  } catch (e) {
    return { success: false as const, error: e instanceof Error ? e.message : String(e) };
  }
}
