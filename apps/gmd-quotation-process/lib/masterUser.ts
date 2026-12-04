/** Who a master edit is logged as in MasterAuditLog: the session email, else "local" (open LAN server has no session). */
export async function masterUser(): Promise<string> {
  try {
    const { auth } = await import("@/auth");
    const u = (await auth())?.user;
    return u?.email ?? u?.name ?? "local";
  } catch {
    return "local";
  }
}
