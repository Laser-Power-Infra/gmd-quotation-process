import "server-only";
import fs from "node:fs";
import path from "node:path";
import { prisma } from "@gmd/db-quotation";
import { generateOfferLetterPdf } from "@/lib/generatePdf";
import { pcCertificateData, pcLetterData, safeFileName } from "./pcData";

export { pcCertificateData, pcLetterData, safeFileName } from "./pcData";

const template = (name: string) => fs.readFileSync(path.join(process.cwd(), "lib", "pc", name), "utf-8");
/** generateOfferLetterPdf only compiles a template and prints it; its data type is the offer's, hence the cast. */
const render = (name: string, data: object) => generateOfferLetterPdf(template(name), data as never, {});

async function load(orderId: string) {
  const order = await prisma.pcOrder.findUniqueOrThrow({ where: { id: orderId } });
  const items = await prisma.pcAnnexureItem.findMany({ where: { orderId }, orderBy: [{ supplyDate: "asc" }, { item: "asc" }, { id: "asc" }] });
  return { order, items };
}

export async function buildPcLetterPdf(orderId: string) {
  const { order, items } = await load(orderId);
  const logo = path.join(process.cwd(), "public", "logo.jpg");
  const logoDataUrl = fs.existsSync(logo) ? `data:image/jpeg;base64,${fs.readFileSync(logo).toString("base64")}` : "";
  return { status: order.status, fileName: safeFileName("Letter", order.party, order.partyOrderNo), buffer: await render("pc_request_letter.hbs", pcLetterData(order, items, logoDataUrl)) };
}

export async function buildPcCertificatePdf(orderId: string) {
  const { order, items } = await load(orderId);
  return { fileName: safeFileName("Certificate", order.party, order.partyOrderNo), buffer: await render("pc_certificate.hbs", pcCertificateData(order, items)) };
}
