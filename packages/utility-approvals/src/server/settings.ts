import "server-only";
import { prisma } from "@gmd/db-tender";
import { SETTING_DEFAULTS, type SettingsView } from "../types";

/** Every setting (defaults filled in) as text. */
export async function loadSettingValues(): Promise<Record<string, string>> {
  const rows = await prisma.utilitySetting.findMany();
  return { ...SETTING_DEFAULTS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
}

/** Names that have a phone or an email set. */
export const peopleOf = (values: Record<string, string>): string[] =>
  [...new Set(Object.entries(values).filter(([k, v]) => /^(phone|email):/.test(k) && v).map(([k]) => k.slice(k.indexOf(":") + 1)))].sort();

/** Error text, or null when `value` is fine for `key`. Blank clears a phone, an email or the folder link. */
function check(key: string, value: string): string | null {
  if (key === "live") return value === "true" || value === "false" ? null : "Sending must be on or off.";
  if (key === "sender") return /^\d{10,15}$/.test(value) ? null : "Enter the sender number with country code, digits only (e.g. 918820044755).";
  if (key === "lettersFolderUrl") return value === "" || /^https:\/\/\S+$/.test(value) ? null : "Enter the Drive folder link (https://...).";
  if (/^phone:[\p{L}][\p{L} .'-]*$/u.test(key)) return value === "" || /^\d{10,15}$/.test(value) ? null : "Enter the number with country code, digits only (e.g. 919674755238).";
  if (/^email:[\p{L}][\p{L} .'-]*$/u.test(key)) return value === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? null : "Enter a valid email address.";
  return "Unknown setting.";
}

export async function saveSetting(key: string, rawValue: string, by: string): Promise<void> {
  const value = key.startsWith("phone:") || key === "sender" ? rawValue.replace(/[\s+-]/g, "") : rawValue.trim();
  const bad = check(key, value);
  if (bad) throw new Error(bad);
  await prisma.utilitySetting.upsert({ where: { key }, create: { key, value, updatedBy: by }, update: { value, updatedBy: by } });
}

export async function loadSettings(): Promise<SettingsView> {
  const values = await loadSettingValues();
  return { values, people: peopleOf(values), queueConfigured: Boolean(process.env.RABBITMQ_URL && process.env.WHATSAPP_QUEUE) };
}
