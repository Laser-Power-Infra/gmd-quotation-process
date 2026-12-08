/**
 * Link the GMD documents from Puja's "Mail Documents Mapping" sheet (tab
 * "→ Asmita Mallick") to their dockets as attachments (name + Drive link).
 * The files are already on Drive; nothing is uploaded or copied.
 *
 * The sheet carries no docket no. for GMD rows, so the docket is read from the
 * offer PDFs travelling in the same mail ("…_GMD_2026_27_340.pdf" -> docket
 * GMD/2026-27/340), first within the same mail, then within the same subject.
 * A mail the app already linked to a docket (follow-up sync) counts the same way.
 * A row whose mail/subject points at no docket, or at several, is reported
 * and left alone.
 *
 * Dry run by default. Pass --apply to write. Safe to re-run: a file already on
 * the docket (same name or same Drive file) is skipped.
 */
import "dotenv/config";
import { sheets as googleSheets } from "@googleapis/sheets";
import { prisma } from "@/lib/prisma";
import { getOAuthClient } from "@/lib/googleAuth";

const SHEET_ID = "1589ghckqGydZe-yiPstvdaPGWGr-cCu9xIyusa0Y8N8";
const TAB = "→ Asmita Mallick";
const APPLY = process.argv.includes("--apply");

const OFFER_PDF = /GMD_(\d{4})_(\d{2})_(\d+)/i;
export const docketFromFileName = (name: string): string | null => {
  const m = OFFER_PDF.exec(name);
  return m ? `GMD/${m[1]}-${m[2]}/${m[3]}` : null;
};
export const driveId = (url: string): string | null => /\/d\/([a-zA-Z0-9_-]+)/.exec(url)?.[1] ?? null;
// ".../#all/1a20db1d0eaaed6c" -> "1a20db1d0eaaed6c"
export const mailId = (link: string): string => link.split("/").pop() ?? "";
// "X (1).pdf" is a re-download of "X.pdf": treat them as one file.
const fileKey = (n: string) => n.trim().toLowerCase().replace(/ \(\d+\)(?=\.\w+$)/, "");
const subjectKey = (s: string) => s.replace(/^((re|fwd?):\s*)+/i, "").replace(/\s+/g, " ").trim().toUpperCase();

