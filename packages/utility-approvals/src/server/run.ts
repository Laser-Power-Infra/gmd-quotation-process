import "server-only";
import { prisma } from "@gmd/db-tender";
import { postWhatsApp } from "@gmd/inspection-calls/whatsapp";
import { isDue, mentions, ownerMessage, pujaMessage, samePhone, type DueItem } from "../rules";
import { PUJA } from "../types";
import { istDay, loadCounts } from "./page";
import { loadSettingValues, peopleOf } from "./settings";

/** Sends one mail; resolves null when accepted, else the error text. The host app owns SMTP. */
export type MailSender = (to: string, subject: string, text: string) => Promise<string | null>;

export interface RunResult { day: string; live: boolean; messages: number; sent: number; failed: number; held: number }

const link = () => `${(process.env.APP_BASE_URL ?? "").replace(/\/+$/, "")}/utility_approvals`;

/**
 * The daily job. Each person with a phone or an email in the settings gets at most one WhatsApp and one mail a day:
 * Puja the four counts and her open action list, everyone else the follow-ups and approvals due today or earlier that
 * name them. With sending OFF nothing is sent; every message is logged as DRY_RUN. Nothing is ever queued to the
 * sender's own number.
 */
export async function runUtilityReminders(sendMail?: MailSender, now = new Date()): Promise<RunResult> {
  const today = istDay(now);
  const cfg = await loadSettingValues();
  const live = cfg.live === "true";
  const out: RunResult = { day: today, live, messages: 0, sent: 0, failed: 0, held: 0 };

  const [followUps, approvals, actions, counts, sentToday] = await Promise.all([
    prisma.utilityFollowUp.findMany({ where: { status: { not: "Done" } }, orderBy: { ref: "asc" } }),
    prisma.utilityApproval.findMany({ where: { nextFollowUpDate: { lte: today } }, orderBy: { sl: "asc" }, select: { utilityName: true, followUpOwner: true, nextAction: true, nextFollowUpDate: true } }),
    prisma.utilityPujaAction.findMany({ where: { status: { not: "Done" } }, orderBy: { no: "asc" }, select: { no: true, what: true, dueBy: true } }),
    loadCounts(now),
    prisma.utilityMessageLog.findMany({ where: { day: today, status: "SENT" }, select: { person: true, channel: true } }),
  ]);
  const done = new Set(sentToday.map((m) => `${m.person}|${m.channel}`));

  for (const person of peopleOf(cfg)) {
    let text: string;
    if (person === PUJA) {
      if (!actions.length && !counts.expired && !counts.renewalDue && !counts.waitingOnPuja) continue;
      text = pujaMessage(counts, actions, today, link());
    } else {
      const items: DueItem[] = [
        ...followUps.filter((f) => isDue(f, today) && mentions(f.who, person)).map((f) => ({ title: `${f.ref} ${f.item ?? f.utilityCode ?? ""}`.trim(), action: f.action, on: (f.nextFollowUp || f.dueDate)! })),
        ...approvals.filter((a) => mentions(a.followUpOwner, person)).map((a) => ({ title: a.utilityName, action: a.nextAction ?? "Follow up", on: a.nextFollowUpDate! })),
      ];
      if (!items.length) continue;
      text = ownerMessage(person, items, today, link());
    }

    const phone = cfg[`phone:${person}`], email = cfg[`email:${person}`];
    const sends: [channel: string, to: string, send: () => Promise<string | null>][] = [];
    if (phone) sends.push(["WHATSAPP", phone, () => postWhatsApp(phone, text)]);
    if (email) sends.push(["MAIL", email, () => (sendMail ? sendMail(email, text.split("\n")[0], text) : Promise.resolve("Mail is not set up on the server."))]);
    for (const [channel, to, send] of sends) {
      if (done.has(`${person}|${channel}`)) continue;
      out.messages++;
      let status = "DRY_RUN", error: string | null = null;
      if (channel === "WHATSAPP" && samePhone(to, cfg.sender)) status = "SELF_SKIPPED";
      else if (live) {
        error = await send();
        status = error ? "FAILED" : "SENT";
      }
      await prisma.utilityMessageLog.create({ data: { day: today, person, channel, to, status, error, body: text } });
      if (status === "SENT") out.sent++;
      else if (status === "FAILED") out.failed++;
      else out.held++;
    }
  }
  return out;
}
