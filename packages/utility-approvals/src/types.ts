import type { TablePage, TableQuery } from "@gmd/ui/components/data-table/types";
import type { EditTab, TabKey } from "./columns";
import type { Counts } from "./rules";

export type ActionResult<T> = { success: true; data: T } | { success: false; error: string };

/** A row of any tab: days yyyy-mm-dd text, `id` unique within the tab. */
export type UaRow = { id: string } & Record<string, string | number | null>;
/** `today` (IST) comes from the server so the overdue flags do not depend on the browser clock. */
export type UaPageData = TablePage<UaRow, { today: string }>;

/** Values of the add / edit form, by column key. */
export type RowInput = Record<string, string | number | null>;

export interface HistoryEntry { at: string; by: string; ref: string; status: string; lastUpdate: string | null; nextFollowUp: string | null; remarks: string | null }

/** Setting keys and their defaults. People are `phone:<Name>` / `email:<Name>` rows. */
export const SETTING_DEFAULTS = {
  live: "false",
  // The number the WhatsApp worker sends from. Nothing is ever queued to it (no message-to-self).
  sender: "918820044755",
  "phone:Puja": "919674755238",
  lettersFolderUrl: "",
} as const;
/** The person who gets the daily summary and the Puja Action List instead of follow-up reminders. */
export const PUJA = "Puja";

export interface SettingsView {
  values: Record<string, string>;
  /** Names with a phone or an email set. */
  people: string[];
  queueConfigured: boolean;
}

/** Server Actions the host app passes in; the host owns auth and the user name for the logs. */
export interface UaActions {
  loadPage: (tab: TabKey, query: TableQuery) => Promise<ActionResult<UaPageData>>;
  loadFacet: (tab: TabKey, field: string, query: TableQuery) => Promise<ActionResult<string[]>>;
  loadCounts: () => Promise<ActionResult<Counts>>;
  loadHistory: (tab: EditTab, id: string) => Promise<ActionResult<HistoryEntry[]>>;
  saveRow: (tab: EditTab, id: string | null, input: RowInput) => Promise<ActionResult<null>>;
  loadSettings: () => Promise<ActionResult<SettingsView>>;
  saveSetting: (key: string, value: string) => Promise<ActionResult<null>>;
}
