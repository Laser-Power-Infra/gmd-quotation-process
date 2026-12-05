/**
 * Scheduled job: Utility Approvals reminders (Mon-Sat 09:45 IST).
 *
 * Logic lives in `@gmd/utility-approvals/server`. With the "Sending" setting off (the default) it only builds and
 * logs the messages. WhatsApp goes on the RabbitMQ queue `WHATSAPP_QUEUE` (`RABBITMQ_URL`); mail goes through SMTP.
 */

import { runUtilityReminders, type RunResult } from "@gmd/utility-approvals/server";
import { isSmtpConfigured, sendPbgMail } from "@/lib/services/mailer";
import { JobAlreadyRunningError } from "./run-gmd-update";
import { recordJobRun } from "./job-heartbeat";

const inFlight = new Set<string>();

export type ScheduledUtilityApprovalsResult = { success: boolean; job: "utility-approvals"; startedAt: string; elapsedMs: number; result: RunResult };

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function sendMail(to: string, subject: string, text: string): Promise<string | null> {
  if (!isSmtpConfigured()) return "SMTP is not set up on the server.";
  const res = await sendPbgMail({ to, subject, text, html: `<pre style="font-family:inherit;white-space:pre-wrap">${escapeHtml(text)}</pre>` });
  return res.ok ? null : (res.error ?? "Mail was not accepted.");
}

export async function runScheduledUtilityApprovals(): Promise<ScheduledUtilityApprovalsResult> {
  const job = "utility-approvals" as const;
  if (inFlight.has(job)) throw new JobAlreadyRunningError(job);
  inFlight.add(job);
  const t0 = Date.now();
  try {
    const result = await runUtilityReminders(sendMail);
    console.log(`[scheduler] ${job} ${JSON.stringify(result)}`);
    await recordJobRun(job, result.messages);
    return { success: true, job, startedAt: new Date(t0).toISOString(), elapsedMs: Date.now() - t0, result };
  } finally {
    inFlight.delete(job);
  }
}
