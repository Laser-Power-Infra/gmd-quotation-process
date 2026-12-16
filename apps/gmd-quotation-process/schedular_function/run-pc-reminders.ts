/**
 * Performance-certificate reminders, once a day at 10:30 IST Mon-Sat.
 *
 * Logic lives in `@gmd/performance-certificates/server` (`runPcReminders`): it creates PcOrder rows for new supply-history
 * orders, then reminds customers 15 days after a request (max 3, then flags the order to Puja). The mode (dry | test | live)
 * is PcSetting `mode`, seeded dry: rows only, no mail. The latch stops two overlapping runs from mailing twice.
 */

import { runPcReminders, type PcRunResult } from "@gmd/performance-certificates/server";
import { postWhatsApp } from "@gmd/inspection-calls/whatsapp";
import { sendViaMailService } from "@/lib/services/n8nMailService";
import { withJobLatch } from "./job-latch";
import { recordJobRun } from "./job-heartbeat";

export type ScheduledPcRemindersResult = { success: boolean; job: "pc-reminders"; startedAt: string; elapsedMs: number } & PcRunResult;

export async function runScheduledPcReminders(options: { dryRun?: boolean } = {}): Promise<ScheduledPcRemindersResult> {
  const job = "pc-reminders";
  return withJobLatch(job, async () => {
    const started = Date.now();
    const summary = await runPcReminders({ dryRun: options.dryRun, send: sendViaMailService, whatsapp: postWhatsApp });
    console.log(`[scheduler] ${job} ${JSON.stringify(summary)}`);
    if (!options.dryRun && summary.failed === 0) await recordJobRun(job, summary.sent);
    return { success: summary.failed === 0, job, startedAt: new Date(started).toISOString(), elapsedMs: Date.now() - started, ...summary };
  });
}
