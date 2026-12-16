"use server";

import {
  applyColumnFlags,
  backfillClearanceMcPending,
  backfillInspection,
  backfillOfferPendingDone,
  backfillPnRating,
  blankOnlyFieldsFor,
  clearDiagram,
  confirmDiagramUpload,
  createDiagramUpload,
  editableFieldsFor,
  idsInScope,
  linkDiagram,
  loadContractReviewItems,
  setDiagramVerdict,
  toContractReviewData,
  updateContractReviewField,
  uploadDiagramViaServer,
} from "@gmd/contract-review/server";
import type { ActionResult, DiagramFileMeta, RowPatch } from "@gmd/contract-review/types";
import { columnAccess } from "@gmd/contract-review/flags";
import { requireUser, withLog } from "@/lib/activity-logger";
import { getContractReviewFlags } from "@/lib/contract-review-flags";
import { prisma as tenderPrisma, type Prisma } from "@gmd/db-tender";

const TABLE = "ContractReview";
const DRAWING = "Upload Drawing";
const NOT_ALLOWED: ActionResult = { success: false, error: "Not allowed in this app." };

// Tender only sees rows with a blank STATUS; the quotation app sees every row.
const SCOPE: Prisma.ContractReviewWhereInput = { OR: [{ status: null }, { status: "" }] };
const inScope = async (id: string) => (await idsInScope([id], SCOPE)).length > 0;

// Flags are evaluated again inside every action: the UI hiding a column is
// cosmetic, these checks are what actually protect the data.
async function access() {
  return columnAccess(await getContractReviewFlags());
}

export async function load(): Promise<ActionResult> {
  await requireUser();
  const data = toContractReviewData(await loadContractReviewItems(SCOPE));
  return { success: true, data: applyColumnFlags(data, await getContractReviewFlags()) };
}

export const updateContractReviewFieldAction = withLog(
  async (id: string, field: string, value: string | null) => {
    await requireUser();
    if (!(await inScope(id))) return NOT_ALLOWED;
    const flags = await getContractReviewFlags();
    return updateContractReviewField(id, field, value, editableFieldsFor(flags), blankOnlyFieldsFor(flags));
  },
  (res, id, field) =>
    res.success
      ? { action: "UPDATE", tableName: TABLE, recordId: id, details: `Updated ${field} on contract review #${id}` }
      : null,
);

export async function createDiagramUploadAction(id: string, file: DiagramFileMeta) {
  await requireUser();
  if (!(await access()).isEditable(DRAWING) || !(await inScope(id))) return NOT_ALLOWED;
  return createDiagramUpload(id, file);
}

export const confirmDiagramUploadAction = withLog(
  async (id: string, key: string) => {
    await requireUser();
    if (!(await access()).isEditable(DRAWING) || !(await inScope(id))) return NOT_ALLOWED;
    return confirmDiagramUpload(id, key);
  },
  (res, id) =>
    res.success
      ? { action: "UPDATE", tableName: TABLE, recordId: id, details: `Uploaded diagram for contract review #${id}` }
      : null,
);

export const uploadDiagramViaServerAction = withLog(
  async (id: string, form: FormData) => {
    await requireUser();
    if (!(await access()).isEditable(DRAWING) || !(await inScope(id))) return NOT_ALLOWED;
    return uploadDiagramViaServer(id, form.get("file"));
  },
  (res, id) =>
    res.success
      ? { action: "UPDATE", tableName: TABLE, recordId: id, details: `Uploaded diagram for contract review #${id}` }
      : null,
);

export const linkContractReviewDiagramAction = withLog(
  async (id: string, link: string) => {
    await requireUser();
    if (!(await access()).isEditable(DRAWING) || !(await inScope(id))) return NOT_ALLOWED;
    return linkDiagram(id, link);
  },
  (res, id) =>
    res.success
      ? { action: "UPDATE", tableName: TABLE, recordId: id, details: `Linked Drive drawing for contract review #${id}` }
      : null,
);

export const clearContractReviewDiagramAction = withLog(
  async (id: string) => {
    await requireUser();
    if (!(await access()).isEditable(DRAWING) || !(await inScope(id))) return NOT_ALLOWED;
    return clearDiagram(id);
  },
  (res, id) =>
    res.success
      ? { action: "UPDATE", tableName: TABLE, recordId: id, details: `Cleared diagram on contract review #${id}` }
      : null,
);

