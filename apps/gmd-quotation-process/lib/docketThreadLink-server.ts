import "server-only";
import { prisma as tenderPrisma } from "@gmd/db-tender";
import { prisma } from "@/lib/prisma";
import { hasRealDocketNo, isPurchaseOrderMail } from "@/lib/docketPending";
import { extractEmailsFromValue, isExternalEmail } from "@/lib/enquiryEmailParty";
import { isThreadOfDocket, splitDocketList } from "@/lib/docketThreadMatch";
import { importClientThreads } from "@/lib/gmailThreads-server";
import { isUnansweredOffer, pickEnquiryThread, threadStartedAt, type ThreadOption } from "@/lib/docketThreadLink";

/**
 * Docket -> enquiry mail thread, kept in UtilitySetting (`docketThread:<enquiryId>`): the mail import rewrites
 * `docketNo` on the thread, this key survives it.
 */
const PREFIX = "docketThread:";
const DAY = 86_400_000;
/** Dockets the hourly job still tries to link. */
const AUTO_DAYS = 60;

export async function getLinkedThreadId(enquiryId: string): Promise<string | null> {
  return (await tenderPrisma.utilitySetting.findUnique({ where: { key: PREFIX + enquiryId } }))?.value || null;
}

/** enquiryId -> threadId of every docket linked here. */
export async function allLinkedThreads(): Promise<Map<string, string>> {
  const rows = await tenderPrisma.utilitySetting.findMany({ where: { key: { startsWith: PREFIX } }, select: { key: true, value: true } });
  return new Map(rows.filter((r) => r.value).map((r) => [r.key.slice(PREFIX.length), r.value as string]));
}

/** Ties the docket to the thread, and names the docket on the thread so it leaves Pending Dockets. */
export async function linkDocketThread(enquiry: { id: string; docketNumber: string }, threadId: string, by: string): Promise<void> {
  const t = await prisma.docketQuotationThread.findUnique({ where: { threadId }, select: { id: true, docketNo: true } });
  if (!t) throw new Error("That mail thread is not in the app yet.");
  const key = PREFIX + enquiry.id;
  await tenderPrisma.utilitySetting.upsert({ where: { key }, create: { key, value: threadId, updatedBy: by }, update: { value: threadId, updatedBy: by } });
  if (!isThreadOfDocket(t.docketNo, [enquiry.docketNumber])) {
    // One conversation can carry several dockets; a tender reference in this column is not a docket and is replaced.
    const keep = hasRealDocketNo(t.docketNo) ? splitDocketList(t.docketNo) : [];
    const docketNo = [...keep, enquiry.docketNumber].join(", ");
    if (docketNo.length <= 255) {
      await prisma.docketQuotationThread.update({ where: { id: t.id }, data: { docketNo, pendingDocket: false, aiIsNewDocket: false, docketStatus: "RESOLVED" } });
    }
  }
}

type Row = { thread_id: string; subject: string | null; sender: string | null; to_details: unknown; cc_details: unknown; date: Date | null; msg_count: number; docket_no: string | null; attach_names: unknown; body: string };

