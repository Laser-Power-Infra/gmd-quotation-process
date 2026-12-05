/**
 * One-time import of the "GMD Utility Approval Master" Google Sheet into the Utility Approvals module (tender DB).
 * After it the app is the master: the sheet is not read again.
 *
 * - Tabs read: UTILITY APPROVAL MASTER, PROJECT & SCHEME APPROVALS, FOLLOW-UP TRACKER, APPLICATION LOG (as
 *   follow-ups A01, A02, ...), PUJA ACTION LIST. Not read: RENEWAL PREP - ROSHANI, READ ME.
 * - Only creates rows that are not there yet (by SL / follow-up ID / #). It never overwrites a row, so it is safe to
 *   re-run and cannot undo edits made in the app.
 * - Dates are dd-Mmm-yyyy in the sheet. Text that is not a date ("After F02", "Not recorded") is kept: it is added
 *   to the row's remarks with its column name, and listed in the dry run.
 *
 * Usage:
 *   npx tsx scripts/import-utility-approvals.ts            # dry run
 *   npx tsx scripts/import-utility-approvals.ts --apply
 */
import "dotenv/config";
import { sheets as googleSheets } from "@googleapis/sheets";
import { prisma } from "@gmd/db-tender";
import { applicationStatusOf, FOLLOW_UP_STATUSES, parseSheetDay, PUJA_STATUSES } from "@gmd/utility-approvals/rules";
import { getOAuthClient } from "../lib/googleAuth";

const APPLY = process.argv.includes("--apply");
const SHEET_ID = "1QvnVDceF7TttDqEB41WyMIBlMINb8MxjhyxftJ_WNwY";

type SheetRow = Record<string, string>;
const notes: string[] = [];

/** Rows of one tab keyed by header text (trimmed, upper-cased); blank rows dropped. */
async function rowsOf(tab: string): Promise<SheetRow[]> {
  const res = await googleSheets({ version: "v4", auth: getOAuthClient() }).spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `'${tab}'!A:AZ` });
  const [header = [], ...body] = (res.data.values ?? []) as string[][];
  const keys = header.map((h) => String(h).trim().toUpperCase());
  return body.filter((r) => r.some((v) => String(v ?? "").trim())).map((r) => Object.fromEntries(keys.map((k, i) => [k, String(r[i] ?? "").trim()])));
}

const text = (v: string | undefined) => (v && v !== "—" ? v : null);
/** A column whose header starts with `prefix` (e.g. "PORTAL CHECK (4-Dec-2026)"). */
const starts = (r: SheetRow, prefix: string) => text(Object.entries(r).find(([k]) => k.startsWith(prefix))?.[1]);

/** Parses the row's day columns; text that is not a date goes to `extra` as "<Column>: <text>". */
function days<K extends string>(r: SheetRow, where: string, cols: Record<K, string>): { day: Record<K, string | null>; extra: string } {
  const day = {} as Record<K, string | null>, extra: string[] = [];
  for (const [key, header] of Object.entries(cols) as [K, string][]) {
    const raw = text(r[header]);
    day[key] = parseSheetDay(raw);
    if (raw && !day[key]) {
      extra.push(`${header[0]}${header.slice(1).toLowerCase()}: ${raw}`);
      notes.push(`${where}: ${header} "${raw}" is not a date, kept in remarks`);
    }
  }
  return { day, extra: extra.join("; ") };
}
const join = (...parts: (string | null)[]) => parts.filter(Boolean).join(" | ") || null;
const oneOf = <T extends string>(options: readonly T[], v: string | null, where: string): T => {
  const hit = options.find((o) => o.toLowerCase() === (v ?? "").toLowerCase());
  if (!hit) notes.push(`${where}: status "${v ?? ""}" is not one of ${options.join(" / ")}, set to ${options[0]}`);
  return hit ?? options[0];
};