export const setContractReviewDiagramVerdictAction = withLog(
  async (id: string, verdict: string | null) => {
    await requireUser();
    if (!(await access()).isEditable(DRAWING) || !(await inScope(id))) return NOT_ALLOWED;
    return setDiagramVerdict(id, verdict);
  },
  (res, id, verdict) =>
    res.success
      ? { action: "UPDATE", tableName: TABLE, recordId: id, details: `Set diagram verdict to ${verdict ?? "none"} on contract review #${id}` }
      : null,
);

// Page-load backfills: logged only when they actually changed rows.
const logBackfill = (label: string) => (res: ActionResult<RowPatch[]>) =>
  res.success && res.data?.length
    ? {
        action: "UPDATE" as const,
        tableName: TABLE,
        details: `Backfilled ${label} on ${res.data.length} contract review row(s): ${res.data.map((d) => d.id).join(", ")}`,
      }
    : null;

export const backfillContractReviewOfferPendingDoneBatchAction = withLog(
  async (ids: string[]) => {
    await requireUser();
    if (!(await access()).isEnabled("OFFER PENDING/DONE")) return NOT_ALLOWED;
    return backfillOfferPendingDone(await idsInScope(ids, SCOPE));
  },
  logBackfill("OFFER PENDING/DONE"),
);

export const backfillContractReviewInspectionBatchAction = withLog(
  async (ids: string[]) => {
    await requireUser();
    if (!(await access()).isEnabled("Inspection")) return NOT_ALLOWED;
    return backfillInspection(await idsInScope(ids, SCOPE));
  },
  logBackfill("Inspection"),
);

export const backfillContractReviewClearanceMcPendingBatchAction = withLog(
  async (ids: string[]) => {
    await requireUser();
    const a = await access();
    if (!a.isEnabled("CLEARANCE STATUS") || !a.isEnabled("MC Received/Pending")) return NOT_ALLOWED;
    return backfillClearanceMcPending(await idsInScope(ids, SCOPE));
  },
  logBackfill("CLEARANCE STATUS / MC Received/Pending"),
);

export const backfillContractReviewPnRatingBatchAction = withLog(
  async (ids: string[]) => {
    await requireUser();
    if (!(await access()).isEnabled("PN RATING")) return NOT_ALLOWED;
    return backfillPnRating(await idsInScope(ids, SCOPE));
  },
  logBackfill("PN RATING"),
);

const ACTUATOR = "Actuator";

// Same normalization the quotation app's save action applies, so both apps
// store byte-identical values in ContractReview.actuator.
const normalizeActuatorPart = (value: string) =>
  value.trim().toUpperCase().replace(/\s+/g, " ");

// Options come from the tender DB pick-list seeded by the quotation app
// (`scripts/seed-actuator-options.ts`); this app never reads the quotation DB.
export async function getActuatorOptionsAction(): Promise<ActionResult> {
  await requireUser();
  if (!(await access()).isEditable(ACTUATOR)) return NOT_ALLOWED;
  const rows = await tenderPrisma.actuatorOption.findMany({
    select: { value: true },
    orderBy: { value: "asc" },
  });
  return { success: true, data: rows.map((r) => r.value) };
}

export const saveActuatorWithRmCodeAction = withLog(
  async (id: string, actuator: string | null) => {
    await requireUser();
    if (!(await access()).isEditable(ACTUATOR) || !(await inScope(id))) return NOT_ALLOWED;

    const value = actuator?.trim() ? normalizeActuatorPart(actuator) : null;
    if (!value) {
      await tenderPrisma.contractReview.update({
        where: { id },
        data: { actuator: null, rmCodeForActuator: null },
      });
      return { success: true, data: { id, actuator: null, rmCodeForActuator: null } };
    }

    const [aRaw, bRaw] = value.split("@");
    const a = normalizeActuatorPart(aRaw ?? "");
    const b = normalizeActuatorPart(bRaw ?? "");
    if (!a || !b) {
      return { success: false, error: "Invalid actuator format. Expected L7@L6." };
    }

    const option = await tenderPrisma.actuatorOption.findUnique({
      where: { value: `${a}@${b}` },
      select: { rmCodeForActuator: true },
    });
    if (!option) {
      return { success: false, error: `Actuator "${value}" is not in the synced option list.` };
    }

    const rmCodeForActuator = option.rmCodeForActuator;
    await tenderPrisma.contractReview.update({
      where: { id },
      data: { actuator: `${a}@${b}`, rmCodeForActuator },
    });
    return { success: true, data: { id, actuator: `${a}@${b}`, rmCodeForActuator } };
  },
  (res, id) =>
    res.success
      ? { action: "UPDATE", tableName: TABLE, recordId: id, details: `Updated Actuator on contract review #${id}` }
      : null,
);
