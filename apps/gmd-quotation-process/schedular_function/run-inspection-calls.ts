/**
 * Scheduled job: inspection-call WhatsApp triggers (Mon-Sat 09:30 IST).
 *
 * Logic lives in `@gmd/inspection-calls/server`. With the "Sending is ON" setting off (the default) it only
 * builds and logs the messages. Sends go on the RabbitMQ queue `WHATSAPP_QUEUE` (`RABBITMQ_URL`), read by the WhatsApp (Evolution) worker.
 */

import { runInspectionCalls, type RunResult } from "@gmd/inspection-calls/server";
import { stockAllocationInputs } from "@/lib/stockAllocationInputs";
import { JobAlreadyRunningError } from "./run-gmd-update";
import { recordJobRun } from "./job-heartbeat";

const inFlight = new Set<string>();

export type ScheduledInspectionCallsResult = { success: boolean; job: "inspection-calls"; startedAt: string; elapsedMs: number; result: RunResult };

export async function runScheduledInspectionCalls(): Promise<ScheduledInspectionCallsResult> {
  const job = "inspection-calls" as const;
  if (inFlight.has(job)) throw new JobAlreadyRunningError(job);
  inFlight.add(job);
  const t0 = Date.now();
  try {
    const result = await runInspectionCalls(stockAllocationInputs);
    console.log(`[scheduler] ${job} ${JSON.stringify(result)}`);
    await recordJobRun(job, result.messages);
    return { success: true, job, startedAt: new Date(t0).toISOString(), elapsedMs: Date.now() - t0, result };
  } finally {
    inFlight.delete(job);
  }
}