/** Threads of the last `days` days that carry any of the addresses, in the header or in the mail text. */
async function threadsOf(emails: string[], days: number): Promise<{ row: Row; text: string }[]> {
  if (!emails.length) return [];
  const like = emails.map((e) => `%${e.replace(/([\\%_])/g, "\\$1")}%`);
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT thread_id, subject, sender, to_details, cc_details, date, msg_count, docket_no, attach_names, left(coalesce(body, body_preview, ''), 20000) AS body
    FROM docket_quotation_threads
    WHERE date >= ${new Date(Date.now() - days * DAY)} AND "duplicateOfDocket" IS NULL
      AND lower(coalesce(sender, '') || ' ' || coalesce(to_details::text, '') || ' ' || coalesce(cc_details::text, '') || ' ' || left(coalesce(body, body_preview, ''), 20000)) LIKE ANY(${like}::text[])
    ORDER BY date DESC LIMIT 3000`;
  return rows.map((row) => ({ row, text: row.body.toLowerCase() }));
}

function toOption({ row }: { row: Row }, email: string): ThreadOption {
  const header = [row.sender, row.to_details, row.cc_details].flatMap((v) => extractEmailsFromValue(v)).map((e) => e.toLowerCase());
  return {
    threadId: row.thread_id,
    subject: (row.subject ?? "").trim(),
    startedAt: threadStartedAt(row.thread_id) ?? row.date ?? new Date(0),
    lastAt: row.date,
    msgCount: row.msg_count,
    direct: header.includes(email),
    docketNo: hasRealDocketNo(row.docket_no) ? (row.docket_no ?? "") : "",
  };
}

const usable = (email: string | null) => { const e = (email ?? "").trim().toLowerCase(); return e && isExternalEmail(e) ? e : null; };

/** The client's mail conversations of the last 120 days, newest first: what the Send dialog offers to pick from. */
export async function listThreadOptions(enquiryId: string): Promise<ThreadOption[]> {
  const enquiry = await prisma.enquiry.findUnique({ where: { id: enquiryId }, select: { senderEmail: true } });
  const email = usable(enquiry?.senderEmail ?? null);
  if (!email) return [];
  await importClientThreads([{ emails: [email], days: 60 }]);
  return (await threadsOf([email], 120)).map((t) => toOption(t, email))
    .sort((a, b) => (b.lastAt?.getTime() ?? 0) - (a.lastAt?.getTime() ?? 0)).slice(0, 15);
}

/** `mails`: conversations read from Gmail and saved; null when Gmail could not be read. */
export interface AutoLinkResult { checked: number; linked: string[]; mails: { read: number; saved: number } | null }

/**
 * Links dockets that have no mail thread yet to the client's enquiry mail, when the subject line leaves no doubt.
 * One docket when `enquiryId` is given, else every docket of the last 60 days. Never throws.
 */
export async function autoLinkDocketThreads(opts: { enquiryId?: string } = {}): Promise<AutoLinkResult> {
  const out: AutoLinkResult = { checked: 0, linked: [], mails: null };
  try {
    const all = await prisma.enquiry.findMany({
      where: { createdAt: { gte: new Date(Date.now() - (AUTO_DAYS + 30) * DAY) } },
      select: { id: true, docketNumber: true, senderEmail: true, createdAt: true, sourceThreadId: true },
      orderBy: { createdAt: "asc" },
    });
    const links = await allLinkedThreads();
    // The mail import can blank docketNo again; the kept link puts it back, so the docket's and the order's mails stay together.
    if (!opts.enquiryId && links.size) {
      const threads = await prisma.docketQuotationThread.findMany({ where: { threadId: { in: [...links.values()] } }, select: { threadId: true, docketNo: true } });
      const on = new Map(threads.map((t) => [t.threadId, t.docketNo]));
      const dockets = await prisma.enquiry.findMany({ where: { id: { in: [...links.keys()] } }, select: { id: true, docketNumber: true } });
      for (const d of dockets) {
        const threadId = links.get(d.id)!;
        if (on.has(threadId) && !isThreadOfDocket(on.get(threadId), [d.docketNumber])) await linkDocketThread(d, threadId, "auto");
      }
    }
    // The mails come straight from Gmail: the last 3 days of every docket client, 30 days back for a new docket.
    const fresh = all.filter((e) => (opts.enquiryId ? e.id === opts.enquiryId : !links.has(e.id) && e.createdAt.getTime() >= Date.now() - 4 * DAY));
    const emailsOf = (list: typeof all) => [...new Set(list.map((e) => usable(e.senderEmail)).filter((v): v is string => !!v))].slice(0, 200);
    out.mails = await importClientThreads([{ emails: emailsOf(fresh), days: 30 }, ...(opts.enquiryId ? [] : [{ emails: emailsOf([...all].reverse()), days: 3 }])]);
    const named = await prisma.docketQuotationThread.findMany({ where: { docketNo: { not: null } }, select: { docketNo: true, subject: true, msgCount: true } });
    const namedText = named.filter((n) => !isUnansweredOffer(n)).map((n) => n.docketNo);
    const open = all.filter((e) => !links.has(e.id) && !e.sourceThreadId && usable(e.senderEmail) && !namedText.some((n) => isThreadOfDocket(n, [e.docketNumber])));
    const todo = open.filter((e) => (opts.enquiryId ? e.id === opts.enquiryId : e.createdAt.getTime() >= Date.now() - AUTO_DAYS * DAY));
    out.checked = todo.length;
    if (!todo.length) return out;
    const threads = await threadsOf([...new Set(todo.map((e) => usable(e.senderEmail)!))], AUTO_DAYS + 60);
    const taken = new Set([...links.values(), ...all.map((e) => e.sourceThreadId).filter((v): v is string => !!v)]);
    for (const e of todo) {
      const email = usable(e.senderEmail)!;
      // Two dockets of one client waiting for a thread close together: the subject alone cannot say whose it is.
      if (open.some((o) => o.id !== e.id && usable(o.senderEmail) === email && Math.abs(o.createdAt.getTime() - e.createdAt.getTime()) < 30 * DAY)) continue;
      const options = threads.filter((t) => !taken.has(t.row.thread_id) && !isPurchaseOrderMail({ subject: t.row.subject, attachNames: t.row.attach_names }))
        .map((t) => ({ t, o: toOption(t, email) })).filter(({ t, o }) => o.direct || t.text.includes(email)).map(({ o }) => o);
      const hit = pickEnquiryThread(options, e.createdAt);
      if (!hit) continue;
      await linkDocketThread(e, hit.threadId, "auto");
      taken.add(hit.threadId);
      out.linked.push(e.docketNumber);
    }
  } catch (e) {
    console.error("[docket-thread-link]", e);
  }
  return out;
}
