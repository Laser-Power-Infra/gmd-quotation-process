/**
 * Debtor payment reminders, every 30 minutes 11:00-17:00 IST Mon-Sat.
 *
 * Logic lives in `@gmd/debtor-reminders/server` (`runDebtorReminders`): it loads open invoices, gates and plans them,
 * logs one DebtorReminder row per invoice + stage per day and, in test / live mode inside the send window, sends
 * through the n8n Mail service. `DEBTOR_REMINDER_MODE` (dry | test | live) defaults to dry: rows only, no mail.
 * The latch stops two overlapping runs from sending the same reminder twice.
 */

import { runDebtorReminders, type RunSummary } from "@gmd/debtor-reminders/server";
import { sendViaMailService } from "@/lib/services/n8nMailService";
import { withJobLatch } from "./job-latch";
import { recordJobRun } from "./job-heartbeat";

export type ScheduledDebtorRemindersResult = { success: boolean; job: "debtor-reminders"; startedAt: string; elapsedMs: number } & RunSummary;

export async function runScheduledDebtorReminders(options: { dryRun?: boolean } = {}): Promise<ScheduledDebtorRemindersResult> {
  const job = "debtor-reminders";
  return withJobLatch(job, async () => {
    const started = Date.now();
    const summary = await runDebtorReminders({ dryRun: options.dryRun, send: sendViaMailService });
    console.log(`[scheduler] ${job} ${JSON.stringify(summary)}`);
    if (!options.dryRun && summary.failed === 0) await recordJobRun(job, summary.sent);
    return { success: summary.failed === 0, job, startedAt: new Date(started).toISOString(), elapsedMs: Date.now() - started, ...summary };
  });
}
