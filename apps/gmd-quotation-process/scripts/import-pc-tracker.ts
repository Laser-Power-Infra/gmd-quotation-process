/**
 * Loads the Performance Certificates tracker (Supply History workbook, tabs PC REQUEST TRACKER, PC ANNEXURE ITEMS and
 * MASTER) into PcOrder / PcAnnexureItem. Until sending is live the sheet is the master, and --apply REPLACES all orders
 * with a fresh copy. It refuses once sending is live, a live mail was sent, or a person edited an order in the app.
 *
 * - Columns are found by header name. The sheet's PERIOD ENDED ON is not copied: the period end is last supply + term.
 * - Term text: SupplyHistoryItem.asPerOrderWarrantyPeriod of the same party + PO, or of its invoices, first (the tracker basis is wrong for some
 *   POs, e.g. Kalpataru 2400213732 / 2400272280), else the tracker basis without a leading "As per order:".
 * - Invoices standing under an old and an ERP number (@gmd/performance-certificates/reissued) keep the GD22Y line only:
 *   a row with only old numbers is left out, a mixed row gets its dates, items and quantities from its remaining invoices.
 *
 * Usage:
 *   npx tsx scripts/import-pc-tracker.ts            # dry run (no writes)
 *   npx tsx scripts/import-pc-tracker.ts --apply
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { sheets as googleSheets } from "@googleapis/sheets";
import { hasPo, isSkippedParty, keyOf, norm, parseSheetDate, parseTermMonths, periodEnd, tokens } from "@gmd/performance-certificates/rules";
import { pairReissued } from "@gmd/performance-certificates/reissued";
import { prisma } from "../lib/prisma";
import { getOAuthClient } from "../lib/googleAuth";

const APPLY = process.argv.includes("--apply");
const SHEET_ID = process.env.SUPPLY_HISTORY_SPREADSHEET_ID || "1aONKJmRM1bg14qPvtAoXelBbahUJVwnNs4dVPiEcbWs";
// Puja, 16 Dec 2026. --apply adds these to the stored PcSetting list.
const DEFAULT_SKIP = ["G V P R ENGINEERS LIMITED", "GVPR", "LASER POWER & INFRA", "DALUI VALVES & ENGINEERING", "GM DALUI", "G.M. DALUI", "CEEBUILD", "SUNCITY SHEETS"];
// Edit-log name of the import's own corrections of 15-Dec-2026 (two cancelled invoices, now skipped by the import itself).
const IMPORT_USER = "Import check (Claude)";

type SheetRow = Record<string, string>;
const notes: string[] = [];
let unparseable = 0;

/** Rows of one tab keyed by header text (trimmed, upper-cased); blank rows dropped. */
async function rowsOf(tab: string): Promise<SheetRow[]> {
  const res = await googleSheets({ version: "v4", auth: getOAuthClient() }).spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `'${tab}'!A:AZ`, valueRenderOption: "FORMATTED_VALUE" });
  const [header = [], ...body] = (res.data.values ?? []) as string[][];
  const keys = header.map((h) => String(h).trim().toUpperCase());
  return body.filter((r) => r.some((v) => String(v ?? "").trim())).map((r) => Object.fromEntries(keys.map((k, i) => [k, String(r[i] ?? "").trim()])));
}

/** A cell by header: the exact name, else the header that is the name plus a bracket ("PARTY (EPC / CLIENT)"). */
const cell = (r: SheetRow, name: string): string | null => {
  const v = r[name] ?? Object.entries(r).find(([k]) => k.startsWith(`${name} (`))?.[1];
  return v && !/^[-—–]+$/.test(v) ? v : null;
};
const date = (v: string | null, where: string): Date | null => {
  // an annexure line supplied over a period ("10-May-18 to 21-Dec-18") counts from its last supply date
  const d = parseSheetDate(v?.split(/\s+to\s+/i).at(-1) ?? null);
  if (v && !d) notes.push(`${where}: "${v}" is not a date`), unparseable++;
  return d ? new Date(d) : null;
};
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

