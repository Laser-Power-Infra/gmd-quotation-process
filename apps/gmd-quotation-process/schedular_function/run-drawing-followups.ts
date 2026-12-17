/**
 * Scheduled job: drawing-approval reminders to clients (Wednesdays 14:41 IST).
 *
 * Logic lives in `@gmd/drawing-followups/server`. With "Client mails" off (the default) it only builds and logs them.
 */

import { runDrawingFollowups, type RunResult } from "@gmd/drawing-followups/server";
import { isSmtpConfigured, sendPbgMail } from "@/lib/services/mailer";
import { recordJobRun } from "./job-heartbeat";
import { withJobLatch } from "./job-latch";

const JOB = "drawing-followups";
export type ScheduledDrawingFollowupsResult = { success: boolean; job: typeof JOB; startedAt: string; elapsedMs: number; result: RunResult };

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function runScheduledDrawingFollowups(): Promise<ScheduledDrawingFollowupsResult> {
  return withJobLatch(JOB, async () => {
    const t0 = Date.now();
    const result = await runDrawingFollowups(async ({ to, cc, subject, text }, replyTo) => {
      if (!isSmtpConfigured()) return "SMTP is not set up on the server.";
      const res = await sendPbgMail({ to, cc, subject, text, replyTo: replyTo ?? undefined, threadKey: `drawing|${[...to].sort().join(",")}|${subject}`, html: `<div style="font-family:Arial,sans-serif;font-size:14px;white-space:pre-wrap">${escapeHtml(text)}</div>` });
      return res.ok ? null : (res.error ?? "Mail was not accepted.");
    });
    console.log(`[scheduler] ${JOB} ${JSON.stringify(result)}`);
    await recordJobRun(JOB, result.mails);
    return { success: result.failed === 0, job: JOB, startedAt: new Date(t0).toISOString(), elapsedMs: Date.now() - t0, result };
  });
}
