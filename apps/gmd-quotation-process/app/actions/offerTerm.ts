"use server";

import { auth } from "@/auth";
import { requireAccess, loginRequired } from "@/lib/access";
import { getOfferOtherTerm, setOfferOtherTerm } from "@/lib/offerOtherTerm";

export async function getOfferOtherTermAction(enquiryId: string) {
  await requireAccess();
  const denied = await loginRequired(); if (denied) return denied;
  try {
    return { success: true as const, data: await getOfferOtherTerm(enquiryId) };
  } catch (e) {
    return { success: false as const, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function setOfferOtherTermAction(enquiryId: string, text: string) {
  await requireAccess();
  const denied = await loginRequired(); if (denied) return denied;
  try {
    const session = await auth();
    return { success: true as const, data: await setOfferOtherTerm(enquiryId, String(text ?? ""), session?.user?.name || session?.user?.email || "user") };
  } catch (e) {
    return { success: false as const, error: e instanceof Error ? e.message : String(e) };
  }
}
