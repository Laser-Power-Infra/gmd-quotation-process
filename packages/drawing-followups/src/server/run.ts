import "server-only";
import { prisma } from "@gmd/db-tender";
import { buildMails, istDay, parseEmails, type FollowUpMail } from "../rules";
import { assertReady, dueContracts } from "./query";
import { loadSettings } from "./settings";

/** Sends one mail; resolves null when accepted, else the error text. The host app owns SMTP. */
export type MailSender = (mail: FollowUpMail, replyTo: string | null) => Promise<string | null>;
export interface RunResult { day: string; live: boolean; mails: number; sent: number; failed: number; held: number }

/** Mails per run: a wrong bulk edit must not reach every client at once. The rest go in the next run. */
const MAX_MAILS = 25;

export async function previewMails(now = new Date()): Promise<FollowUpMail[]> {
  const { cc } = await loadSettings();
  return buildMails(await dueContracts(now), parseEmails(cc)).slice(0, MAX_MAILS);
}

/**
 * The weekly job: one mail per client for the contracts whose reminder is due. With sending OFF nothing is sent and no
 * reminder is counted; the mails are only logged as DRY_RUN.
 */
export async function runDrawingFollowups(send: MailSender, now = new Date()): Promise<RunResult> {
  await assertReady();
  const { live, replyTo } = await loadSettings();
  const day = istDay(now);
  const mails = await previewMails(now);
  const out: RunResult = { day, live, mails: mails.length, sent: 0, failed: 0, held: 0 };
  for (const mail of mails) {
    const error = live ? await send(mail, replyTo || null) : null;
    const status = !live ? "DRY_RUN" : error ? "FAILED" : "SENT";
    // Counted before anything else can fail, so a sent mail is not repeated by the next run.
    if (status === "SENT") await prisma.drawingFollowUp.updateMany({ where: { contractNo: { in: mail.contracts } }, data: { remindersSent: { increment: 1 }, lastReminderOn: day } });
    await prisma.drawingFollowUpLog.create({ data: { day, status, error, toEmail: mail.to.join(", "), contracts: mail.contracts, subject: mail.subject, body: mail.text } });
    if (status === "SENT") out.sent++;
    else if (status === "FAILED") out.failed++;
    else out.held++;
  }
  return out;
}