async function main() {
  const sheets = googleSheets({ version: "v4", auth: getOAuthClient() });
  const res = await sheets.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `'${TAB}'!A3:M` });
  // Columns: 1 Company, 4 File name, 6 Mail subject, 10 Drive link, 12 Mail link
  const rows = (res.data.values ?? []).map((r) => r.map(String)).filter((r) => r[1] === "GMD" && r[4] && r[10]);

  const byMail = new Map<string, Set<string>>();
  const bySubject = new Map<string, Set<string>>();
  const note = (m: Map<string, Set<string>>, k: string, d: string) => (m.get(k) ?? m.set(k, new Set()).get(k)!).add(d);
  for (const r of rows) {
    const d = docketFromFileName(r[4]);
    if (!d) continue;
    note(byMail, r[12], d);
    note(bySubject, subjectKey(r[6]), d);
  }

  // The app's own mail -> docket links (follow-up sync, auto-created dockets): a mail with no offer PDF still finds its docket.
  const linked = new Map<string, string>();
  for (const t of await prisma.docketQuotationThread.findMany({ where: { docketNo: { startsWith: "GMD/" } }, select: { threadId: true, docketNo: true } })) linked.set(t.threadId, t.docketNo!);
  for (const e of await prisma.enquiry.findMany({ where: { sourceThreadId: { not: null } }, select: { sourceThreadId: true, docketNumber: true } })) linked.set(e.sourceThreadId!, e.docketNumber);
  for (const r of rows) {
    const d = linked.get(mailId(r[12]));
    if (!d) continue;
    note(byMail, r[12], d);
    note(bySubject, subjectKey(r[6]), d);
  }

  const dockets = new Map(
    (await prisma.enquiry.findMany({ select: { id: true, docketNumber: true, attachments: { select: { name: true, url: true } } } }))
      .map((e) => [e.docketNumber, e]),
  );

  // Fallback when the mail carries no offer PDF: the docket whose saved mail
  // snapshot ("Gmail - Fwd_ <subject>.pdf") is for this subject, if exactly one.
  const alnum = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const snapshots = [...dockets.values()].flatMap((e) =>
    e.attachments.filter((a) => a.name.startsWith("Gmail - ")).map((a) => ({ docket: e.docketNumber, key: alnum(a.name) })),
  );
  const bySnapshot = (subject: string): Set<string> | undefined => {
    const k = alnum(subjectKey(subject));
    const hit = new Set(snapshots.filter((s) => k.length > 12 && s.key.includes(k)).map((s) => s.docket));
    return hit.size ? hit : undefined;
  };

  const toAdd: { enquiryId: string; docket: string; name: string; url: string }[] = [];
  const seen = new Set<string>();
  const skipped: Record<string, string[]> = {};
  const skip = (why: string, r: string[]) => (skipped[why] ??= []).push(`${r[4]}  <-  ${subjectKey(r[6]).slice(0, 70)}`);

  for (const r of rows) {
    const name = r[4].trim();
    // The app generated these itself; they are the offer, not an enquiry document.
    if (docketFromFileName(name)) { skip("our own offer PDF", r); continue; }
    const cands = byMail.get(r[12]) ?? bySubject.get(subjectKey(r[6])) ?? bySnapshot(r[6]);
    if (!cands) { skip("no docket found for this mail", r); continue; }
    if (cands.size > 1) { skip(`several dockets possible (${[...cands].join(", ")})`, r); continue; }
    const docket = [...cands][0];
    const enq = dockets.get(docket);
    if (!enq) { skip(`docket ${docket} is not in the app`, r); continue; }
    const id = driveId(r[10]);
    const has = enq.attachments.some((a) => fileKey(a.name) === fileKey(name) || (id && a.url.includes(id)));
    const key = `${docket}|${fileKey(name)}`;
    if (has || seen.has(key)) { if (has) skip("already on the docket", r); continue; }
    seen.add(key);
    toAdd.push({ enquiryId: enq.id, docket, name, url: r[10] });
  }

  console.log(`GMD rows in sheet: ${rows.length}`);
  console.log(`\n${APPLY ? "ADDING" : "WOULD ADD"} ${toAdd.length} document link(s):`);
  for (const a of toAdd) console.log(`  ${a.docket}  ${a.name}`);
  for (const [why, list] of Object.entries(skipped)) {
    const uniq = [...new Set(list)];
    console.log(`\nSKIPPED - ${why}: ${list.length} row(s), ${uniq.length} distinct`);
    for (const l of uniq) console.log(`  ${l}`);
  }

  if (APPLY && toAdd.length) {
    await prisma.attachment.createMany({ data: toAdd.map(({ enquiryId, name, url }) => ({ enquiryId, name, url })) });
    console.log(`\nWrote ${toAdd.length} attachment row(s).`);
  } else if (!APPLY) {
    console.log("\nDry run. Nothing written. Pass --apply to write.");
  }
  await prisma.$disconnect();
}

// Self-check of the two parsers, then run.
if (docketFromFileName("ODISHA_KALPATARU_PROJECTS_INTERNATIONAL_LIMITED_GMD_2026_27_340.pdf") !== "GMD/2026-27/340" ||
    docketFromFileName("PRICE FORMAT,ARV.pdf") !== null ||
    driveId("https://drive.google.com/file/d/1LBy8iSOBQa_t2/view?usp=drivesdk") !== "1LBy8iSOBQa_t2" ||
    mailId("https://mail.google.com/mail/u/0/#all/1a20db1d0eaaed6c") !== "1a20db1d0eaaed6c") {
  throw new Error("parser self-check failed");
}
main().catch((e) => { console.error(e); process.exit(1); });
