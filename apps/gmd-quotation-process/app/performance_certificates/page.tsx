"use client";

import { PerformanceCertificatesPage } from "@gmd/performance-certificates/ui";
import { COLUMNS } from "@gmd/performance-certificates/columns";
import type { PcRow } from "@gmd/performance-certificates/types";
import * as actions from "./actions";

/** Excel copy of the filtered rows, headed by the column labels. `xlsx` loads on demand, as in the PBG export. */
async function exportWorkbook(rows: PcRow[]) {
  const XLSX = await import("xlsx");
  const sheet = XLSX.utils.json_to_sheet(rows.map((r) => Object.fromEntries(COLUMNS.map((c) => [c.label, r[c.key] ?? ""]))));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Performance Certificates");
  XLSX.writeFile(book, `GMD_Performance_Certificates_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export default function Page() {
  return (
    <main className="flex-1 min-h-0 min-w-0 flex flex-col bg-background overflow-hidden">
      <PerformanceCertificatesPage actions={{ ...actions }} exportWorkbook={exportWorkbook} header={<h1 className="text-lg font-semibold tracking-tight">Performance Certificates</h1>} />
    </main>
  );
}
