import "dotenv/config";
import { prisma } from "@/lib/prisma";
import { loadValidationBlockers } from "@/lib/validationBlockersLoad";

/**
 * Read-only: items with Validation = Yes on an unsent docket that the validation check (lib/validationBlockers.ts) would now block.
 * Usage: npx tsx scripts/report-invalid-validations.ts
 */
async function main() {
  const blocked = await loadValidationBlockers({ validation: "Yes", enquiry: { OR: [{ emailSentBy: null }, { offerRevised: true }] } });
  const rows = [...blocked.values()].sort((a, b) => a.docketNumber.localeCompare(b.docketNumber, undefined, { numeric: true }));
  for (const r of rows) console.log(`${r.docketNumber}\t${r.itemName}\t${r.reasons.join("; ")}`);
  console.log(`\n${rows.length} item(s) in ${new Set(rows.map((r) => r.docketNumber)).size} docket(s)`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
