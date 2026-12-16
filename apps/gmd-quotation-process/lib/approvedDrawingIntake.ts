import "server-only";
import { PDFDocument } from "pdf-lib";
import { prisma as tenderPrisma } from "@gmd/db-tender";
import {
  SHEET_FAMILIES, planApprovedDrawings, poMatches,
  type ApprovedSheet, type PageRef, type ReviewLine, type SheetFamily,
} from "@gmd/contract-review/approved-drawings";
import { MAX_ATTACHMENT_SIZE, buildDiagramKey, deleteFromS3, uploadToS3 } from "@gmd/contract-review/server/s3";

/** Approved drawings / GTPs from a mail, read by the n8n workflow, put on their Contract Review lines. */

const MAX_FILES = 10;
const MAX_SHEETS = 100;

export interface Intake { refs: string[]; files: { name: string; bytes: Buffer }[]; coverPages: PageRef[]; sheets: ApprovedSheet[]; dryRun: boolean }
export interface IntakeLine { contractNo: string; itemCode: string; item: string; size: string; result: "attached" | "would attach" | "review" | "skipped"; detail: string }
export interface IntakeResult { contracts: string[]; unmatched: string[]; lines: IntakeLine[]; attached: number; review: number }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const list = (v: unknown) => (Array.isArray(v) ? v : []);
const whole = (v: unknown, max: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max ? (v as number) : null);

/** Checks the request body. Throws an Error whose message may be shown to the caller. */
export function parseIntake(body: unknown): Intake {
  if (!isObj(body)) throw new Error("Send a JSON object.");
  const refs = [...new Set(list(body.refs).filter((r): r is string => typeof r === "string").map((r) => r.trim()).filter((r) => r && r.length <= 100))].slice(0, 20);
  if (!refs.length) throw new Error("refs: give at least one PO no or contract no.");
  const rawFiles = list(body.files);
  if (!rawFiles.length || rawFiles.length > MAX_FILES) throw new Error(`files: send 1 to ${MAX_FILES} PDFs.`);
  const files = rawFiles.map((f) => {
    if (!isObj(f) || typeof f.name !== "string" || typeof f.data !== "string") throw new Error("files: each needs name and data (base64).");
    const bytes = Buffer.from(f.data, "base64");
    if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error(`"${f.name.slice(0, 100)}" is not a PDF file.`);
    return { name: f.name, bytes };
  });
  const pageRef = (v: unknown): PageRef => {
    const file = isObj(v) ? whole(v.file, files.length - 1) : null;
    const page = isObj(v) ? whole(v.page, 2000) : null;
    if (file === null || !page) throw new Error("Every page needs a file index and a page number.");
    return { file, page };
  };
  const sheets = list(body.sheets).slice(0, MAX_SHEETS).map((s): ApprovedSheet => {
    const ref = pageRef(s);
    const o = s as Record<string, unknown>;
    if (o.doc !== "GAD" && o.doc !== "GTP") throw new Error("sheets: doc must be GAD or GTP.");
    const family = (SHEET_FAMILIES as readonly unknown[]).includes(o.family) ? (o.family as SheetFamily) : "OTHER";
    return {
      ...ref, doc: o.doc, family,
      pn: typeof o.pn === "number" && o.pn > 0 ? o.pn : null,
      sizes: list(o.sizes).flatMap((z) => {
        const mm = isObj(z) ? whole(z.mm, 5000) : null;
        return mm ? [{ mm, holes: whole((z as Record<string, unknown>).holes, 200) || null, qty: whole((z as Record<string, unknown>).qty, 100000) }] : [];
      }),
      rising: o.rising === true, actuated: o.actuated === true, castSteel: o.castSteel === true,
      drilling: o.drilling === "9523" || o.drilling === "1538" ? o.drilling : null,
      drawingNo: typeof o.drawingNo === "string" ? o.drawingNo.slice(0, 60) : null,
    };
  });
  if (!sheets.length) throw new Error("sheets: no approved drawing or GTP page given.");
  return { refs, files, sheets, coverPages: list(body.coverPages).slice(0, 5).map(pageRef), dryRun: body.dryRun === true };
}

