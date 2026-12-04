// Shared master audit trail: diff two plain objects into MasterAuditLog rows.
// Pure and DB-free so any master (db-quotation or db-tender host) can call it.

export type MasterAction = "create" | "update" | "deactivate" | "reactivate" | "delete";

export interface AuditEntry {
  master: string;
  recordKey: string;
  action: MasterAction;
  field: string | null;
  oldValue: string | null;
  newValue: string | null;
  by: string;
  at: Date;
}

export interface MasterChange {
  /** "utility" | "customer" | "employee" | "holiday" | "transit" | "notifRule" | "valveAttr" | "flange" | "callSetting" */
  master: string;
  recordKey: string;
  by: string;
  /** null = the record is being created. */
  before: Record<string, unknown> | null;
  /** null = the record is being deleted. */
  after: Record<string, unknown> | null;
  /** Defaults to now. */
  at?: Date;
}

/** Anything with a Prisma-like `masterAuditLog.createMany`: a client or a transaction. */
export interface AuditDb {
  masterAuditLog: { createMany(args: { data: AuditEntry[] }): Promise<unknown> };
}

const str = (v: unknown): string | null =>
  v === null || v === undefined ? null : v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);

/** The rows one save writes: a single "create", else one row per changed field plus deactivate/reactivate when `active` flips. */
export function diffMaster({ master, recordKey, by, before, after, at = new Date() }: MasterChange): AuditEntry[] {
  const row = (action: MasterAction, field: string | null, oldValue: string | null, newValue: string | null): AuditEntry => ({
    master, recordKey, action, field, oldValue, newValue, by, at,
  });
  if (!after) return [row("delete", null, null, null)];
  if (!before) return [row("create", null, null, null)];
  const out: AuditEntry[] = [];
  for (const field of Object.keys(after)) {
    const o = str(before[field]);
    const n = str(after[field]);
    if (o === n) continue;
    if (field === "active" && typeof after.active === "boolean") out.push(row(after.active ? "reactivate" : "deactivate", null, null, null));
    else out.push(row("update", field, o, n));
  }
  return out;
}

/** Writes the diff in the caller's transaction; no rows when nothing changed. Returns the rows written. */
export async function logMasterChange(db: AuditDb, change: MasterChange): Promise<AuditEntry[]> {
  const data = diffMaster(change);
  if (data.length) await db.masterAuditLog.createMany({ data });
  return data;
}