async function main() {
  const [master, projects, followUps, applications, puja] = await Promise.all(
    ["UTILITY APPROVAL MASTER", "PROJECT & SCHEME APPROVALS", "FOLLOW-UP TRACKER", "APPLICATION LOG", "PUJA ACTION LIST"].map(rowsOf),
  );

  const approvals = master.filter((r) => Number(r.SL) > 0 && r["UTILITY CODE"]).map((r) => {
    const { day, extra } = days(r, `Master SL ${r.SL}`, { firstApproval: "FIRST APPROVAL", validTill: "VALID TILL", applicationDate: "APPLICATION DATE", nextFollowUpDate: "NEXT FOLLOW-UP DATE" });
    const online = starts(r, "RENEWAL / APPLICATION ONLINE");
    const fee = Number((r["FEE PAID (RS)"] ?? "").replace(/,/g, ""));
    return {
      sl: Number(r.SL), utilityCode: r["UTILITY CODE"], utilityName: r["UTILITY (STANDARD NAME)"] || r["UTILITY CODE"], state: text(r.STATE), approvalType: text(r["APPROVAL TYPE"]),
      scope: text(r["APPROVED ITEMS / SCOPE"]), ...day, applicationMode: text(r["APPLICATION MODE"]), portalContact: text(r["PORTAL / CONTACT"]),
      applicationStatus: applicationStatusOf(r["APPLICATION STATUS"]), applicationNote: text(r["APPLICATION STATUS"]), applicationRefNo: text(r["APPLICATION REF NO"]),
      feePaid: r["FEE PAID (RS)"] && Number.isFinite(fee) ? fee : null, nextAction: text(r["NEXT ACTION"]), remarks: join(text(r["SOURCE / REMARKS"]), extra),
      letterLinks: text(r["APPROVAL LETTER LINK(S)"]), schemeProjects: text(r["SCHEME / PROJECTS WHERE USED"]), portalsVisible: text(r["PORTALS WHERE OUR APPROVAL IS VISIBLE"]),
      portalCheck: starts(r, "PORTAL CHECK"), renewalOnline: !online ? null : /^yes/i.test(online) ? "Yes" : /^no\b/i.test(online) ? "No" : "Unverified", renewalRoute: online,
      agentCanDo: text(r["CAN CLAUDE DO IT?"]), pujaIntervention: text(r["PUJA INTERVENTION REQUIRED?"]), pujaAction: text(r["WHAT PUJA MUST DO"]), followUpOwner: text(r["FOLLOW-UP OWNER"]),
      updatedBy: "sheet import",
    };
  });

  const projectRows = projects.filter((r) => Number(r.SL) > 0 && r["SCHEME / PROJECT"]).map((r) => {
    const { day, extra } = days(r, `Project SL ${r.SL}`, { approvedOn: "APPROVED ON" });
    return {
      sl: Number(r.SL), utilityCode: text(r["UTILITY CODE"]), utilityName: text(r["UTILITY / AUTHORITY"]), state: text(r.STATE), scheme: r["SCHEME / PROJECT"], contractor: text(r["CONTRACTOR (CLIENT)"]),
      poRef: text(r["PO / REF"]), whatApproved: text(r["WHAT WAS APPROVED"]), ...day, approvedBy: text(r["APPROVED BY / LETTER"]), copyLink: text(r["COPY LINK / WHERE"]),
      source: join(text(r.SOURCE), extra), status: text(r.STATUS), nextAction: text(r["NEXT ACTION"]), updatedBy: "sheet import",
    };
  });

  const followUpRows = [
    ...followUps.filter((r) => r.ID && r.ACTION).map((r) => {
      const { day, extra } = days(r, `Follow-up ${r.ID}`, { dateRaised: "DATE RAISED", dueDate: "DUE DATE", nextFollowUp: "NEXT FOLLOW-UP" });
      return {
        ref: r.ID, ...day, utilityCode: text(r["UTILITY CODE"]), item: text(r["UTILITY / ITEM"]), action: r.ACTION, who: text(r.WHO), mode: text(r.MODE),
        status: oneOf(FOLLOW_UP_STATUSES, text(r.STATUS), `Follow-up ${r.ID}`), lastUpdate: text(r["LAST UPDATE"]), remarks: join(text(r.REMARKS), extra), updatedBy: "sheet import",
      };
    }),
    // Application log rows become follow-ups A01, A02, ...: the application history of an approval.
    ...applications.filter((r) => r["UTILITY CODE"] && r.DATE).map((r, i) => {
      const ref = `A${String(i + 1).padStart(2, "0")}`;
      const { day, extra } = days(r, `Application ${ref}`, { dateRaised: "DATE", nextFollowUp: "FOLLOW-UP DATE" });
      const type = r["TYPE (NEW / RENEWAL)"] || "Application";
      return {
        ref, ...day, dueDate: null, utilityCode: r["UTILITY CODE"], item: `${r.UTILITY} – ${type} application`,
        action: `${type} application by ${r["MODE (PORTAL / EMAIL / LETTER)"] || "-"} to ${r["PORTAL / ADDRESS"] || "-"}`, who: text(r["SUBMITTED BY"]), mode: text(r["MODE (PORTAL / EMAIL / LETTER)"]),
        status: /approved|rejected|closed|done/i.test(r.STATUS ?? "") ? ("Done" as const) : ("Open" as const),
        lastUpdate: join(text(r.STATUS), text(r["ACKNOWLEDGEMENT / APPLICATION NO"]) && `Ack / application no: ${r["ACKNOWLEDGEMENT / APPLICATION NO"]}`, text(r["FEE PAID (RS)"]) && `Fee paid Rs ${r["FEE PAID (RS)"]}`, text(r["FEE RECEIPT LINK"]) && `Fee receipt: ${r["FEE RECEIPT LINK"]}`, text(r["DOCUMENTS SUBMITTED (DRIVE LINK)"]) && `Documents: ${r["DOCUMENTS SUBMITTED (DRIVE LINK)"]}`),
        remarks: join(text(r.REMARKS), extra), updatedBy: "sheet import",
      };
    }),
  ];

  const pujaRows = puja.filter((r) => Number(r["#"]) > 0 && r["WHAT YOU NEED TO DO"]).map((r) => {
    const { day, extra } = days(r, `Puja action ${r["#"]}`, { dueBy: "BY" });
    return { no: Number(r["#"]), what: r["WHAT YOU NEED TO DO"], why: join(text(r.WHY), extra), ...day, reply: text(r["YOUR REPLY"]), status: oneOf(PUJA_STATUSES, text(r.STATUS), `Puja action ${r["#"]}`), updatedBy: "sheet import" };
  });

  for (const n of notes) console.log(`NOTE  ${n}`);
  console.log(`
Read from the sheet: ${approvals.length} approvals, ${projectRows.length} project approvals, ${followUpRows.length} follow-ups, ${pujaRows.length} Puja actions.`);

  const [haveSl, haveProjectSl, haveRef, haveNo] = await Promise.all([
    prisma.utilityApproval.findMany({ select: { sl: true } }).then((x) => new Set(x.map((r) => r.sl))),
    prisma.utilityProjectApproval.findMany({ select: { sl: true } }).then((x) => new Set(x.map((r) => r.sl))),
    prisma.utilityFollowUp.findMany({ select: { ref: true } }).then((x) => new Set(x.map((r) => r.ref))),
    prisma.utilityPujaAction.findMany({ select: { no: true } }).then((x) => new Set(x.map((r) => r.no))),
  ]);
  const newApprovals = approvals.filter((r) => !haveSl.has(r.sl));
  const newProjects = projectRows.filter((r) => !haveProjectSl.has(r.sl));
  const newFollowUps = followUpRows.filter((r) => !haveRef.has(r.ref));
  const newPuja = pujaRows.filter((r) => !haveNo.has(r.no));

  console.log(`\n${APPLY ? "Creating" : "Dry run, would create"}:`);
  console.log(`  approvals          ${newApprovals.length} of ${approvals.length} in the sheet`);
  console.log(`  project approvals  ${newProjects.length} of ${projectRows.length}`);
  console.log(`  follow-ups         ${newFollowUps.length} of ${followUpRows.length} (incl. application log)`);
  console.log(`  Puja actions       ${newPuja.length} of ${pujaRows.length}`);
  if (!APPLY) return void console.log("\nNothing written. Re-run with --apply.");

  await prisma.$transaction(async (tx) => {
    await tx.utilityApproval.createMany({ data: newApprovals });
    await tx.utilityProjectApproval.createMany({ data: newProjects });
    await tx.utilityPujaAction.createMany({ data: newPuja });
    for (const f of newFollowUps) {
      const row = await tx.utilityFollowUp.create({ data: f });
      await tx.utilityFollowUpLog.create({ data: { followUpId: row.id, ref: row.ref, utilityCode: row.utilityCode, status: row.status, lastUpdate: row.lastUpdate, nextFollowUp: row.nextFollowUp, remarks: row.remarks, by: "sheet import" } });
    }
  });
  console.log("\nDone.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
