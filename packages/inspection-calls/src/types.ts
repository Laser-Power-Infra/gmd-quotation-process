import type { TablePage, TableQuery } from "@gmd/ui/components/data-table/types";
import type { TabKey } from "./columns";

export type ActionResult<T> = { success: true; data: T } | { success: false; error: string };

/** People who get messages. Puja only receives escalations (and the test message). */
export const PEOPLE = ["Tridip", "Washim", "Amaresh", "Sagar", "Puja"] as const;
export type Person = (typeof PEOPLE)[number];

/** A row of any tab: dates yyyy-mm-dd text, `id` unique within the tab. */
export type CallRow = { id: string } & Record<string, string | number | null>;
export type CallsPageData = TablePage<CallRow>;

/** Setting keys and their defaults. `lotSize:<contractNo>` overrides `lotSize` for one contract. */
export const SETTING_DEFAULTS = {
  live: "false",
  lotSize: "500",
  clearanceDays: "5",
  transitDays: "3",
  reminderDays: "2",
  escalationDays: "4",
  "phone:Tridip": "",
  "phone:Washim": "",
  "phone:Amaresh": "",
  "phone:Sagar": "",
  "phone:Puja": "",
} as const;
export type SettingKey = keyof typeof SETTING_DEFAULTS;
export const SETTING_LABELS: Record<SettingKey, string> = {
  live: "Sending is ON",
  lotSize: "Lot size (default, nos)",
  clearanceDays: "Clearance days",
  transitDays: "Transit days to Kharagpur",
  reminderDays: "Repeat reminder after (working days)",
  escalationDays: "Escalate to Puja after (working days)",
  "phone:Tridip": "Tridip WhatsApp number",
  "phone:Washim": "Washim WhatsApp number",
  "phone:Amaresh": "Amaresh WhatsApp number",
  "phone:Sagar": "Sagar WhatsApp number (rising to non-rising conversion cards)",
  "phone:Puja": "Puja WhatsApp number",
};

export interface SettingsView {
  values: Record<string, string>;
  /** updatedBy / updatedAt per key. */
  meta: Record<string, { by: string; at: string }>;
  log: { at: string; by: string; key: string; oldValue: string | null; newValue: string }[];
  queueConfigured: boolean;
}

/** Counts of open calls per person for the "Calls due" tile. */
export interface TileRow { person: string; dueToday: number; overdue: number; upcoming: number; notReady: number; notReadyReasons: string[] }

export interface PlanInput { contractNo: string; lotNo: string; qty: number; windowStart: string; windowEnd: string }

/** Server Actions the host app passes in; the host owns auth and the user name for the logs. */
export interface CallsActions {
  loadPage: (tab: TabKey, query: TableQuery) => Promise<ActionResult<CallsPageData>>;
  loadFacet: (tab: TabKey, field: string, query: TableQuery) => Promise<ActionResult<string[]>>;
  loadTile: () => Promise<ActionResult<TileRow[]>>;
  loadSettings: () => Promise<ActionResult<SettingsView>>;
  saveSetting: (key: string, value: string) => Promise<ActionResult<null>>;
  savePlan: (input: PlanInput) => Promise<ActionResult<null>>;
  deletePlan: (id: string) => Promise<ActionResult<null>>;
  markNotReady: (id: string, reason: string) => Promise<ActionResult<null>>;
  markReady: (id: string) => Promise<ActionResult<null>>;
  sendTest: (contractNo: string) => Promise<ActionResult<string>>;
}
