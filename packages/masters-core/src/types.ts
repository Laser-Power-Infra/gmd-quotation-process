/** One MasterAuditLog row as the audit page shows it (`at` is an ISO string). */
export interface AuditRow {
  id: string;
  at: string;
  master: string;
  recordKey: string;
  action: string;
  field: string | null;
  oldValue: string | null;
  newValue: string | null;
  by: string;
}

export type ActionResult<T> = { success: true; data: T } | { success: false; error: string };
