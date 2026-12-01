/**
 * DRY RUN ONLY (no --apply yet: the mapping questions in the task report need Puja's answer first).
 * CONSOLIDATED_VALVES (GMD CLIENTS WISE) -> latest quote per ERP code -> INR -> compared with RawMaterial.cost. Reads only.
 *
 *   node --env-file=.env --import tsx --import ./tests/server-only-stub.mjs scripts/sync-valve-cost-from-sheet.ts --rate 83.5
 *
 * --rate = RBI/FBIL USD/INR reference rate for the day (not fetched: lib/gmd_lib/exchangeRate is a market rate, not RBI).
 */
import "dotenv/config";
import { sheets as googleSheets } from "@googleapis/sheets";
import { getOAuthClient } from "@/lib/googleAuth";
import { prisma } from "@/lib/prisma";
import { latestQuotes, parseQuoteRows, quoteToInr } from "@/lib/consolidatedValveRates";

const SPREADSHEET_ID = process.env.CLIENTS_WISE_SPREADSHEET_ID ?? "1sf-uCfCSAUovNAWJSiSyojTPFvUSzmp23keF0ymkjIE"; // GMD CLIENTS WISE

async function main() {
  const rate = Number(process.argv[process.argv.indexOf("--rate") + 1]);
  if (!(rate > 0)) throw new Error("pass --rate <RBI USD/INR reference rate>");
  const sheets = googleSheets({ version: "v4", auth: getOAuthClient() });
  const res = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: "'CONSOLIDATED_VALVES'!A:U", valueRenderOption: "FORMATTED_VALUE" });
  const { quotes, issues } = parseQuoteRows((res.data.values ?? []).map((r) => r.map(String)));
  const latest = latestQuotes(quotes);
  const rms = await prisma.rawMaterial.findMany({ where: { erpItemCode: { in: [...latest.keys()] } }, select: { erpItemCode: true, cost: true } });
  const cur = new Map(rms.map((r) => [r.erpItemCode!, r.cost == null ? null : Number(r.cost)]));
  console.log(`[valve-cost] single-code quotes ${quotes.length}, distinct codes ${latest.size}, in RawMaterial ${cur.size}, rows skipped ${issues.length}`);
  let changed = 0;
  for (const [code, q] of latest) {
    const next = quoteToInr(q, rate);
    if (!cur.has(code)) { console.log(`  ${code} not in RawMaterial (would be skipped)`); continue; }
    if (cur.get(code) === next) continue;
    if (changed++ < 15) console.log(`  ${code} ${cur.get(code) ?? "blank"} -> ${next}  (${q.currency} ${q.rate}, ${q.supplier || "no supplier"}, ${q.date?.toISOString().slice(0, 10) ?? "undated"}, row ${q.row})`);
  }
  console.log(`[valve-cost] would change ${changed}. Skipped rows (first 8):`);
  issues.slice(0, 8).forEach((i) => console.log(`  row ${i.row}: ${i.reason}`));
  console.log("[valve-cost] dry run only, nothing written.");
}
main().catch((e) => { console.error(`[valve-cost] FAILED: ${e instanceof Error ? e.message : e}`); process.exit(1); }).finally(() => prisma.$disconnect());