/** One PDF with just these pages, in this order. */
export async function pickPages(docs: PDFDocument[], pages: PageRef[]): Promise<Buffer> {
  const out = await PDFDocument.create();
  for (const { file, page } of pages) {
    if (page > docs[file].getPageCount()) throw new Error(`page ${page} is not in the PDF`);
    const [copy] = await out.copyPages(docs[file], [page - 1]);
    out.addPage(copy);
  }
  return Buffer.from(await out.save());
}

const SELECT = {
  id: true, contractNo: true, itemCode: true, poNo: true, status: true, item: true, itemName: true,
  partyItemName: true, size: true, pnRating: true, orderQty: true, actuator: true, diagramUrl: true,
} as const;

export async function runIntake(intake: Intake): Promise<IntakeResult> {
  const live: ReviewLine[] = await tenderPrisma.contractReview.findMany({
    where: { OR: [{ status: null }, { status: "" }] }, select: SELECT, // live = STATUS blank
  });
  const knownItems = new Set(live.map((l) => l.item?.trim()).filter((i): i is string => !!i));

  const result: IntakeResult = { contracts: [], unmatched: [], lines: [], attached: 0, review: 0 };
  const picked = new Set<string>();
  for (const ref of intake.refs) {
    const nos = new Set(live.filter((l) => l.contractNo.toUpperCase() === ref.toUpperCase() || poMatches(l.poNo, ref)).map((l) => l.contractNo));
    // One PO on several contracts: which of them was approved is for a person to say.
    if (nos.size === 1) picked.add([...nos][0]);
    else result.unmatched.push(nos.size ? `${ref} is on ${nos.size} live contracts (${[...nos].join(", ")})` : `${ref} is not on a live contract`);
  }
  result.contracts = [...picked];

  let docs: PDFDocument[] | null = null;
  const plans = planApprovedDrawings(live.filter((l) => picked.has(l.contractNo)), intake.sheets, intake.coverPages, knownItems);
  for (const plan of plans) {
    const { line } = plan;
    const report = (r: IntakeLine["result"], detail: string) => {
      result.lines.push({ contractNo: line.contractNo, itemCode: line.itemCode, item: line.item ?? "", size: line.size ?? "", result: r, detail });
      if (r === "attached") result.attached++;
      if (r === "review") result.review++;
    };
    if (plan.action !== "attach") { report(plan.action === "review" ? "review" : "skipped", plan.reason); continue; }
    const changes = [plan.gtpOnly ? "GTP only" : "drawing", plan.newItem ? `item type ${line.item} → ${plan.newItem}` : "", ...plan.notes].filter(Boolean).join("; ");
    try {
      docs ??= await Promise.all(intake.files.map((f) => PDFDocument.load(f.bytes, { ignoreEncryption: false })));
      const body = await pickPages(docs, plan.pages);
      if (body.length > MAX_ATTACHMENT_SIZE) { report("review", "the line's PDF is over 10 MB"); continue; }
      if (intake.dryRun) { report("would attach", changes); continue; }
      const name = `${line.itemCode}_${line.item}_${line.size}_approved${plan.gtpOnly ? "_GTP" : ""}.pdf`;
      const url = await uploadToS3({ key: buildDiagramKey(line.id, line.contractNo, name), body, contentType: "application/pdf" });
      // Only if nobody changed the line meanwhile. The verdict stays blank: a person still marks it correct or wrong.
      const { count } = await tenderPrisma.contractReview.updateMany({
        where: { id: line.id, diagramUrl: line.diagramUrl, item: line.item },
        data: { diagramUrl: url, diagramVerdict: null, ...(plan.newItem ? { item: plan.newItem } : {}) },
      });
      if (!count) { await deleteFromS3(url).catch(() => {}); report("review", "the line was changed in the app at the same time"); continue; }
      if (line.diagramUrl) await deleteFromS3(line.diagramUrl).catch(() => {});
      report("attached", changes);
    } catch (error) {
      console.error("[approved-drawings]", line.contractNo, line.itemCode, error);
      report("review", "the drawing could not be saved");
    }
  }
  return result;
}
