import "server-only";
import { prisma } from "@/lib/prisma";
import { enquiryThreadFields, type GmailThread } from "@/lib/docketThreadLink";

/**
 * Client mail conversations straight from Gmail (n8n "Mail service", type gmd_read_threads), saved next to the ones the
 * Match Emails Portal brings. That portal had stopped around 14 Dec 2026, and without the enquiry mail an offer cannot
 * reply to it. Rows saved here are not docket requests (isGmdClient false) until the portal (Email-Dashboard repo,
 * docketQuotationSync.js, upsert on thread_id) writes its own verdict over them.
 */
export interface ThreadSearch { emails: string[]; days: number }

function serviceUrl(): string | null {
  const own = process.env.N8N_MAIL_SERVICE_URL;
  if (own) return own;
  const docket = process.env.N8N_DOCKET_WEBHOOK_URL;
  return docket && /\/webhook\/[^/?]+$/.test(docket) ? docket.replace(/[^/]+$/, "mail-service") : null;
}

/** Saves new conversations and newer mails of known ones. Never throws; null when Gmail could not be read. */
export async function importClientThreads(searches: ThreadSearch[]): Promise<{ read: number; saved: number } | null> {
  const wanted = searches.filter((s) => s.emails.length);
  if (!wanted.length) return { read: 0, saved: 0 };
  const url = serviceUrl();
  const key = process.env.N8N_MAIL_SERVICE_KEY;
  if (!url || !key) return null;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": key },
      body: JSON.stringify({ type: "gmd_read_threads", searches: wanted }),
      signal: AbortSignal.timeout(90_000),
    });
    const json = (await res.json().catch(() => null)) as { threads?: GmailThread[] } | null;
    if (!res.ok || !Array.isArray(json?.threads)) throw new Error(`Mail service answered ${res.status}`);
    const threads = json.threads.filter((t) => t && /^[0-9a-f]{12,20}$/i.test(t.threadId) && !Number.isNaN(Date.parse(t.date)));
    const known = new Map((await prisma.docketQuotationThread.findMany({
      where: { threadId: { in: threads.map((t) => t.threadId) } }, select: { threadId: true, msgCount: true, date: true, docketNo: true },
    })).map((r) => [r.threadId, r]));
    let saved = 0;
    for (const t of threads) {
      const row = known.get(t.threadId);
      const { docketNo, ...fields } = enquiryThreadFields(t);
      const names = docketNo ? { docketNo, pendingDocket: false, aiIsNewDocket: false, docketStatus: "RESOLVED" } : {};
      if (!row) {
        await prisma.docketQuotationThread.create({ data: { threadId: t.threadId, mailType: "QUOTATION", isGmdClient: false, ...fields, ...names } });
      } else if (t.msgCount > row.msgCount || fields.date.getTime() > (row.date?.getTime() ?? 0) + 60_000) {
        // File names and links stay as the portal saved them: it stores the files on Drive, this does not.
        const { attachNames, attachLinks, ...mail } = fields;
        await prisma.docketQuotationThread.update({ where: { threadId: t.threadId }, data: { ...mail, ...(row.docketNo ? {} : names) } });
      } else continue;
      saved++;
    }
    return { read: threads.length, saved };
  } catch (e) {
    console.error("[gmail-threads]", e);
    return null;
  }
}
