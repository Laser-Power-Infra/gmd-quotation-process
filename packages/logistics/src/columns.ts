import type { DataColumn } from "@gmd/ui/components/data-table/types";

// Per-column rules of the two Logistics tables. The SQL accepts only the keys listed here
// (filter / sortable decide what may reach WHERE and ORDER BY). Plain TS: server and client import it.

export type TabKey = "toDispatch" | "dispatched";
export const TABS: { key: TabKey; label: string }[] = [
  { key: "toDispatch", label: "To dispatch" },
  { key: "dispatched", label: "Dispatched vehicles" },
];

/** A row of either tab; dates are yyyy-mm-dd text. */
export type Row = { id: string } & Record<string, string | number | null>;
export type Column = DataColumn<Row>;

const t = (key: string, label: string, width: number, filter = false): Column => ({ key, label, kind: "text", filter, sortable: true, width });
const d = (key: string, label: string): Column => ({ key, label, kind: "date", filter: true, sortable: true, width: 130 });
const n = (key: string, label: string, width = 110): Column => ({ key, label, kind: "number", sortable: true, align: "right", width });

// Order Status calls a line with a DI that is not yet billed "Bill"; "Dispatch" there means DI still awaited.
export const STAGE_FILTER_DEFAULT = ["Bill"];

export const COLUMNS: Record<TabKey, Column[]> = {
  toDispatch: [
    { ...t("contractNo", "Contract no", 170, true), sticky: true },
    t("mcNo", "MC no", 150, true), // GMD join key; the old "Job No" (Puja, guide 16)
    t("party", "Customer", 240, true),
    t("itemCode", "Item code", 140, true),
    t("itemName", "Item", 240, true),
    t("state", "State", 130, true),
    d("contractDate", "Contract date"),
    n("orderQty", "Order qty"),
    n("mcQty", "MC qty"),
    n("prodEntryQty", "Produced qty"),
    t("offers", "Inspection offers", 160),
    t("inspections", "Inspection nos", 160),
    n("diQty", "DI qty"),
    t("diDates", "DI dates", 160),
    n("billedQty", "Billed qty"),
    n("toDispatchQty", "DI not yet billed", 130),
    t("stage", "Stage", 120, true),
  ],
  dispatched: [
    { ...t("invoiceNo", "Invoice no", 140, true), sticky: true },
    d("invoiceDate", "Invoice date"),
    t("party", "Customer", 240, true),
    t("consignee", "Consignee address", 280),
    t("destination", "Destination", 160),
    t("state", "State", 130, true),
    t("truckNo", "Truck no", 130, true),
    t("transporter", "Transporter", 200, true),
    t("lrNoDt", "LR no and date", 160),
    t("contractNo", "Contract no", 170, true),
    n("lines", "Lines", 80),
    n("quantity", "Quantity"),
    n("invoiceValue", "Invoice value", 140),
    n("serials", "Valve serials", 120), // read from the Valve Serial No register by invoice no; never written here
    t("serialNos", "Serial nos", 260),
  ],
};
