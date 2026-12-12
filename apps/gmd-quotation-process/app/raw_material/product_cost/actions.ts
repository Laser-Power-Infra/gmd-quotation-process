"use server";
import { loginRequired, requireAccess } from "@/lib/access";
import { masterUser } from "@/lib/masterUser";
import { applyRun, getRun, latestDryRun, loadSettings, runDry, saveSettings, SETTING_DEFS, type ApplyResult } from "@/lib/productCost/run";
import type { Issue, PlanRow } from "@/lib/productCost/engine";
import { prisma } from "@/lib/prisma";

type Result<T> = { success: true; data: T } | { success: false; error: string };
async function guarded<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try { return { success: true, data: await fn() }; }
  catch (e) { return { success: false, error: e instanceof Error ? e.message : String(e) }; }
}

export type RowFilter = "CHANGE" | "KEPT" | "NO_RATE" | "FLAGGED" | "ALL";
export interface RunHead {
  id: string; mode: string; trigger: string; by: string; startedAt: string; finishedAt: string | null; error: string | null;
  appliedAt: string | null; appliedBy: string | null; summary: Record<string, unknown> | null; ageHours: number | null;
}
export interface RowsPage { head: RunHead; rows: PlanRow[]; total: number; page: number; pageSize: number; counts: Record<RowFilter, number>; issues: Issue[]; writeBacks: number; maxAgeHours: number }

const PAGE = 100;
const head = (r: NonNullable<Awaited<ReturnType<typeof getRun>>>): RunHead => ({
  id: r.id, mode: r.mode, trigger: r.trigger, by: r.by, startedAt: r.startedAt.toISOString(), finishedAt: r.finishedAt?.toISOString() ?? null,
  error: r.error, appliedAt: r.appliedAt?.toISOString() ?? null, appliedBy: r.appliedBy, summary: (r.summary as Record<string, unknown>) ?? null,
  ageHours: r.finishedAt ? (Date.now() - r.finishedAt.getTime()) / 3600_000 : null,
});

/** One page of a dry run's rows, filtered and searched on the server. No run id = the latest dry run. */
export async function loadRows(runId: string | null, filter: RowFilter, q: string, page: number): Promise<Result<RowsPage | null>> {
  return guarded(async () => {
    await requireAccess();
    const id = runId ?? (await latestDryRun())?.id;
    if (!id) return null;
    const r = await getRun(id);
    if (!r) return null;
    const all = r.stored.rows ?? [];
    const match = (x: PlanRow, f: RowFilter) => f === "ALL" || (f === "FLAGGED" ? x.flags.length > 0 : x.status === f);
    const needle = q.trim().toLowerCase();
    const rows = all.filter((x) => match(x, filter) && (!needle || `${x.code} ${x.name} ${x.basis} ${x.flags.join(" ")}`.toLowerCase().includes(needle)));
    const counts = Object.fromEntries((["CHANGE", "KEPT", "NO_RATE", "FLAGGED", "ALL"] as RowFilter[]).map((f) => [f, all.filter((x) => match(x, f)).length])) as Record<RowFilter, number>;
    const p = Math.max(0, page);
    const maxAgeHours = Number((await loadSettings()).DRY_RUN_MAX_AGE_HOURS) || 24;
    return { head: head(r), rows: rows.slice(p * PAGE, (p + 1) * PAGE), total: rows.length, page: p, pageSize: PAGE, counts, issues: r.stored.issues ?? [], writeBacks: r.stored.writeBacks?.length ?? 0, maxAgeHours };
  });
}

export async function listRuns(): Promise<Result<RunHead[]>> {
  return guarded(async () => {
    await requireAccess();
    const runs = await prisma.productCostRun.findMany({ orderBy: { startedAt: "desc" }, take: 20, select: { id: true, mode: true, trigger: true, by: true, startedAt: true, finishedAt: true, error: true, appliedAt: true, appliedBy: true, summary: true, dryRunId: true } });
    return runs.map((r) => ({ id: r.id, mode: r.mode, trigger: r.trigger, by: r.by, startedAt: r.startedAt.toISOString(), finishedAt: r.finishedAt?.toISOString() ?? null, error: r.error, appliedAt: r.appliedAt?.toISOString() ?? null, appliedBy: r.appliedBy, summary: (r.summary as Record<string, unknown>) ?? null, ageHours: null }));
  });
}

export async function startDryRun(): Promise<Result<{ runId: string }>> {
  return guarded(async () => { await requireAccess(); return { runId: (await runDry("MANUAL", await masterUser())).runId }; });
}

export async function applyDryRun(runId: string, codes: string[] | null): Promise<Result<ApplyResult>> {
  // Writes the master: a signed-in user even on the open LAN server (the audit log names them).
  const denied = await loginRequired();
  if (denied) return denied;
  return guarded(async () => { await requireAccess(); return applyRun(runId, codes && codes.length ? codes : null, await masterUser()); });
}

export async function getSettings(): Promise<Result<{ defs: typeof SETTING_DEFS; values: Record<string, string> }>> {
  return guarded(async () => { await requireAccess(); return { defs: SETTING_DEFS, values: await loadSettings() }; });
}

export async function updateSettings(values: Record<string, string>): Promise<Result<{ saved: number; errors: string[] }>> {
  const denied = await loginRequired();
  if (denied) return denied;
  return guarded(async () => { await requireAccess(); return saveSettings(values, await masterUser()); });
}
