import { BG_GID, BG_HEADERS, mapBg, resolveCols } from "@/lib/debtorJoinsSync";
import { readSheetTabByGid } from "@/lib/gmd_lib/bomMastErp";
import { prisma } from "@/lib/prisma";

/** GMD EXECUTION TRACKING, tab BG -> `BankGuarantee` (full replace). Read by Performance Certificates and Debtors. */
export async function syncBgTab(): Promise<{ rows: number; skipped: number }> {
  const id = process.env.GMD_EXECUTION_TRACKING_SPREADSHEET_ID;
  if (!id) throw new Error("GMD_EXECUTION_TRACKING_SPREADSHEET_ID is not set");
  const { tabTitle, headers, rows } = await readSheetTabByGid(id, BG_GID);
  const c = resolveCols(headers, BG_HEADERS, tabTitle);
  const data: NonNullable<ReturnType<typeof mapBg>>[] = [];
  for (const row of rows) {
    try {
      const bg = mapBg(row, c);
      if (bg) data.push(bg);
    } catch (err) {
      console.warn(`[bg-tab] row skipped: ${err instanceof Error ? err.message : err}`);
    }
  }
  if (!data.length) throw new Error(`Tab "${tabTitle}" has no BG rows; the stored ones are kept.`);
  await prisma.$transaction([prisma.bankGuarantee.deleteMany(), prisma.bankGuarantee.createMany({ data })]);
  return { rows: data.length, skipped: rows.length - data.length };
}
