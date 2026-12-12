/**
 * Scheduled job — nightly product cost DRY RUN (Puja 12-12-2026).
 *
 * `runNightly()` (`lib/productCost/run.ts`): reads CONSOLIDATED_VALVES, Tina's rate list and the actuator master,
 * works out old cost -> new cost with flags for the Raw Material master, stores the run (ProductCostRun) and mails
 * the flags to settings FLAG_MAIL_TO. It NEVER writes a cost or the sheet: Apply is a button on
 * /raw_material/product_cost, run by a person on a dry run younger than DRY_RUN_MAX_AGE_HOURS.
 *
 * Run by ofelia daily at 02:30 IST (21:00 UTC).
 */
import { runNightly } from "@/lib/productCost/run";
import { JobAlreadyRunningError, runningJobs as inFlight } from "./job-latch";
import { recordJobRun } from "./job-heartbeat";

export type ScheduledProductCostResult = {
  success: boolean; job: "product-cost"; startedAt: string; elapsedMs: number;
  steps: { dryRun?: Awaited<ReturnType<typeof runNightly>> };
};

export async function runScheduledProductCost(): Promise<ScheduledProductCostResult> {
  const job = "product-cost" as const;
  if (inFlight.has(job)) throw new JobAlreadyRunningError(job);
  inFlight.add(job);
  const startedAtMs = Date.now();
  const startedAt = new Date(startedAtMs).toISOString();
  try {
    console.log(`\n########## [SCHEDULER] ${job} start ${startedAt} ##########`);
    const dryRun = await runNightly();
    const elapsedMs = Date.now() - startedAtMs;
    console.log(`[scheduler] ${job} finished in ${elapsedMs}ms — run=${dryRun.runId} changes=${dryRun.summary.changes} flagged=${dryRun.summary.flagged} mailed=${dryRun.mailed}${dryRun.mailError ? ` (${dryRun.mailError})` : ""}`);
    await recordJobRun(job, dryRun.summary.quotesRead);
    return { success: true, job, startedAt, elapsedMs, steps: { dryRun } };
  } finally {
    inFlight.delete(job);
  }
}
