import type { ColumnKind } from "@gmd/ui/components/data-table/types";
import { APPLICATION_STATUSES, FOLLOW_UP_STATUSES, PUJA_STATUSES, YES_NO } from "./rules";

// Per-column rules of the Utility Approvals tables. The server reads key/kind/filter/sortable/field
// (sortable and field keys are real DB columns); the page adds renderers and builds the edit form from `field`.

export type TabKey = "master" | "projects" | "followups" | "puja" | "log";
/** Tabs whose rows are added and edited in the app; the message log is written by the job only. */
export type EditTab = Exclude<TabKey, "log">;
export type FieldKind = "text" | "long" | "date" | "number" | "select";

export interface UaColumn {
  key: string;
  label: string;
  kind: ColumnKind;
  filter?: boolean;
  sortable: boolean;
  width?: number;
  /** Input in the add / edit form. Absent = not editable (derived, or set by the server). */
  field?: FieldKind;
  /** Choices of a `select` field. */
  options?: readonly string[];
  required?: boolean;
  /** Computed from other columns on read: never a DB column. */
  derived?: boolean;
  /** Cell text holds URLs: shown as links. */
  links?: boolean;
}

type Extra = Partial<Pick<UaColumn, "filter" | "width" | "required" | "links" | "sortable">>;
const t = (key: string, label: string, x: Extra = {}): UaColumn => ({ key, label, kind: "text", sortable: true, width: 160, field: "text", ...x });
const long = (key: string, label: string, x: Extra = {}): UaColumn => ({ key, label, kind: "text", sortable: false, width: 260, field: "long", ...x });
const d = (key: string, label: string): UaColumn => ({ key, label, kind: "date", sortable: true, width: 120, field: "date" });
const sel = (key: string, label: string, options: readonly string[], width = 150, required = true): UaColumn => ({ key, label, kind: "text", filter: true, sortable: true, width, field: "select", options, required });
/** Read-only column: derived, or numbered by the server. */
const ro = (key: string, label: string, kind: ColumnKind, x: Partial<UaColumn> = {}): UaColumn => ({ key, label, kind, sortable: false, width: 110, ...x });

export const MASTER_COLUMNS: UaColumn[] = [
  ro("sl", "SL", "number", { sortable: true, width: 70 }),
  t("utilityCode", "Utility code", { required: true, width: 150 }),
  t("utilityName", "Utility", { required: true, width: 280 }),
  t("state", "State", { filter: true, width: 140 }),
  t("approvalType", "Approval type", { filter: true, width: 130 }),
  ro("validity", "Validity", "text", { derived: true, filter: true, width: 170 }),
  d("validTill", "Valid till"),
  ro("daysToExpiry", "Days to expiry", "number", { derived: true, width: 120 }),
  ro("renewalDueBy", "Renewal due by", "date", { derived: true, width: 130 }),
  d("firstApproval", "First approval"),
  long("scope", "Approved items / scope"),
  sel("applicationStatus", "Application status", APPLICATION_STATUSES, 160),
  long("applicationNote", "Application note"),
  d("applicationDate", "Application date"),
  t("applicationRefNo", "Application ref no"),
  { key: "feePaid", label: "Fee paid (Rs)", kind: "number", sortable: true, width: 110, field: "number" },
  long("applicationMode", "Application mode"),
  long("portalContact", "Portal / contact"),
  long("nextAction", "Next action"),
  t("followUpOwner", "Follow-up owner", { filter: true, width: 180 }),
  d("nextFollowUpDate", "Next follow-up"),
  sel("renewalOnline", "Renewal online?", YES_NO, 130, false),
  long("renewalRoute", "Renewal / application route"),
  long("schemeProjects", "Scheme / projects where used"),
  long("portalsVisible", "Portals where approval is visible"),
  long("portalCheck", "Portal check"),
  long("letterLinks", "Approval letter link(s)", { links: true }),
  long("agentCanDo", "Can Claude do it?"),
  t("pujaIntervention", "Puja intervention required?", { filter: true, width: 190 }),
  long("pujaAction", "What Puja must do"),
  long("remarks", "Source / remarks"),
];

export const PROJECT_COLUMNS: UaColumn[] = [
  ro("sl", "SL", "number", { sortable: true, width: 70 }),
  t("utilityCode", "Utility code", { width: 150 }),
  t("utilityName", "Utility / authority", { width: 240 }),
  t("state", "State", { filter: true, width: 140 }),
  long("scheme", "Scheme / project", { required: true }),
  t("contractor", "Contractor (client)", { filter: true, width: 200 }),
  t("poRef", "PO / ref"),
  t("contractNo", "Contract no. (Contract Review)", { width: 200 }),
  t("drawingNo", "Approved drawing no.", { width: 170 }),
  long("whatApproved", "What was approved"),
  d("approvedOn", "Approved on"),
  long("approvedBy", "Approved by / letter"),
  long("copyLink", "Copy link / where", { links: true }),
  long("status", "Status", { sortable: true, width: 200 }),
  long("nextAction", "Next action"),
  long("source", "Source"),
];

export const FOLLOW_UP_COLUMNS: UaColumn[] = [
  ro("ref", "ID", "text", { sortable: true, width: 70 }),
  sel("status", "Status", FOLLOW_UP_STATUSES, 140),
  t("utilityCode", "Utility code", { filter: true, width: 150 }),
  t("item", "Utility / item", { width: 220 }),
  long("action", "Action", { required: true }),
  t("who", "Who", { filter: true, width: 170 }),
  d("dueDate", "Due date"),
  d("nextFollowUp", "Next follow-up"),
  long("lastUpdate", "Last update", { links: true }),
  t("mode", "Mode", { width: 150 }),
  d("dateRaised", "Date raised"),
  long("remarks", "Remarks"),
];

export const PUJA_COLUMNS: UaColumn[] = [
  ro("no", "#", "number", { sortable: true, width: 60 }),
  long("what", "What you need to do", { required: true, width: 360 }),
  long("why", "Why", { width: 300 }),
  d("dueBy", "By"),
  long("reply", "Your reply", { width: 320 }),
  sel("status", "Status", PUJA_STATUSES, 110),
];

export const LOG_COLUMNS: UaColumn[] = [
  ro("day", "Date", "date", { sortable: true, width: 120 }),
  ro("person", "Person", "text", { sortable: true, filter: true, width: 130 }),
  ro("channel", "Channel", "text", { sortable: true, filter: true, width: 110 }),
  ro("to", "To", "text", { width: 200 }),
  ro("status", "Status", "text", { sortable: true, filter: true, width: 130 }),
  ro("error", "Error", "text", { width: 260 }),
  ro("body", "Message", "text", { width: 420 }),
];

export const COLUMNS: Record<TabKey, UaColumn[]> = { master: MASTER_COLUMNS, projects: PROJECT_COLUMNS, followups: FOLLOW_UP_COLUMNS, puja: PUJA_COLUMNS, log: LOG_COLUMNS };
