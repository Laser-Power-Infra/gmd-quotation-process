import "server-only";
import { generateImage } from "ai";
import { openai } from "@ai-sdk/openai";
import { OPENAI_API_KEY } from "@/lib/config";
import { makeImageKey, rmTypeForPrompt } from "@/lib/imageKey";
import { saveImageFile } from "@/lib/imageStorage";
import { prisma } from "@/lib/prisma";
import type { RfqItem } from "@/lib/waMessages";

const MODEL = "gpt-image-1.5";
const thumb = (id: string) => `https://drive.google.com/thumbnail?id=${id}&sz=w1000`;

/**
 * Reference picture for a supplier enquiry: the photo the app already has for this item, else one drawn by AI (kept, so it
 * is made once). No brand on it. Null when neither is possible: the enquiry goes without a picture.
 */
export async function supplierPhoto(i: RfqItem): Promise<string | null> {
  const key = makeImageKey(i.itemType, i.operation ?? "", i.rmType ?? "");
  const aiKey = `supplier_rfq__${key}__${i.moc.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
  try {
    const have = await prisma.generatedImage.findMany({ where: { imageKey: { in: [key, aiKey] }, driveFileId: { not: null } }, select: { imageKey: true, driveFileId: true } });
    const pick = have.find((h) => h.imageKey === key) ?? have[0];
    if (pick) return thumb(pick.driveFileId!);
    if (!OPENAI_API_KEY) return null;
    const { image } = await generateImage({
      model: openai.image(MODEL), size: "1024x1024", providerOptions: { openai: { quality: "medium", outputFormat: "png" } },
      prompt: `Photorealistic product catalogue photo of one industrial water valve on a plain white background, three-quarter view, blue epoxy coating, soft studio light. Valve type: ${i.itemType}. Body material: ${i.moc}. Operation: ${i.operation ?? "standard"}. Ends: ${rmTypeForPrompt(i.rmType) || "flanged"}. No text, no logo, no brand name, no people.`,
    });
    const { url, driveFileId } = await saveImageFile(aiKey, Buffer.from(image.base64, "base64"));
    await prisma.generatedImage.create({ data: { imageKey: aiKey, url, driveFileId, model: MODEL, promptVersion: "supplier-rfq", status: "ready", generatedAt: new Date() } });
    return thumb(driveFileId);
  } catch (e) {
    console.warn(`[supplierPhoto] ${aiKey}:`, e);
    return null;
  }
}
