/**
 * Scheduled job — PBG sheet sync.
 *
 * Second step: `syncBgTab()` copies GMD EXECUTION TRACKING, tab BG, into `BankGuarantee` (BG status of Performance
 * Certificates). First step: `syncPbgData()` (`lib/pbg/pbg-data.ts`), the same function the
 * dashboard's Sync button calls (`syncPbgDataAction`), so the two paths cannot
 * drift.
 *
 * Reads the PBG sheet tab and upserts ONLY the sheet-owned columns, keyed on the
 * BG number: `BG_NO`, `BG_AMT`, `CANCELLED_STATUS`, `MARGIN %`, `MARGIN_AMT`
 * and `BENEFICIARY_NAME` → `clientName`. A BG number absent from the DB is
 * inserted; an existing row is updated only where the sheet value is non-blank
 * and differs. A blank (`-`, `--`) never clears a stored value. Nothing is ever
 * deleted, and every other column (PO no., PO date, bankGuarantee, validityOn,
 * …) is left untouched.
 *
 * Run by ofelia on `@every 1h12m` (72 minutes), a cadence a plain cron cannot
 * express. Safe to overlap: `pbgData` is written by no other scheduled job.
 *
 * The job holds the shared "pbg" latch (`job-latch.ts`): the
 * Sync button takes the same latch, so a click during this run is refused
 * instead of inserting a new BG twice (`PbgData` has no unique key).
 */

import { syncPbgData, type PbgSyncResult } from "@/lib/pbg/pbg-data";
import { syncBgTab } from "@/lib/pbg/bgTabSync";
import { JobAlreadyRunningError, runningJobs as inFlight } from "./job-latch";
import { recordJobRun } from "./job-heartbeat";

export type JobName = "pbg";

export type ScheduledPbgResult = {
  success: boolean;
  job: JobName;
  startedAt: string;
  elapsedMs: number;
  steps: {
    sync?: PbgSyncResult;
    bgTab?: { rows: number; skipped: number };
  };
};

export async function runScheduledPbg(): Promise<ScheduledPbgResult> {
  const job: JobName = "pbg";

  if (inFlight.has(job)) {
    throw new JobAlreadyRunningError(job);
  }
  inFlight.add(job);

  const startedAtMs = Date.now();
  const startedAt = new Date(startedAtMs).toISOString();
  const steps: ScheduledPbgResult["steps"] = {};

  try {
    console.log(`\n########## [SCHEDULER] ${job} start ${startedAt} ##########`);

    steps.sync = await syncPbgData();
    steps.bgTab = await syncBgTab();

    const elapsedMs = Date.now() - startedAtMs;

    console.log(
      `[scheduler] ${job} finished in ${elapsedMs}ms — ` +
        `inserted=${steps.sync.inserted} updated=${steps.sync.updated} ` +
        `unchanged=${steps.sync.unchanged} skippedBlankBgNo=${steps.sync.skippedBlankBgNo} bgTabRows=${steps.bgTab.rows}`,
    );
    console.log(`########## [SCHEDULER] ${job} done ##########\n`);
    await recordJobRun(job, steps.sync.totalInSheet);

    return { success: true, job, startedAt, elapsedMs, steps };
  } finally {
    // Always release, so a throw cannot wedge the next hourly run.
    inFlight.delete(job);
  }
}
