import type { TablePage, TableQuery } from "@gmd/ui/components/data-table/types";
import type { TabKey } from "./columns";
import type { FollowUpMail } from "./rules";

export type ActionResult<T> = { success: true; data: T } | { success: false; error: string };
export type DfRow = { id: string } & Record<string, string | number | null>;
/** `ready` is false until the module's tables exist in the database: the list still loads, saving does not. */
export type DfPageData = TablePage<DfRow, { ready: boolean }>;
export type RowInput = Record<string, string>;

export interface SettingsView {
  ready: boolean;
  /** "Send mails to clients". Off by default. */
  live: boolean;
  /** Standing copy list of every reminder. */
  cc: string;
  /** Replies go here; blank = the sending address. */
  replyTo: string;
  /** Address the server sends from; null = mail is not set up on the server. */
  mailFrom: string | null;
}

/** Server Actions the host app passes in; the host owns auth and SMTP. */
export interface DfActions {
  loadPage: (tab: TabKey, query: TableQuery) => Promise<ActionResult<DfPageData>>;
  loadFacet: (tab: TabKey, field: string, query: TableQuery) => Promise<ActionResult<string[]>>;
  saveRow: (contractNo: string, input: RowInput) => Promise<ActionResult<null>>;
  loadSettings: () => Promise<ActionResult<SettingsView>>;
  saveSetting: (key: string, value: string) => Promise<ActionResult<null>>;
  /** The mails the next run would send. Sends and logs nothing. */
  previewMails: () => Promise<ActionResult<FollowUpMail[]>>;
}
