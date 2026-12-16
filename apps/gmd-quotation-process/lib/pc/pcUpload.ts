import "server-only";
import { prisma } from "@gmd/db-quotation";
import { uploadFileToDrive } from "@/lib/gdrive";
import { MAX_UPLOAD_BYTES, UPLOAD_MAGIC, fileHead } from "@/lib/uploadChecks";
import { todayIso } from "./pcData";

const ALLOWED = ["application/pdf", "image/jpeg", "image/png"];

/** Checks the file (PDF / JPG / PNG by first bytes, max 25 MB), puts it in Drive and records it on the order with edit-log rows. */
export async function saveCertificateFile(orderId: string, file: File, user: { id: string | null; name: string }) {
  if (file.size > MAX_UPLOAD_BYTES) throw new Error(`"${file.name}" is larger than 25 MB.`);
  const head = await fileHead(file);
  const mime = ALLOWED.find((m) => UPLOAD_MAGIC.get(m)!.test(head));
  if (!mime) throw new Error(`"${file.name}" is not a PDF, JPG or PNG file.`);
  const folderId = process.env.PC_CERTIFICATE_DRIVE_FOLDER_ID?.trim();
  if (!folderId) throw new Error("Drive folder for certificates is not configured (PC_CERTIFICATE_DRIVE_FOLDER_ID).");
  const order = await prisma.pcOrder.findUniqueOrThrow({ where: { id: orderId } });
  const fileName = file.name || "certificate";
  const { url } = await uploadFileToDrive(fileName, mime, Buffer.from(await file.arrayBuffer()).toString("base64"), folderId);
  const today = todayIso();
  const after = { certificateLink: url, certificateFileName: fileName, certificateReceivedOn: today, status: "Received", nextReminder: null as string | null };
  const before: Record<string, string | null> = {
    certificateLink: order.certificateLink, certificateFileName: order.certificateFileName, status: order.status,
    certificateReceivedOn: order.certificateReceivedOn?.toISOString().slice(0, 10) ?? null, nextReminder: order.nextReminder?.toISOString().slice(0, 10) ?? null,
  };
  await prisma.$transaction([
    prisma.pcOrder.update({
      where: { id: orderId },
      data: { ...after, certificateReceivedOn: new Date(today), nextReminder: null, updatedBy: user.name },
    }),
    prisma.pcEditLog.createMany({
      data: Object.entries(after).filter(([k, v]) => v !== before[k]).map(([field, v]) => ({ orderId, field, oldValue: before[field], newValue: v, userId: user.id, userName: user.name })),
    }),
  ]);
  return { link: url };
}
