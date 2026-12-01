import "dotenv/config";
import { stockPrisma } from "@/lib/stockPrisma";

/**
 * Puja 1 Dec 2026: Baltikuri BFV drive-stub PCS rows become SS rod codes in KG, with a remark.
 * Edits each stub's PhysicalStock row in place (erp_code, received_qty, available_qty, remarks);
 * updated_at fills itself. Asmita 1 Dec: received = available = KG, dispatch = 0 (old PCS dispatch dropped; remark keeps stub pcs).
 * cost/bom_id/FG match/item_wise_value belong to the stub, so they are cleared for the cost backfill
 * (npm run physical:cost:apply) to re-derive. Rows are never deleted; StockAllocation is never touched.
 * Aborts a row when: not exactly one row, Available != the mail's pcs, rod code not in RmCodeOption,
 * or allocations / heat entries / stock entries point at the stub row. Idempotent: a re-run finds no stub row.
 *
 *   npm run physical:baltikuri-rods          # dry run (default)
 *   npm run physical:baltikuri-rods:apply    # one transaction, all rows or none
 */

const apply = process.argv.includes("--apply");
const LOCATION = "BALTIKURI";
// [stub, size mm, pcs, rod, KG, remark pcs text]
const PLAN: [string, number, number, string, string, string][] = [
  ["RES020018", 350, 4, "RXS140004", "12.00", "4 pcs"],
  ["RES020002", 400, 2, "RXS140004", "10.32", "2 pcs"],
  ["RES020006", 500, 20, "RXS140005", "152.80", "20 pcs"],
  ["RES020022", 700, 12, "RXS140007", "177.84", "12 pcs"],
  ["RES020001", 800, 4, "RXS140008", "75.80", "4 pcs"],
  ["RES020024", 900, 4, "RXS140009", "98.20", "4 pcs"],
  ["RES020010", 1000, 15, "RXS140010", "496.65", "15 pcs"],
  ["RES020016", 1600, 1, "RXS140013", "101.27", "1 pc"],
  ["RES020008", 2000, 3, "RXS140012", "627.45", "3 pcs"],
];
const num = (s: string | null) => parseFloat((s ?? "").replace(/,/g, "")) || 0;

async function main() {
  console.log(`\n=== Baltikuri stub -> rod ${apply ? "(APPLY - writes)" : "(DRY RUN)"} ===\n`);
  const writes: { id: string; data: Record<string, string | null> }[] = [];
  let kgTotal = 0;

  for (const [stub, size, pcs, rod, kg, pcsText] of PLAN) {
    const remark = `Qty of stub for size ${size} mm – ${pcsText}`;
    const rows = await stockPrisma.physicalStock.findMany({
      where: { erp_code: stub, location: { equals: LOCATION, mode: "insensitive" } },
      include: { _count: { select: { heat_entries: true, entries: true } } },
    });
    const problems: string[] = [];
    if (rows.length !== 1) problems.push(rows.length ? `${rows.length} stub rows at ${LOCATION} (expected 1)` : `no stub row at ${LOCATION} - already converted?`);
    const row = rows[0];
    if (row && num(row.available_qty) !== pcs) problems.push(`Available ${row.available_qty} != mail ${pcs}`);
    if (!(await stockPrisma.rmCodeOption.findUnique({ where: { erpItemCode: rod }, select: { id: true } }))) problems.push(`rod ${rod} not in item master (RmCodeOption)`);
    if (row) {
      const alloc = await stockPrisma.stockAllocation.findMany({ where: { erpCode: stub, OR: [{ location: null }, { location: { equals: LOCATION, mode: "insensitive" } }] } });
      if (alloc.length) problems.push(`${alloc.length} StockAllocation row(s) on stub: ${alloc.map((a) => `${a.contractNo}/${a.itemCode} qty ${a.qty}`).join("; ")}`);
      if (row._count.heat_entries) problems.push(`${row._count.heat_entries} heat entries (serials embed the code)`);
      if (row._count.entries) problems.push(`${row._count.entries} StockEntry rows on the stub (history would mix PCS and KG)`);
    }
    console.log(`${stub} (${size} mm) -> ${rod}  | current: received=${row?.received_qty} dispatch=${row?.dispatch_qty} available=${row?.available_qty} remarks=${JSON.stringify(row?.remarks)} | mail pcs=${pcs}`);
    if (problems.length) { console.log(`   ABORT ROW: ${problems.join(" | ")}`); continue; }
    const remarks = [row.remarks?.trim(), remark].filter(Boolean).join(" | ");
    const data = {
      erp_code: rod,
      received_qty: kg,
      dispatch_qty: "0",
      available_qty: kg,
      remarks,
      cost: null, bom_id: null, item_wise_value: null, fg_item_code: null, production_item: null,
    };
    console.log(`   WOULD SET erp_code=${rod} received_qty=${data.received_qty} available_qty=${kg} (KG) remarks=${JSON.stringify(remarks)}; clear cost/bom_id/item_wise_value/fg_item_code/production_item`);
    writes.push({ id: row.id, data });
    kgTotal += parseFloat(kg);
  }

  console.log(`\n${writes.length}/${PLAN.length} rows ready, ${kgTotal.toFixed(2)} kg (mail total 1,752.33 kg for 65 pcs).`);
  if (!apply) return console.log("Dry run: nothing written. Add --apply to write.");
  if (writes.length !== PLAN.length) throw new Error("Not applying: some rows aborted. Fix them first (all or none).");
  await stockPrisma.$transaction(writes.map((w) => stockPrisma.physicalStock.update({ where: { id: w.id }, data: w.data })));
  console.log("Applied.");
}

main().then(() => stockPrisma.$disconnect()).catch(async (e) => { console.error(e); await stockPrisma.$disconnect(); process.exit(1); });
