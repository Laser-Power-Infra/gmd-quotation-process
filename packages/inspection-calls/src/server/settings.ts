import "server-only";
import { prisma } from "@gmd/db-tender";
import { SETTING_DEFAULTS, type SettingKey, type SettingsView } from "../types";

/** Every setting (defaults filled in) as text. */
export async function loadSettingValues(): Promise<Record<string, string>> {
  const rows = await prisma.callSetting.findMany();
  return { ...SETTING_DEFAULTS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
}

/** A positive whole number from a setting, or the fallback. */
export const positive = (v: string | undefined, fallback: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

/** Error text, or null when `value` is fine for `key`. */
function check(key: string, value: string): string | null {
  if (key === "live") return value === "true" || value === "false" ? null : "Sending must be on or off.";
  if (key.startsWith("phone:")) return value === "" || /^\+?\d{10,15}$/.test(value) ? null : "Enter the number with country code, digits only (e.g. 918820044755).";
  return Number.isInteger(Number(value)) && Number(value) > 0 ? null : "Enter a whole number above 0.";
}

const known = (key: string) => key in SETTING_DEFAULTS || /^lotSize:\S+$/.test(key);

/** Saves one setting and logs who changed it from what to what. */
export async function saveSetting(key: string, rawValue: string, by: string): Promise<void> {
  const value = key.startsWith("phone:") ? rawValue.replace(/[\s-]/g, "") : rawValue.trim();
  if (!known(key)) throw new Error("Unknown setting.");
  const bad = check(key.startsWith("lotSize:") ? "lotSize" : key, value);
  if (bad) throw new Error(bad);
  const old = await prisma.callSetting.findUnique({ where: { key } });
  const oldValue = old?.value ?? (key in SETTING_DEFAULTS ? SETTING_DEFAULTS[key as SettingKey] : null);
  if (oldValue === value) return;
  await prisma.$transaction([
    prisma.callSetting.upsert({ where: { key }, create: { key, value, updatedBy: by }, update: { value, updatedBy: by } }),
    prisma.callSettingLog.create({ data: { by, key, oldValue, newValue: value } }),
  ]);
}

export async function loadSettings(): Promise<SettingsView> {
  const [values, rows, log] = await Promise.all([
    loadSettingValues(),
    prisma.callSetting.findMany(),
    prisma.callSettingLog.findMany({ orderBy: { at: "desc" }, take: 8 }),
  ]);
  return {
    values,
    meta: Object.fromEntries(rows.map((r) => [r.key, { by: r.updatedBy, at: r.updatedAt.toISOString() }])),
    log: log.map((l) => ({ at: l.at.toISOString(), by: l.by, key: l.key, oldValue: l.oldValue, newValue: l.newValue })),
    queueConfigured: Boolean(process.env.RABBITMQ_URL && process.env.WHATSAPP_QUEUE),
  };
}
