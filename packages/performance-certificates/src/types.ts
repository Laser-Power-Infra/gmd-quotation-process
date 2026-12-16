import type { TablePage, TableQuery } from "@gmd/ui/components/data-table/types";

export type ActionResult<T> = { success: true; data: T } | { success: false; error: string };

/** A row of the table: days yyyy-mm-dd text, flags "Yes" / "No", eligibility and BG columns computed in SQL. */
export type PcRow = { id: string } & Record<string, string | number | null>;
export type PcPageData = TablePage<PcRow, { today: string }>;

export interface PcKpis {
  /** Period over and the request not sent yet. */
  eligible: number;
  requestSent: number;
  received: number;
  flagged: number;
  /** Period still running. */
  running: number;
}

export interface AnnexureRow {
  id: string;
  invoiceNos: string | null;
  supplyDate: string | null;
  item: string;
  size: string | null;
  pressureRating: string | null;
  ratingSource: string | null;
  qty: number | null;
  uom: string | null;
}

/** A generated PDF, base64 so a Server Action can return it for a browser download. */
export type PcPdf = { fileName: string; base64: string };

export type OrderPatch = Record<string, string | number | boolean | null>;
export type AnnexurePatch = { pressureRating?: string | null; ratingSource?: string | null; size?: string | null; qty?: number | null };

/** Server Actions the host app passes in; the host owns auth. The three optional ones are added by the letter / certificate work: their buttons show only when given. */
export interface PcActions {
  loadPage: (query: TableQuery) => Promise<ActionResult<PcPageData>>;
  loadFacet: (field: string, query: TableQuery) => Promise<ActionResult<string[]>>;
  loadKpis: (query: TableQuery) => Promise<ActionResult<PcKpis>>;
  loadAnnexure: (orderId: string) => Promise<ActionResult<AnnexureRow[]>>;
  updateOrder: (orderId: string, patch: OrderPatch) => Promise<ActionResult<null>>;
  updateAnnexureItem: (itemId: string, patch: AnnexurePatch) => Promise<ActionResult<null>>;
  exportRows: (query: TableQuery) => Promise<ActionResult<PcRow[]>>;
  letterPdf?: (orderId: string) => Promise<ActionResult<PcPdf>>;
  certificatePdf?: (orderId: string) => Promise<ActionResult<PcPdf>>;
  uploadCertificate?: (orderId: string, formData: FormData) => Promise<ActionResult<{ link: string }>>;
}
