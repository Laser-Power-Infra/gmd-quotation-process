import type { TablePage, TableQuery } from "@gmd/ui/components/data-table/types";
import type { TabKey } from "./columns";
import type { BoeInput, LcInput } from "./logic";

export type ActionResult<T> = { success: true; data: T } | { success: false; error: string };

/** A row of any tab: dates yyyy-mm-dd text, amounts numbers, `id` unique within the tab. */
export type LcBoeRow = { id: string } & Record<string, string | number | null>;
export type LcBoePageData = TablePage<LcBoeRow>;

export interface LcOption { id: string; lcNo: string; accCode: string; accName: string }
export interface ClientOption { accCode: string; accName: string }
export interface InvoiceOption { invoiceNo: string; balance: number }
export interface BoeDetail { id: string; invoices: { invoiceNo: string; amount: number }[] }

/** Server Actions the host app passes in; the host owns auth and the user id for the edit log. */
export interface LcBoeActions {
  loadPage: (tab: TabKey, query: TableQuery) => Promise<ActionResult<LcBoePageData>>;
  loadFacet: (tab: TabKey, field: string, query: TableQuery) => Promise<ActionResult<string[]>>;
  loadLcOptions: () => Promise<ActionResult<LcOption[]>>;
  loadClientOptions: (search: string) => Promise<ActionResult<ClientOption[]>>;
  loadInvoiceOptions: (accCode: string) => Promise<ActionResult<InvoiceOption[]>>;
  loadBoeInvoices: (boeId: string) => Promise<ActionResult<BoeDetail>>;
  saveLc: (input: LcInput) => Promise<ActionResult<null>>;
  saveBoe: (input: BoeInput) => Promise<ActionResult<null>>;
  setClientFlag: (accCode: string, accName: string, lcApplicable: boolean) => Promise<ActionResult<null>>;
}
