// The masters Puja asked for. A master's task flips `live` to true and adds its page to the nav;
// the /masters progress page ticks from this list.
export interface MasterInfo {
  key: string;
  label: string;
  href: string;
  phase: 1 | 2 | 3;
  live: boolean;
}

export const MASTERS: MasterInfo[] = [
  { key: "audit", label: "Master audit log", href: "/masters/audit", phase: 1, live: true },
  { key: "utility", label: "Utility and approval master", href: "/masters/utilities", phase: 1, live: false },
  { key: "customer", label: "Customer master", href: "/masters/customers", phase: 1, live: false },
  { key: "employee", label: "Employee master", href: "/masters/employees", phase: 1, live: false },
  { key: "holiday", label: "Shift and holiday calendar", href: "/masters/holidays", phase: 1, live: false },
  { key: "transit", label: "Transit-time master", href: "/masters/transit", phase: 1, live: false },
  { key: "callSetting", label: "Call-plan settings", href: "/masters/call-settings", phase: 1, live: false },
  { key: "notifRule", label: "Notification rules", href: "/masters/notification-rules", phase: 1, live: false },
  { key: "valveAttr", label: "Valve attribute master", href: "/masters/valve-attributes", phase: 1, live: false },
  { key: "flange", label: "Flange drilling master", href: "/technical", phase: 1, live: false },
  { key: "purchaseAllocation", label: "Purchase allocations", href: "/v2/purchase", phase: 1, live: false },
];
