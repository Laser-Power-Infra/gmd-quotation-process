import "server-only";
import { prisma } from "@gmd/db-tender";
import { parseEmails } from "../rules";
import { assertReady, tablesReady } from "./query";

const DEFAULTS: Record<string, string> = { live: "false", cc: "", replyTo: "" };

export async function loadSettings(): Promise<{ ready: boolean; live: boolean; cc: string; replyTo: string }> {
  const ready = await tablesReady();
  const rows = ready ? await prisma.drawingFollowUpSetting.findMany() : [];
  const v = { ...DEFAULTS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
  return { ready, live: v.live === "true", cc: v.cc, replyTo: v.replyTo };
}

export async function saveSetting(key: string, raw: string, by: string): Promise<void> {
  if (!(key in DEFAULTS)) throw new Error("Unknown setting.");
  const value = key === "live" ? (raw === "true" ? "true" : "false") : parseEmails(raw).join(", ");
  if (key === "replyTo" && value.includes(",")) throw new Error("Enter one reply address.");
  await assertReady();
  await prisma.drawingFollowUpSetting.upsert({ where: { key }, create: { key, value, updatedBy: by }, update: { value, updatedBy: by } });
}
