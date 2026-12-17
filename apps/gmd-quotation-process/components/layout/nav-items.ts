// Single source of truth for the top nav.
// An entry with `items` renders as a dropdown; otherwise it's a plain tab.
// To move a page, cut/paste its line between groups or to the top level.
export type NavLink = { label: string; href: string; external?: boolean; adminOnly?: boolean };
export type NavGroup = { label: string; items: NavLink[] };
export type NavEntry = NavLink | NavGroup;

export const NAV: NavEntry[] = [
  { label: "Quotations", href: "/" },
  {
    label: "Contracts",
    items: [
      { label: "Contract Review", href: "/contract_review" },
      { label: "Drawings", href: "/drawings" },
      { label: "Drawing Follow-ups", href: "/drawing_followups" },
      { label: "Stock Allocation", href: "/stock_allocation" },
      { label: "Indent Checking", href: "/indent_listing" },
      { label: "BIS Status", href: "/bis-status" },
      { label: "Order Status", href: "/order_status" },
      { label: "Ready to Bill", href: "/ready_to_bill" },
      { label: "Inspection Calls", href: "/inspection_calls" },
      { label: "Utility Approvals", href: "/utility_approvals" },
      { label: "Logistics", href: "/logistics" },
      { label: "Sales Register", href: "/sales_register" },
      { label: "Execution Registers", href: "/execution_registers" },
      { label: "Inspection Reports", href: "/inspection_reports" },
      { label: "Valve Serial No", href: "/valve_serial" },
    ],
  },
  {
    label: "Materials",
    items: [
      { label: "Raw Material", href: "/raw_material" },
      { label: "Physical Stock", href: "/physical_stock" },

      { label: "Actuator & Gearbox Mapping", href: "/actuator_mapping" },
      { label: "Purchases & Pending Receipts", href: "/v2/purchase" },

      { label: "Service / Work Orders", href: "/service_orders" },
      { label: "FG BOM", href: "/bom" },
      { label: "Auto BOM", href: "/bom/auto", adminOnly: true },
      { label: "Supply History", href: "/supply_history" },
      { label: "PBG", href: "/pbg" },
      { label: "Performance Certificates", href: "/performance_certificates" },
    ],
  },
  { label: "Technical", href: "/technical" },
  {
    label: "Masters",
    items: [
      { label: "Overview", href: "/masters" },
      { label: "Audit Log", href: "/masters/audit" },
    ],
  },
  { label: "Docket Follow Up", href: "/docket_follow_up" },
  {
    label: "More",
    items: [
      { label: "Debtors", href: "/debtors" },
      { label: "LC and BOE", href: "/lc-boe" },
      { label: "Daily Accounts Summary", href: "/accounts-summary" },
      { label: "Debtor Reminders", href: "/debtor-reminders" },
      { label: "Creditors", href: "/creditors" },
      { label: "Adjustment Entries Pending", href: "/adjustments_pending" },
      { label: "WhatsApp & Auto Quotation", href: "/whatsapp", adminOnly: true },
      { label: "Upload Image", href: "/upload-image" },
      { label: "Data Sources", href: "/data-sources" },
      { label: "GEM Bid & RA", href: "http://192.168.1.190:6012/", external: true },
      { label: "Tenders", href: "https://gmd-tender-dashboard-v2.vercel.app/tenders", external: true },
    ],
  },
];

export const isGroup = (e: NavEntry): e is NavGroup => "items" in e;

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
}
