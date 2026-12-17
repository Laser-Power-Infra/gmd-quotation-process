/**
 * Scheduled job — pending docket creation, then duplicate cleanup.
 *
 * Two steps, both with their own containment: `runPendingDocketCreation` creates
 * dockets for new mail, and `runPendingDocketDedupe` deletes pending copies that
 * resolve to the same mail. The second step always runs, even when the first has
 * nothing to create, because older duplicates may still exist.
 *
 * The orchestrator owns an in-flight latch, because ofelia's `no-overlap = true`
 * cannot see a second app instance (or a future manual caller) sharing one
 * database; a concurrent run would allocate the same docket serials twice.
 *
 * Scheduled at :20, between `supply-history` (:15) and `contract-review` (:30),
 * so contract-review's same-hour pass can backfill `contractNo` on the dockets
 * this job creates.
 */

import { runPendingDocketCreation, type PendingDocketCreationResult } from "./docket-creation";
import { runPendingDocketDedupe, type PendingDocketDedupeResult } from "./docket-dedupe";
import { JobAlreadyRunningError } from "./run-gmd-update";
import { runAutoQuotes } from "@/lib/autoQuote-server";
import { runItemBasis } from "@/lib/itemBasis-server";
import { autoLinkDocketThreads } from "@/lib/docketThreadLink-server";
import { syncCrRates } from "@/lib/crRates-server";
import { proposeMissingBoms } from "@/lib/bomChange";
import { runWaMessages } from "@/lib/waMessages-server";
import { recordJobRun } from "./job-heartbeat";
import { runScheduledLedgerSync } from "./ledger-sync";

export type JobName = "docket-creation";

export type ScheduledDocketCreationResult = {
  success: boolean;
  job: JobName;
  startedAt: string;
  elapsedMs: number;
  steps: {
    creation?: PendingDocketCreationResult;
    dedupe?: PendingDocketDedupeResult;
    threadLinks?: Awaited<ReturnType<typeof autoLinkDocketThreads>>;
    itemBasis?: Awaited<ReturnType<typeof runItemBasis>>;
    crRates?: Awaited<ReturnType<typeof syncCrRates>>;
    autoQuote?: Awaited<ReturnType<typeof runAutoQuotes>>;
    bomPropose?: Awaited<ReturnType<typeof proposeMissingBoms>>;
    whatsapp?: Awaited<ReturnType<typeof runWaMessages>>;
    ledger?: { success: boolean } | { error: string };
  };
};

const inFlight = new Set<JobName>();

export type RunDocketCreationOptions = {
  /** Plan and report without writing anything. */
  dryRun?: boolean;
};

/**
 * Materializes dockets for recent `DocketQuotationThread` rows flagged
 * `pendingDocket = true` (today plus `BACKLOG_DAYS` of IST days, because the
 * mail ingestion can lag; one docket per mail, skipped on
 * `Enquiry.sourceThreadId` — see `docket-creation.ts`).
 *
 * A per-docket failure is counted in `steps.creation.failed` and the job still
 * reports `success: true` for the dockets that did land — inspect `failed`
 * rather than the status code alone. A fatal error (the pending query throws)
 * propagates.
 */
export async function runScheduledDocketCreation(
  options: RunDocketCreationOptions = {},
): Promise<ScheduledDocketCreationResult> {
  const job: JobName = "docket-creation";

  if (inFlight.has(job)) {
    throw new JobAlreadyRunningError(job);
  }
  inFlight.add(job);

  const startedAtMs = Date.now();
  const startedAt = new Date(startedAtMs).toISOString();
  const steps: ScheduledDocketCreationResult["steps"] = {};

  try {
    console.log(`\n########## [SCHEDULER] ${job} start ${startedAt} ##########`);

    // Docket made by hand or from a forward: find the client's enquiry mail by its subject line, so every mail replies there (Puja, 17 Dec 2026).
    if (!options.dryRun) steps.threadLinks = await autoLinkDocketThreads();
    // First, so a mail whose docket somebody already made is never docketed again.

    steps.creation = await runPendingDocketCreation({ dryRun: options.dryRun ?? false });
    steps.dedupe = await runPendingDocketDedupe({ dryRun: options.dryRun ?? false });

    // Every new docket's items are decided from its data sheet, else the standard, else past supply: before any BOM or quotation.
    if (!options.dryRun) steps.itemBasis = await runItemBasis();
    // CR rate of every quotation item, before a quotation is planned from it (Puja, 17 Dec 2026).
    if (!options.dryRun) steps.crRates = await syncCrRates();

    // These three sit here because this job is known to run every hour on the live server; `bom-mast` had never run there
    // (Sync Health, 17 Dec 2026). None of them throws; each has its own switch on /whatsapp, off by default.
    if (!options.dryRun) {
      steps.bomPropose = await proposeMissingBoms(job);
      steps.autoQuote = await runAutoQuotes();
      steps.whatsapp = await runWaMessages();
      // Debtors, creditors and advances: hourly, so entries adjusted in the ERP leave the pending list the same day (Puja, 17 Dec 2026).
      steps.ledger = await runScheduledLedgerSync().then((r) => ({ success: r.success }), (e) => ({ error: e instanceof Error ? e.message : String(e) }));
    }

    const elapsedMs = Date.now() - startedAtMs;

    console.log(
      `[scheduler] ${job} finished in ${elapsedMs}ms — pending=${steps.creation.pending} ` +
        `created=${steps.creation.created} failed=${steps.creation.failed} ` +
        `items=${steps.creation.itemsExtracted} withItems=${steps.creation.threadsWithItems} ` +
        `parserHits=${steps.creation.parserHits} aiFallbacks=${steps.creation.aiFallbacks} ` +
        `snapshotFailures=${steps.creation.snapshotFailures} ` +
        `attachmentFetchFailures=${steps.creation.attachmentFetchFailures} ` +
        `dedupeDeleted=${steps.dedupe.deleted}/${steps.dedupe.planned} ` +
        `dedupeSkippedWork=${steps.dedupe.skippedWork} ` +
        `dedupeAmbiguous=${steps.dedupe.skippedAmbiguous} ` +
        `dedupeFailed=${steps.dedupe.failed}`,
    );
    console.log(`########## [SCHEDULER] ${job} done ##########\n`);
    if (!options.dryRun) await recordJobRun(job, steps.creation.pending);

    return { success: true, job, startedAt, elapsedMs, steps };
  } finally {
    // Always release, so a throw cannot wedge the next hourly run.
    inFlight.delete(job);
  }
}