function statusOf(text: string | null): { status: string; letterRef: string | null } {
  const letterRef = /GMD\/PC\/[\w/-]+/i.exec(text ?? "")?.[0] ?? null;
  const t = (text ?? "").toLowerCase();
  const status = t.startsWith("request sent") ? "Request sent" : t.startsWith("letter ready") ? "Letter ready" : t.startsWith("skip") ? "Skip" : /^(hold|declined)/.test(t) ? "Hold" : "Pending";
  if (text && status === "Pending" && !/^pending|^performance period running/.test(t)) notes.push(`certificate status "${text}" read as Pending`);
  return { status, letterRef };
}

async function main() {
  const [tracker, annexure, master] = await Promise.all([rowsOf("PC REQUEST TRACKER"), rowsOf("PC ANNEXURE ITEMS"), rowsOf("MASTER")]);

  // MASTER, not SupplyHistoryItem: the synced table misses repeated lines of one item, so its quantities are short.
  const num = (v: string | null) => Number(v?.replace(/,/g, "")) || 0;
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const lines = master.map((r) => ({ invoiceNo: norm(r["INVOICE NO"]), date: r.DATE ?? "", qty: num(cell(r, "QUANTITY")), value: num(cell(r, "VALUE")), item: cell(r, "ITEM NAME") ?? "" }));
  const { pairs, unpaired } = pairReissued(lines);
  if (unpaired.length) notes.push(`CHECK: no old number found for ${unpaired.join(", ")}`);
  const oldOf = new Map([...pairs].map(([o, n]) => [n, o]));
  const keep = (invoices: string | null) => tokens(invoices).filter((t) => !pairs.has(t));
  const datesOf = (invoices: string[]) => lines.filter((l) => invoices.includes(l.invoiceNo)).map((l) => parseSheetDate(l.date)).filter((d): d is string => !!d).sort();
  const qtyByItem = (invoices: string[]) => lines.filter((l) => invoices.includes(l.invoiceNo)).reduce((m, l) => m.set(l.item, (m.get(l.item) ?? 0) + l.qty), new Map<string, number>());

  let skipList = DEFAULT_SKIP;
  let supply: { partyName: string | null; erpPartyName: string | null; invoiceNo: string; partyOrderNo: string | null; asPerOrderWarrantyPeriod: string | null; bgNo: string | null }[] = [];
  try {
    const stored = await prisma.pcSetting.findUnique({ where: { key: "skip_parties" } });
    if (stored) skipList = [...new Set([...(JSON.parse(stored.value) as string[]), ...DEFAULT_SKIP])];
  } catch {
    notes.push("PcSetting not readable (migration not deployed?): built-in skip list used");
  }
  try {
    supply = await prisma.supplyHistoryItem.findMany({ select: { partyName: true, erpPartyName: true, invoiceNo: true, partyOrderNo: true, asPerOrderWarrantyPeriod: true, bgNo: true } });
  } catch (e) {
    notes.push(`SupplyHistoryItem not read (${e instanceof Error ? e.message.split("\n")[0] : e}): order warranty text and BG no NOT applied`);
  }
  const byPo = new Map<string, typeof supply>(), byInvoice = new Map<string, typeof supply>();
  const add = (m: typeof byPo, k: string, s: (typeof supply)[number]) => m.set(k, [...(m.get(k) ?? []), s]);
  for (const s of supply) {
    // with the party: a PO typed "BY MAIL" stands on many parties' orders
    if (hasPo(s.partyOrderNo)) for (const p of new Set([norm(s.partyName), norm(s.erpPartyName)])) add(byPo, `${p}|${norm(s.partyOrderNo)}`, s);
    add(byInvoice, norm(s.invoiceNo), s);
  }
  // A GD22Y line can lack what its old twin carries, so the twin's lines are the last place to look.
  const firstOf = (party: string, po: string | null, invoices: string[], f: "asPerOrderWarrantyPeriod" | "bgNo") => {
    const nos = [...invoices, ...invoices.flatMap((i) => oldOf.get(i) ?? [])];
    const rows = [...(hasPo(po) ? (byPo.get(`${norm(party)}|${norm(po)}`) ?? []) : []), ...nos.flatMap((n) => byInvoice.get(n) ?? [])];
    return rows.map((s) => s[f]?.trim()).find((v) => v && !/^[-—–]+$/.test(v)) ?? null;
  };

  const orders = new Map<string, ReturnType<typeof build>>();
  function build(r: SheetRow) {
    const party = cell(r, "PARTY")!, po = cell(r, "PARTY ORDER NO"), listed = tokens(cell(r, "INVOICE NOS")), kept = listed.filter((t) => !pairs.has(t));
    const trimmed = kept.length < listed.length;
    const invoices = trimmed ? kept.join(", ") : cell(r, "INVOICE NOS");
    const where = `SL ${r.SL} ${party} ${po ?? ""}`;
    const basis = cell(r, "PERFORMANCE PERIOD BASIS")?.replace(/^as per order:\s*/i, "") ?? null;
    const warrantyText = firstOf(party, po, kept, "asPerOrderWarrantyPeriod") ?? basis;
    const term = parseTermMonths(warrantyText);
    let firstSupply = date(cell(r, "FIRST SUPPLY"), where), lastSupply = date(cell(r, "LAST SUPPLY"), where), itemsSupplied = cell(r, "ITEMS SUPPLIED");
    if (trimmed) {
      const days = datesOf(kept), left = qtyByItem(kept);
      if (!days.length) throw new Error(`${where}: invoices ${kept.join(", ")} are not in MASTER`);
      const sheetQty = sum([...(itemsSupplied ?? "").matchAll(/\((\d+(?:\.\d+)?)\)(?=;|$)/g)].map((m) => Number(m[1]))), masterQty = sum([...qtyByItem(listed).values()]);
      const itemsWhole = /\)$/.test(itemsSupplied ?? ""); // the sheet cuts a long list mid-word
      firstSupply = new Date(days[0]);
      lastSupply = new Date(days.at(-1)!);
      itemsSupplied = [...left].map(([item, q]) => `${item} (${q})`).join("; ");
      notes.push(`${where}: kept ${invoices}; qty ${sheetQty} -> ${sum([...left.values()])}, last supply ${day(lastSupply)}${sheetQty === masterQty || !itemsWhole ? "" : `  CHECK: MASTER has ${masterQty} for all its numbers`}`);
    }
    const { status, letterRef } = statusOf(cell(r, "CERTIFICATE STATUS"));
    const cancelled = /cancellation/i.test(Object.values(r).join(" "));
    const skip = cancelled || /^skip/i.test(cell(r, "ELIGIBLE") ?? "") || isSkippedParty(party, skipList);
    return {
      key: keyOf(party, po, invoices), party, po, invoices, skip,
      owned: {
        slNo: Number(r.SL) || null, partyOrderNo: po, orderDateText: cell(r, "ORDER DATE"), erpContractNo: cell(r, "ERP CONTRACT NO"), invoiceNos: invoices,
        firstSupply, lastSupply, itemsSupplied, state: cell(r, "STATE"),
        consignee: cell(r, "CONSIGNEE"), deliveryDestination: cell(r, "DELIVERY DESTINATION"), warrantyText, route: cell(r, "ROUTE"),
        bgNo: firstOf(party, po, kept, "bgNo"),
      },
      term,
      created: {
        party, utility: cell(r, "UTILITY / DEPARTMENT"), skip, status: cancelled ? "Skip" : status, letterRef,
        epcEmail: cell(r, "EPC EMAIL"), epcContact: cell(r, "EPC CONTACT / WHATSAPP"), deptContact: cell(r, "DEPT CONTACT"), deptEmail: cell(r, "DEPT EMAIL"), deptPhone: cell(r, "DEPT PHONE / WHATSAPP"),
        epcMailSentOn: date(cell(r, "EPC MAIL SENT ON"), where), epcWhatsappSentOn: date(cell(r, "EPC WHATSAPP SENT ON"), where),
        deptMailSentOn: date(cell(r, "DEPT MAIL SENT ON"), where), deptWhatsappSentOn: date(cell(r, "DEPT WHATSAPP SENT ON"), where),
        nextReminder: date(cell(r, "NEXT REMINDER"), where), certificateLink: cell(r, "CERTIFICATE LINK"), remarks: [/^declined/i.test(cell(r, "CERTIFICATE STATUS") ?? "") ? cell(r, "CERTIFICATE STATUS") : null, cell(r, "REMARKS")].filter(Boolean).join(". ") || null,
      },
    };
  }
  const dropped: string[] = [];
  for (const r of tracker) {
    if (!cell(r, "PARTY")) continue;
    const listed = tokens(cell(r, "INVOICE NOS"));
    if (listed.length && listed.every((t) => pairs.has(t))) {
      dropped.push(`SL ${r.SL} ${cell(r, "PARTY")} | PO ${cell(r, "PARTY ORDER NO") ?? "-"} | ${listed.map((t) => `${t} = ${pairs.get(t)}`).join(", ")} | ${cell(r, "CERTIFICATE STATUS")}`);
      continue;
    }
    const o = build(r);
    // The sheet splits one PO over several rows (same PO typed "No." / "NO.", different invoices): keep every row, each has its own sent dates.
    if (orders.has(o.key)) o.key = `${o.key}|INV:${tokens(o.invoices).join(" ")}`;
    if (orders.has(o.key)) notes.push(`duplicate order in the sheet, first kept: ${o.key}`);
    else orders.set(o.key, o);
  }

  // Annexure rows join their order by party + PO (the row sharing an invoice no first, one PO can stand on several rows),
  // or by party + invoice no when the PO is blank. Lines of old numbers only are the GD22Y lines again: left out.
  const list = [...orders.values()];
  const matched = new Map<string, { a: SheetRow; invoiceNos: string | null; supplyDate: Date | null; qty: number | null }[]>();
  const unmatched: SheetRow[] = [];
  let annexureDropped = 0;
  for (const a of annexure) {
    if (!cell(a, "ITEM")) continue;
    const party = norm(cell(a, "PARTY")), po = cell(a, "PO NO"), all = tokens(cell(a, "INVOICE NO(S)")), inv = all.filter((t) => !pairs.has(t)), gone = all.filter((t) => pairs.has(t));
    if (all.length && !inv.length) {
      annexureDropped++;
      const news = gone.map((t) => pairs.get(t)!);
      if (!annexure.some((b) => tokens(cell(b, "INVOICE NO(S)")).some((t) => news.includes(t)))) notes.push(`CHECK: annexure line of ${gone.join(", ")} left out but ${news.join(", ")} has no annexure line`);
      continue;
    }
    const shares = (o: (typeof list)[number]) => tokens(o.invoices).some((t) => inv.includes(t));
    const same = list.filter((o) => norm(o.party) === party && (hasPo(po) ? hasPo(o.po) && norm(o.po) === norm(po) : !hasPo(o.po) && shares(o)));
    const hit = same.find(shares) ?? same[0];
    if (!hit) {
      unmatched.push(a);
      continue;
    }
    let qty = num(cell(a, "QTY")) || null, supplyDate = date(cell(a, "SUPPLY DATE"), `annexure ${cell(a, "PARTY")}`);
    if (gone.length) {
      // a line summed over an old number and a genuine one: take off what the GD22Y line of the same size already carries
      const twin = annexure.filter((b) => cell(b, "SIZE") === cell(a, "SIZE") && gone.some((t) => tokens(cell(b, "INVOICE NO(S)")).join() === pairs.get(t)));
      const rest = (qty ?? 0) - num(cell(twin[0] ?? {}, "QTY"));
      if (gone.length !== 1 || twin.length !== 1 || rest <= 0) throw new Error(`annexure ${cell(a, "PARTY")} ${all.join(", ")} size ${cell(a, "SIZE")}: cannot take the old number's quantity off`);
      notes.push(`annexure ${cell(a, "PARTY")} ${cell(a, "ITEM")} ${cell(a, "SIZE")} mm: ${all.join(", ")} qty ${qty} -> ${inv.join(", ")} qty ${rest}`);
      qty = rest;
      supplyDate = new Date(datesOf(inv).at(-1)!);
    }
    matched.set(hit.key, [...(matched.get(hit.key) ?? []), { a, invoiceNos: gone.length ? inv.join(", ") : cell(a, "INVOICE NO(S)"), supplyDate, qty }]);
  }

  const withTerm = (o: (typeof list)[number]) => {
    const months = o.term.months, last = day(o.owned.lastSupply);
    return { termMonths: months, periodEnd: months && last ? new Date(periodEnd(last, months)) : null };
  };
  let sent = 0, skipped = 0, check = 0;
  for (const o of list) {
    if (o.created.epcMailSentOn || o.created.deptMailSentOn || o.created.epcWhatsappSentOn || o.created.deptWhatsappSentOn) sent++;
    if (o.skip) skipped++;
    else if (o.term.months === null) check++;
  }

  if (APPLY) {
    const [mode, liveMails, edits] = await Promise.all([
      prisma.pcSetting.findUnique({ where: { key: "mode" } }),
      prisma.pcMessageLog.count({ where: { mode: "live" } }),
      prisma.pcEditLog.findMany({ where: { userName: { not: IMPORT_USER } }, select: { field: true, userName: true, order: { select: { party: true, partyOrderNo: true } } }, take: 20 }),
    ]);
    if (mode?.value === "live" || liveMails || edits.length) {
      throw new Error(`Not replaced: sending mode is ${mode?.value ?? "unset"}, ${liveMails} live mail(s), edits made in the app: ${edits.map((e) => `${e.order.party} ${e.order.partyOrderNo ?? ""} ${e.field} (${e.userName})`).join("; ") || "none"}`);
    }
    const ids = new Map(list.map((o) => [o.key, randomUUID()]));
    const value = JSON.stringify(skipList);
    await prisma.$transaction([
      prisma.pcOrder.deleteMany(),
      prisma.pcOrder.createMany({ data: list.map((o) => ({ id: ids.get(o.key)!, sourceKey: o.key, ...o.owned, ...o.created, ...withTerm(o), termSource: o.term.source, updatedBy: "sheet import" })) }),
      prisma.pcAnnexureItem.createMany({
        data: [...matched].flatMap(([key, rows]) => rows.map(({ a, ...own }) => ({
          orderId: ids.get(key)!, ...own, item: cell(a, "ITEM")!, size: cell(a, "SIZE"), pressureRating: cell(a, "PRESSURE RATING"), ratingSource: cell(a, "RATING SOURCE"), uom: cell(a, "UOM"), updatedBy: "sheet import",
        }))),
      }),
      prisma.pcSetting.upsert({ where: { key: "skip_parties" }, create: { key: "skip_parties", value }, update: { value } }),
    ]);
  }

  for (const n of notes) console.log(`NOTE  ${n}`);
  for (const d of dropped) console.log(`LEFT OUT (same supply under its GD22Y number)  ${d}`);
  console.log(`
${APPLY ? "Applied" : "Dry run (nothing written)"}:
  orders                 ${list.length} (${dropped.length} duplicate rows left out, ${pairs.size} invoices under two numbers)
  with a sent date       ${sent}
  skipped                ${skipped}
  Check term             ${check}
  unparseable dates      ${unparseable}
  annexure matched       ${[...matched.values()].reduce((n, r) => n + r.length, 0)} (${annexureDropped} duplicate lines left out)
  annexure unmatched     ${unmatched.length}`);
  for (const a of unmatched) console.log(`    unmatched: ${cell(a, "PARTY")} | PO ${cell(a, "PO NO") ?? "-"} | invoice ${cell(a, "INVOICE NO(S)") ?? "-"} | ${cell(a, "ITEM")}`);
  for (const po of ["2400213732", "2400272280"]) {
    const o = list.find((x) => norm(x.po) === po);
    console.log(`  Kalpataru PO ${po}: ${o ? `last supply ${day(o.owned.lastSupply)}, term ${o.term.months ?? "?"} (${o.owned.warrantyText ?? "blank"}), period ends ${day(withTerm(o).periodEnd) ?? "-"}` : "not in the sheet"}`);
  }
  if (!APPLY) console.log("\nNothing written. Re-run with --apply.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
