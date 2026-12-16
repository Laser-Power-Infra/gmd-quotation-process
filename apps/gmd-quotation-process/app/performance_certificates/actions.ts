"use server";

import * as pc from "@gmd/performance-certificates/server";
import type { ActionResult, AnnexurePatch, OrderPatch } from "@gmd/performance-certificates/types";
import type { TableQuery } from "@gmd/ui/components/data-table/types";
import { requireAccess } from "@/lib/access";
import { buildPcCertificatePdf, buildPcLetterPdf } from "@/lib/pc/pcPdf";
import { saveCertificateFile } from "@/lib/pc/pcUpload";

// Performance Certificates page actions. Every one checks access; the logic lives in @gmd/performance-certificates.


async function guarded<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    await requireAccess();
    return { success: true, data: await fn() };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Who made the change, for the edit log. */
async function who(): Promise<{ id: string | null; name: string }> {
  try {
    const { auth } = await import("@/auth");
    const u = (await auth())?.user as { id?: string; email?: string | null; name?: string | null } | undefined;
    return { id: u?.id ?? null, name: u?.email ?? u?.name ?? "unknown" };
  } catch {
    return { id: null, name: "unknown" }; // open local deployment may have no session
  }
}

export const loadPage = async (query: TableQuery) => guarded(() => pc.loadPage(query));
export const loadFacet = async (field: string, query: TableQuery) => guarded(() => pc.loadFacet(field, query));
export const loadKpis = async (query: TableQuery) => guarded(() => pc.loadKpis(query));
export const loadAnnexure = async (orderId: string) => guarded(() => pc.loadAnnexure(orderId));
export const updateOrder = async (orderId: string, patch: OrderPatch) => guarded(async () => { await pc.updateOrder(orderId, patch, await who()); return null; });
export const updateAnnexureItem = async (itemId: string, patch: AnnexurePatch) => guarded(async () => { await pc.updateAnnexureItem(itemId, patch, await who()); return null; });
export const exportRows = async (query: TableQuery) => guarded(() => pc.exportRows(query));

const pdfResult = ({ fileName, buffer }: { fileName: string; buffer: Buffer }) => ({ fileName, base64: buffer.toString("base64") });

export const letterPdf = async (orderId: string) =>
  guarded(async () => {
    const { status, ...pdf } = await buildPcLetterPdf(orderId);
    if (status === "Pending") await pc.updateOrder(orderId, { status: "Letter ready" }, await who());
    return pdfResult(pdf);
  });
export const certificatePdf = async (orderId: string) => guarded(async () => pdfResult(await buildPcCertificatePdf(orderId)));

export const uploadCertificate = async (orderId: string, formData: FormData) =>
  guarded(async () => {
    const file = formData.get("file");
    if (!(file instanceof File)) throw new Error("No file selected.");
    return saveCertificateFile(orderId, file, await who());
  });
