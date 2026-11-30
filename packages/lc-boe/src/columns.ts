import type { ColumnKind } from "@gmd/ui/components/data-table/types";

// Per-column rules of the four LC / BOE tables. The server reads key/kind/filter/sortable;
// the page adds renderers. Every value is computed in SQL (dates as yyyy-mm-dd text).

export type TabKey = "clients" | "lc" | "boe" | "interest";

export interface LcColumn {
  key: string;
  label: string;
  kind: ColumnKind;
  filter?: boolean;
  sortable: boolean;
  width?: number;
}

const t = (key: string, label: string, filter = false, width = 140): LcColumn => ({ key, label, kind: "text", filter, sortable: true, width });
const d = (key: string, label: string): LcColumn => ({ key, label, kind: "date", sortable: true, width: 120 });
const n = (key: string, label: string, width = 130): LcColumn => ({ key, label, kind: "number", sortable: true, width });

export const CLIENT_COLUMNS: LcColumn[] = [
  t("accName", "Client", false, 260),
  t("accCode", "Account code"),
  t("suggested", "Suggested by Contracts", true, 120),
  t("lcApplicable", "LC applicable", true, 120),
  n("lcCount", "LCs registered", 100),
  d("confirmedAt", "Confirmed on"),
];

export const LC_COLUMNS: LcColumn[] = [
  t("accName", "Client", true, 240),
  t("lcNo", "LC no.", false, 180),
  t("issuingBank", "Issuing bank", true),
  d("lcDate", "LC date"),
  n("lcAmount", "LC amount"),
  t("amendmentNo", "Amendment no."),
  d("amendmentDate", "Amendment date"),
  n("amendedAmount", "Amended LC amount"),
  n("lcValue", "LC value (latest)"),
  n("boeCount", "BOEs lodged (count)", 110),
  n("boesLodged", "BOEs lodged (amount)"),
  n("presentValue", "Present LC value"),
  d("expiryDate", "Expiry date"),
  t("contractNos", "Contracts covered", false, 220),
];

export const BOE_COLUMNS: LcColumn[] = [
  t("boeNo", "BOE no.", false, 190),
  d("boeDate", "BOE date"),
  t("accName", "Client", true, 220),
  t("lcNo", "LC no.", true, 170),
  n("boeAmount", "BOE amount"),
  t("invoiceNos", "Invoices", false, 200),
  n("invoiceTotal", "Invoice amounts on BOE"),
  n("variance", "Variance (BOE less invoice amounts)", 150),
  n("invoiceBalance", "Invoice balance now"),
  n("balanceVariance", "Variance (BOE less invoice balance)", 150),
  t("courierDocketNo", "Bank courier docket"),
  d("acceptanceDate", "Client acceptance"),
  d("dueDate", "Due date"),
  t("status", "Status", true, 110),
  n("pendingDays", "Days pending", 100),
  d("realisationDate", "Realised on"),
  n("amountRealised", "Amount realised"),
  n("interestDeducted", "Interest / discount"),
  n("netCredited", "Net credited"),
  t("remarks", "Remarks", false, 200),
];

export const INTEREST_COLUMNS: LcColumn[] = [
  t("accName", "Client", true, 260),
  t("month", "Month realised", true, 120),
  n("boes", "BOEs realised", 110),
  n("amountRealised", "Amount realised"),
  n("interestDeducted", "Interest / discount deducted"),
  n("netCredited", "Net credited"),
];

export const COLUMNS: Record<TabKey, LcColumn[]> = { clients: CLIENT_COLUMNS, lc: LC_COLUMNS, boe: BOE_COLUMNS, interest: INTEREST_COLUMNS };
