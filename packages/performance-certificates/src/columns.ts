import type { ColumnKind, EditMode } from "@gmd/ui/components/data-table/types";
import { ELIGIBILITIES, STATUSES } from "./rules";

// Per-column rules of the Performance Certificates table. The server reads key/kind/filter/sortable/bool (every value
// is computed in SQL, dates as yyyy-mm-dd text); the page adds renderers and inline editing from `edit`.

export interface PcColumn {
  key: string;
  label: string;
  kind: ColumnKind;
  filter?: boolean;
  sortable: boolean;
  width?: number;
  edit?: EditMode;
  options?: readonly string[];
  /** A yes/no flag stored as boolean, shown and filtered as "Yes" / "No". */
  bool?: boolean;
  /** Read from the PBG tables, never edited here. */
  bg?: boolean;
}

const YES_NO = ["Yes", "No"] as const;
const t = (key: string, label: string, x: Partial<PcColumn> = {}): PcColumn => ({ key, label, kind: "text", sortable: true, width: 150, ...x });
const d = (key: string, label: string, x: Partial<PcColumn> = {}): PcColumn => ({ key, label, kind: "date", sortable: true, width: 120, ...x });
const n = (key: string, label: string, x: Partial<PcColumn> = {}): PcColumn => ({ key, label, kind: "number", sortable: true, width: 90, ...x });

export const COLUMNS: PcColumn[] = [
  n("slNo", "SL", { width: 60 }),
  t("party", "Party (EPC / client)", { filter: true, width: 240 }),
  t("partyOrderNo", "Party order no"),
  t("orderDateText", "Order date", { width: 110 }),
  t("erpContractNo", "ERP contract no"),
  t("invoiceNos", "Invoice nos", { width: 200 }),
  d("firstSupply", "First supply"),
  d("lastSupply", "Last supply"),
  t("itemsSupplied", "Items supplied", { width: 260 }),
  t("state", "State", { filter: true }),
  t("utility", "Utility / department", { filter: true, width: 200, edit: "text" }),
  t("consignee", "Consignee", { width: 200 }),
  t("deliveryDestination", "Delivery destination", { width: 200 }),
  t("project", "Project", { filter: true, width: 200, edit: "text" }),
  t("warrantyText", "Performance period basis", { width: 240 }),
  n("termMonths", "Term (months)", { edit: "text" }),
  t("termSource", "Term source", { width: 100 }),
  d("periodEnd", "Period ends"),
  t("eligibility", "Eligible", { filter: true, width: 110, options: ELIGIBILITIES }),
  t("skip", "Skip", { filter: true, width: 80, edit: "select", options: YES_NO, bool: true }),
  t("status", "Certificate status", { filter: true, width: 150, edit: "select", options: STATUSES }),
  t("route", "Route", { width: 100 }),
  t("epcEmail", "EPC email", { width: 200, edit: "text" }),
  t("epcContact", "EPC contact / WhatsApp", { width: 180, edit: "text" }),
  t("deptContact", "Dept contact", { width: 180, edit: "text" }),
  t("deptEmail", "Dept email", { width: 200, edit: "text" }),
  t("deptPhone", "Dept phone / WhatsApp", { width: 160, edit: "text" }),
  d("epcMailSentOn", "EPC mail sent"),
  d("epcWhatsappSentOn", "EPC WhatsApp sent"),
  d("deptMailSentOn", "Dept mail sent"),
  d("deptWhatsappSentOn", "Dept WhatsApp sent"),
  n("remindersSent", "Reminders sent"),
  d("nextReminder", "Next reminder", { edit: "text" }),
  t("letterRef", "Letter ref", { width: 170 }),
  t("certificateLink", "Certificate link", { width: 200 }),
  d("certificateReceivedOn", "Certificate received"),
  t("bgNo", "BG no"),
  t("bgStatus", "BG status", { filter: true, width: 100, bg: true }),
  d("bgExpiry", "BG expiry", { bg: true }),
  d("lastBgReminderOn", "Last BG reminder", { bg: true }),
  t("publishOnWebsite", "Publish on website", { filter: true, width: 110, edit: "select", options: YES_NO, bool: true }),
  t("remarks", "Remarks", { width: 260, edit: "text" }),
];

/** Fields the search box looks in. */
export const SEARCH = ["party", "partyOrderNo", "erpContractNo", "invoiceNos", "utility", "state", "project", "consignee", "itemsSupplied", "letterRef", "bgNo"];
