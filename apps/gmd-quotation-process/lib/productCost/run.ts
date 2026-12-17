// Product cost update – DB / sheet side: dry run, apply, settings, nightly mail. The rules are in engine.ts.
import "server-only";
import { sheets as googleSheets } from "@googleapis/sheets";
import { Prisma } from "@gmd/db-quotation";
import { prisma } from "@/lib/prisma";
import { getOAuthClient } from "@/lib/googleAuth";
import { deriveMapKey } from "@/lib/actuatorCost";
import { selectActuator } from "@/lib/actuatorSelect";
import { loadActuatorMaster } from "@/lib/actuatorSheet";
import { buildRawMaterialsCostMap } from "@/lib/gmd2to1CostLookup";
import { NOT_SENT_CLOSURE_STATUS, SENT_CLOSURE_STATUS } from "@/lib/closureStatus";
import { isSmtpConfigured, sendPbgMail } from "@/lib/services/mailer";
import { getUsdInrRate } from "@/lib/gmd_lib/exchangeRate";
import { parseAnyDate } from "./sources";
import type { Attrs } from "./attrs";
import { type ActuatorPricer, type Issue, keptWithRate, type Plan, type PlanRow, planProductCost, type RawQuote, type RmIn, type Usage, type WriteBack } from "./engine";
import { parseSource } from "./sources";
import { parseReviewValues, type ReviewPrice } from "./review";
import { type CostChange, type LinePlan, planLineUpdates } from "./quotationLines";
import { isActuatorCandidate } from "@/lib/actuatorCost";
import { bomIdsUsing, loadBomLineChanges } from "@/lib/bomCost-server";
import { recalculateItem } from "@/lib/costCalculator";
import { colLetter, flag, num, SETTING_DEFS, type Settings, validateSetting, withDefaults } from "./settings";

const GMD_CLIENTS_WISE = "1sf-uCfCSAUovNAWJSiSyojTPFvUSzmp23keF0ymkjIE"; // same default as scripts/sync-valve-cost-from-sheet.ts
const AUDIT_MASTER = "RAW_MATERIAL";
const NO_FREE_STOCK = new Map<string, number>(); // stock actuators have the old wiring diagram: never priced here

export interface StoredRun { rows: PlanRow[]; writeBacks: WriteBack[]; issues: Issue[]; cvSheet: { id: string; tab: string; codeCol: string | null } }

// ------------------------------------------------------------------ settings

export async function loadSettings(): Promise<Settings> {
  const rows = await prisma.productCostSetting.findMany();
  // The settings page is gone (Puja, 17 Dec 2026: cost lives on Raw Material only). A blank saved there means "default",
  // and every item is updated automatically.
  return { ...withDefaults(Object.fromEntries(rows.filter((r) => r.value?.trim() && !/=\s*,/.test(r.value)).map((r) => [r.key, r.value]))), SCOPE_ALL_ITEMS: "1", AUTO_APPLY: "1" };
}

/** Saves the changed keys only; refused as a whole when any value is unusable. Every change is in MasterAuditLog. */
export async function saveSettings(values: Record<string, string>, by: string): Promise<{ saved: number; errors: string[] }> {
  const errors = Object.entries(values).map(([k, v]) => validateSetting(k, v)).filter((e): e is string => !!e);
  if (errors.length) return { saved: 0, errors };
  const cur = await loadSettings();
  const changed = Object.entries(values).filter(([k, v]) => (cur[k] ?? "") !== v.trim());
  await prisma.$transaction(changed.flatMap(([key, v]) => [
    prisma.productCostSetting.upsert({ where: { key }, create: { key, value: v.trim(), updatedBy: by }, update: { value: v.trim(), updatedBy: by } }),
    prisma.masterAuditLog.create({ data: { master: "PRODUCT_COST_SETTING", recordKey: key, action: "UPDATE", field: "value", oldValue: cur[key] ?? null, newValue: v.trim(), by } }),
  ]));
  return { saved: changed.length, errors: [] };
}

// ------------------------------------------------------------------ inputs

async function readTab(id: string, tab: string): Promise<string[][]> {
  const sheets = googleSheets({ version: "v4", auth: getOAuthClient() });
  const res = await sheets.spreadsheets.values.get({ spreadsheetId: id, range: `'${tab}'!A:ZZ`, valueRenderOption: "FORMATTED_VALUE" });
  return (res.data.values ?? []).map((r) => r.map((v) => String(v ?? "")));
}

const cvId = (s: Settings) => s.CV_SPREADSHEET_ID || process.env.CLIENTS_WISE_SPREADSHEET_ID || GMD_CLIENTS_WISE;

async function loadQuotes(s: Settings): Promise<{ quotes: RawQuote[]; issues: Issue[]; codeCol: number | null }> {
  const cv = parseSource(await readTab(cvId(s), s.CV_TAB), { source: "CV", columns: s.CV_COLUMNS, fallbackCurrency: null });
  const issues = [...cv.issues];
  let tina: RawQuote[] = [];
  if (!s.TINA_TAB) issues.push({ source: "TINA", row: 0, reason: "Tina's rate list not set up (settings: spreadsheet id, tab, columns) – not read" });
  else {
    try {
      const t = parseSource(await readTab(s.TINA_SPREADSHEET_ID || cvId(s), s.TINA_TAB), { source: "TINA", columns: s.TINA_COLUMNS, fallbackCurrency: /INR/i.test(s.TINA_CURRENCY) ? "INR" : "USD", supplier: s.TINA_SUPPLIER || "Tina" });
      tina = t.quotes; issues.push(...t.issues);
    } catch (e) { issues.push({ source: "TINA", row: 0, reason: `Tina's rate list could not be read: ${e instanceof Error ? e.message : e}` }); }
  }
  return { quotes: [...cv.quotes, ...tina], issues, codeCol: cv.codeCol };
}

const dec = (d: Prisma.Decimal | null) => (d == null ? null : Number(d));
const usdOf = (s: string | null) => (s?.trim() && Number.isFinite(Number(s)) && Number(s) > 0 ? Number(s) : null);

async function loadRms(): Promise<RmIn[]> {
  const rows = await prisma.rawMaterial.findMany({
    where: { erpItemCode: { not: null } },
    select: { erpItemCode: true, itemNameAuto: true, itemNameDerived: true, l2ValveType: true, l3Dia: true, l4Component: true, l5Material: true, l6Std: true, l7Dimension: true, cost: true, usdRateOption: true },
  });
  return rows.map((r) => ({ ...r, code: r.erpItemCode!, cost: dec(r.cost) && dec(r.cost)! > 0 ? dec(r.cost) : null, usd: usdOf(r.usdRateOption) }));
}

// ------------------------------------------------------------------ reviewed prices

/** The reviewed price tab, read on every run (nightly included). Not set up / unreadable = said, the run goes on. */
async function loadReviewed(s: Settings): Promise<{ reviewed: Map<string, ReviewPrice>; issues: Issue[] }> {
  const id = (s.REVIEW_SPREADSHEET_ID ?? "").trim(), tab = (s.REVIEW_TAB ?? "").trim();
  if (!id || !tab) return { reviewed: new Map(), issues: [{ source: "REVIEW", row: 0, reason: "Reviewed price sheet not set (settings) – not read" }] };
  try {
    const { rows, errors } = parseReviewValues(await readTab(id, tab));
    return { reviewed: new Map(rows.map((r) => [r.code, r])), issues: errors.map((e) => ({ source: "REVIEW", row: Number(/line (\d+)/.exec(e)?.[1] ?? 0), reason: `${tab}: ${e}` })) };
  } catch (e) {
    return { reviewed: new Map(), issues: [{ source: "REVIEW", row: 0, reason: `Reviewed price tab ${tab} not read: ${e instanceof Error ? e.message : e}` }] };
  }
}

/** RM codes with a BOM record: a component of an FG BOM, or an FG item (FullItem) that has a BOM. */
async function loadBomCodes(): Promise<Set<string>> {
  const [comp, fg] = await Promise.all([
    prisma.rawMaterial.findMany({ where: { erpItemCode: { not: null }, bomComponents: { some: {} } }, select: { erpItemCode: true } }),
    prisma.fullItem.findMany({ where: { boms: { some: {} } }, select: { itemCode: true } }),
  ]);
  return new Set([...comp.map((r) => r.erpItemCode!), ...fg.map((f) => f.itemCode)].filter(Boolean).map((c) => String(c).trim().toUpperCase()));
}

/** RM codes on a pending docket (offer not sent, not frozen) line that is not validated. */
/** Lines of pending dockets (offer not sent, not frozen) that are not validated. */
const PENDING_LINE_WHERE: Prisma.EnquiryItemWhereInput = {
  // Blank-safe on purpose: a NOT / not-in on a nullable column also drops the NULL rows in SQL, so each blank is said.
  OR: [{ validation: null }, { validation: { not: "Yes" } }],
  enquiry: {
    emailSentBy: null,
    AND: [
      { OR: [{ closureStatus: null }, { closureStatus: { notIn: [SENT_CLOSURE_STATUS, NOT_SENT_CLOSURE_STATUS] } }] },
      // Frozen = APM Yes and the one-time PDF made (isEnquiryFrozen).
      { OR: [{ apm: null }, { apm: { not: "Yes" } }, { offerPdfGeneratedAt: null }] },
    ],
  },
};

async function loadUsage(): Promise<Map<string, Usage>> {
  const items = await prisma.enquiryItem.findMany({
    where: PENDING_LINE_WHERE,
    select: { erpItemCode: true, costRefCode: true, rmItemCode: true },
  });
  const m = new Map<string, Usage>();
  for (const it of items) for (const c of [it.erpItemCode, it.costRefCode, it.rmItemCode]) if (c?.trim()) m.set(c.trim().toUpperCase(), { pending: true });
  return m;
}

const ITEM_TYPE: Record<string, string> = { BFV: "BUTTERFLY VALVE", "KNIFE GATE VALVE": "KNIFE GATE VALVE" };

async function actuatorPricer(s: Settings): Promise<{ pricer: ActuatorPricer; error: string | null }> {
  let master: Awaited<ReturnType<typeof loadActuatorMaster>>;
  try { master = await loadActuatorMaster(); } catch (e) {
    const error = `actuator master could not be read: ${e instanceof Error ? e.message : e}`;
    return { pricer: () => ({ parts: [], pending: [error], flags: [] }), error };
  }
  const { rmLookupCodes } = await import("@/lib/actuatorSelect");
  const rm = await buildRawMaterialsCostMap(rmLookupCodes(master, []));
  const directMaxDn = num(s, "SLUICE_GEARBOX_ABOVE_DN") ?? undefined;
  const pricer: ActuatorPricer = (r: RmIn, a: Attrs, extra: number | null) => {
    const itemType = a.type === "SLUICE VALVE" ? (a.seat === "RESILIENT" ? "SLUICE VALVE-RESILIENT SEATED" : "SLUICE VALVE-METAL SEATED") : ITEM_TYPE[a.type ?? ""];
    if (!itemType) return { parts: [], pending: [`no actuator mapping for ${a.type}`], flags: [] };
    const mapKey = deriveMapKey({ itemType, size: a.dn ? String(a.dn) : null, pnRating: a.pn });
    if (!mapKey) return { parts: [], pending: ["PN not readable from the item name"], flags: [] };
    const { selection: sel, missing } = selectActuator(
      { mapKey, actuatorItem: false, qty: 1, text: r.itemNameAuto ?? "", adaptor: extra, assembly: 0, origin: "INDIAN", directMaxDn },
      master, NO_FREE_STOCK, rm,
    );
    const parts = [
      ...(sel.act ? [{ label: `Actuator ${sel.act.make} ${sel.act.model ?? ""}`.trim(), amount: sel.act.rate }] : []),
      ...(sel.gb ? [{ label: `Viral gearbox ${sel.gb.model ?? ""}`.trim(), amount: sel.gb.rate }] : []),
      ...(extra != null ? [{ label: "Adaptor / assembly (est.)", amount: extra }] : []),
    ];
    const pending = [...missing, ...parts.filter((p) => p.amount == null).map((p) => `${p.label}: no price`)];
    return { parts, pending: [...new Set(pending)], flags: sel.flags.map((f) => `Actuator: ${f}`) };
  };
  return { pricer, error: null };
}

// ------------------------------------------------------------------ USD rate

/** The rate a run uses: the typed RBI rate while it is recent, else the live rate (no one has to type it). */
export async function effectiveUsdRate(s: Settings, now = new Date()): Promise<{ rate: number | null; note: string }> {
  const typed = num(s, "USD_INR_RBI");
  const date = parseAnyDate(s.USD_INR_RBI_DATE ?? "");
  const maxDays = num(s, "USD_RBI_MAX_AGE_DAYS") ?? 3;
  if (typed && date && (now.getTime() - date.getTime()) / 86400_000 <= maxDays) return { rate: typed, note: `RBI rate ${typed} (${s.USD_INR_RBI_DATE})` };
  try {
    const live = await getUsdInrRate(true);
    return { rate: Number(live.rate.toFixed(4)), note: `USD/INR ${live.rate.toFixed(2)} live (${live.source}) – ${typed ? "typed RBI rate is older than " + maxDays + " days" : "no RBI rate typed"}` };
  } catch (e) {
    if (typed) return { rate: typed, note: `RBI rate ${typed} (${s.USD_INR_RBI_DATE || "undated"}) – live rate unavailable` };
    return { rate: null, note: `no USD rate (live rate unavailable: ${e instanceof Error ? e.message : e}) – USD quotes not costed` };
  }
}

// ------------------------------------------------------------------ dry run

export async function runDry(trigger: "MANUAL" | "NIGHTLY", by: string): Promise<{ runId: string; summary: Plan["summary"]; settingsNote: string[] }> {
  const run = await prisma.productCostRun.create({ data: { mode: "DRY", trigger, by } });
  try {
    const stored0 = await loadSettings();
    const usd = await effectiveUsdRate(stored0);
    const s: Settings = { ...stored0, USD_INR_RBI: usd.rate == null ? "" : String(usd.rate) };
    const [{ quotes, issues: srcIssues, codeCol }, rms, usage, act, bomCodes, { reviewed, issues: reviewIssues }] = await Promise.all([loadQuotes(s), loadRms(), loadUsage(), actuatorPricer(s), loadBomCodes(), loadReviewed(s)]);
    const plan = planProductCost({ quotes, rms, usage, settings: s, pricer: act.pricer, bomCodes, reviewed });
    const issues = [...srcIssues, ...reviewIssues, ...(act.error ? [{ source: "ACTUATOR", row: 0, reason: act.error }] : []), ...plan.issues];
    const settingsNote = [
      usd.note,
      `USD × ${s.USD_MARKUP}`, `New Global −${s.NEW_GLOBAL_DISCOUNT_PCT}%`, `TPAV ×${s.TPAV_DI_AIR_FACTOR}`, `sluice gearbox above DN${s.SLUICE_GEARBOX_ABOVE_DN}`,
    ];
    const summary = { ...plan.summary, issues: issues.length };
    const stored: StoredRun = { rows: plan.rows, writeBacks: plan.writeBacks, issues, cvSheet: { id: cvId(s), tab: s.CV_TAB, codeCol: codeCol == null ? null : colLetter(codeCol) } };
    await prisma.productCostRun.update({
      where: { id: run.id },
      data: { finishedAt: new Date(), usdInrRbi: num(s, "USD_INR_RBI"), summary: { ...summary, settingsNote } as unknown as Prisma.InputJsonObject, rows: stored as unknown as Prisma.InputJsonObject },
    });
    return { runId: run.id, summary, settingsNote };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await prisma.productCostRun.update({ where: { id: run.id }, data: { finishedAt: new Date(), error } });
    throw e;
  }
}

export async function getRun(id: string) {
  const r = await prisma.productCostRun.findUnique({ where: { id } });
  if (!r) return null;
  return { ...r, stored: (r.rows ?? { rows: [], writeBacks: [], issues: [] }) as unknown as StoredRun };
}

export const latestDryRun = () => prisma.productCostRun.findFirst({ where: { mode: "DRY", finishedAt: { not: null } }, orderBy: { startedAt: "desc" }, select: { id: true } });

// ------------------------------------------------------------------ apply

export interface ApplyResult { applyRunId: string; written: number; skipped: { code: string; reason: string }[]; writeBacks: number; writeBackSkipped: { row: number; reason: string }[]; sheetError: string | null; lines: LineSyncResult }

/** Writes the dry run's CHANGE rows (all, or only `codes`) and its col U write-backs. A row whose cost moved since the dry run, or that left the scope, is skipped. */
// includeKept: Kept rows with a new rate are written too (by choice, outside the pending-docket scope). A ticked Kept row is
// written because it was ticked. Both are logged as PRODUCT_COST_UPDATE_OUT_OF_SCOPE.
export async function applyRun(dryRunId: string, codes: string[] | null, by: string, includeKept = false): Promise<ApplyResult> {
  const dry = await getRun(dryRunId);
  if (!dry || dry.mode !== "DRY" || !dry.finishedAt || dry.error) throw new Error("Dry run not found or not finished.");
  if (dry.appliedAt) throw new Error(`This dry run was already applied (${dry.appliedAt.toISOString().slice(0, 16)} by ${dry.appliedBy}). Run a new dry run.`);
  const s = await loadSettings();
  const maxH = num(s, "DRY_RUN_MAX_AGE_HOURS") ?? 24;
  if (Date.now() - dry.finishedAt.getTime() > maxH * 3600_000) throw new Error(`Dry run is older than ${maxH} h – run a new dry run first.`);

  const want = codes ? new Set(codes) : null;
  const rows = dry.stored.rows.filter((r) => r.newCost != null && (want ? want.has(r.code) && (r.status === "CHANGE" || keptWithRate(r)) : r.status === "CHANGE" || (includeKept && keptWithRate(r))));
  const outOfScope = new Set(rows.filter((r) => r.status === "KEPT").map((r) => r.code));
  const allItems = flag(s, "SCOPE_ALL_ITEMS");
  const current = new Map((await prisma.rawMaterial.findMany({ where: { erpItemCode: { in: rows.map((r) => r.code) } }, select: { id: true, erpItemCode: true, cost: true, usdRateOption: true } })).map((r) => [r.erpItemCode!, r]));
  const usage = await loadUsage();
  const skipped: ApplyResult["skipped"] = [];
  const ops: Prisma.PrismaPromise<unknown>[] = [];
  const changes: CostChange[] = [];
  for (const r of rows) {
    const c = current.get(r.code);
    if (!c) { skipped.push({ code: r.code, reason: "no longer in the Raw Material master" }); continue; }
    const nowCost = dec(c.cost) && dec(c.cost)! > 0 ? dec(c.cost) : null;
    if ((nowCost ?? -1) !== (r.oldCost ?? -1) && !(nowCost != null && r.oldCost != null && Math.abs(nowCost - r.oldCost) < 0.005)) { skipped.push({ code: r.code, reason: `cost changed since the dry run (now ${nowCost ?? "blank"})` }); continue; }
    if (nowCost != null && !allItems && !r.reviewed && !outOfScope.has(r.code) && !usage.get(r.code)?.pending) { skipped.push({ code: r.code, reason: "no longer on a pending docket" }); continue; }
    const action = outOfScope.has(r.code) ? "PRODUCT_COST_UPDATE_OUT_OF_SCOPE" : r.reviewed ? "PRODUCT_COST_UPDATE_REVIEWED" : "PRODUCT_COST_UPDATE";
    const newUsd = r.newUsd != null ? String(r.newUsd) : c.usdRateOption;
    ops.push(prisma.rawMaterial.update({ where: { id: c.id }, data: { cost: r.newCost!, usdRateOption: newUsd } }));
    changes.push({ code: r.code, oldCost: nowCost, newCost: r.newCost! });
    ops.push(prisma.supplierRateHistory.create({ data: { erpItemCode: r.code, oldUsd: usdOf(c.usdRateOption), newUsd: usdOf(newUsd), oldCost: nowCost, newCost: r.newCost, supplier: `Product cost update: ${r.basis}`.slice(0, 500), changedBy: by } }));
    ops.push(prisma.masterAuditLog.create({ data: { master: AUDIT_MASTER, recordKey: r.code, action, field: "cost", oldValue: nowCost == null ? null : String(nowCost), newValue: String(r.newCost), by } }));
    if ((c.usdRateOption ?? null) !== (newUsd ?? null)) ops.push(prisma.masterAuditLog.create({ data: { master: AUDIT_MASTER, recordKey: r.code, action, field: "usdCost", oldValue: c.usdRateOption, newValue: newUsd, by } }));
  }
  if (ops.length) await prisma.$transaction(ops);
  const written = rows.length - skipped.length;
  // The new costs onto the pending quotation lines that took the old RM cost.
  let lines: LineSyncResult;
  try { lines = await pushToQuotationLines(changes, by); } catch (e) { lines = { updated: 0, left: [], failed: [{ code: "", docket: null, itemName: "", reason: e instanceof Error ? e.message : String(e) }] }; }

  // RM code into CONSOLIDATED_VALVES col U: only a blank cell, re-read just before writing.
  const wb = dry.stored.writeBacks.filter((w) => !want || want.has(w.code));
  const writeBackSkipped: ApplyResult["writeBackSkipped"] = [];
  let writeBacks = 0, sheetError: string | null = null;
  const { id, tab, codeCol } = dry.stored.cvSheet;
  if (wb.length && codeCol) {
    try {
      const sheets = googleSheets({ version: "v4", auth: getOAuthClient() });
      const res = await sheets.spreadsheets.values.batchGet({ spreadsheetId: id, ranges: wb.map((w) => `'${tab}'!${codeCol}${w.row}`) });
      const data: { range: string; values: string[][] }[] = [];
      wb.forEach((w, i) => {
        const now = String(res.data.valueRanges?.[i]?.values?.[0]?.[0] ?? "").trim();
        if (now) return void writeBackSkipped.push({ row: w.row, reason: now === w.code ? "already has this code" : `already has ${now}` });
        data.push({ range: `'${tab}'!${codeCol}${w.row}`, values: [[w.code]] });
      });
      if (data.length) {
        await sheets.spreadsheets.values.batchUpdate({ spreadsheetId: id, requestBody: { valueInputOption: "RAW", data } });
        writeBacks = data.length;
        await prisma.masterAuditLog.createMany({ data: data.map((d) => ({ master: "CONSOLIDATED_VALVES", recordKey: d.range, action: "RM_CODE_WRITE_BACK", field: "RM CODE", oldValue: null, newValue: d.values[0][0], by })) });
      }
    } catch (e) { sheetError = `CONSOLIDATED_VALVES write failed: ${e instanceof Error ? e.message : e}`; }
  } else if (wb.length) sheetError = "RM CODE column not set in settings – no write-back";

  const applied = await prisma.productCostRun.create({
    data: { mode: "APPLY", trigger: "MANUAL", by, dryRunId, finishedAt: new Date(), usdInrRbi: dry.usdInrRbi, summary: { written, outOfScope: outOfScope.size, skipped, lines, writeBacks, writeBackSkipped, sheetError, codes: codes ?? (includeKept ? "all incl. kept" : "all") } as unknown as Prisma.InputJsonObject, error: sheetError },
  });
  await prisma.productCostRun.update({ where: { id: dryRunId }, data: { appliedAt: new Date(), appliedBy: by } });
  return { applyRunId: applied.id, written, skipped, writeBacks, writeBackSkipped, sheetError, lines };
}

// ------------------------------------------------------------------ quotation lines

export interface LineSyncResult { updated: number; left: { code: string; docket: string | null; itemName: string; reason: string }[]; failed: { code: string; docket: string | null; itemName: string; reason: string }[] }
const LINE_AUDIT_MASTER = "QUOTATION_LINE";

/** Product cost of the pending, not validated quotation lines of these RM codes (rules in quotationLines.ts). Audited per line. */
export async function pushToQuotationLines(changes: CostChange[], by: string): Promise<LineSyncResult> {
  const out: LineSyncResult = { updated: 0, left: [], failed: [] };
  if (!changes.length) return out;
  const codes = [...new Set(changes.map((c) => c.code.trim().toUpperCase()))];
  const usingBoms = await bomIdsUsing(codes);
  const rows = await prisma.enquiryItem.findMany({
    where: { AND: [PENDING_LINE_WHERE, { OR: [{ rmItemCode: { in: codes } }, { costRefCode: { in: codes } }, { bomId: { in: usingBoms } }] }] },
    select: { id: true, itemName: true, bomId: true, costRefCode: true, rmItemCode: true, parentItemId: true, productCost: true, bareValveCost: true, actuatorBreakdown: true, operationType: true, itemType: true, actCode: true, gbCode: true, enquiry: { select: { apm: true } } },
  });
  const n = (d: Prisma.Decimal | null) => (d == null ? null : Number(d));
  const actuatedRow = (r: (typeof rows)[number]) => isActuatorCandidate(r) && (r.actCode != null || r.gbCode != null || r.actuatorBreakdown != null);
  const bomLines = await loadBomLineChanges(rows.map((r) => ({ id: r.id, bomId: r.bomId, rmItemCode: r.rmItemCode, actuated: actuatedRow(r) })), changes);
  const plan = planLineUpdates(rows.map((r) => ({
    id: r.id, docket: r.enquiry.apm, itemName: r.itemName, bomId: r.bomId, costRefCode: r.costRefCode, rmItemCode: r.rmItemCode, parentItemId: r.parentItemId,
    productCost: n(r.productCost), bareValveCost: n(r.bareValveCost),
    actuatorTotal: (r.actuatorBreakdown as { total?: number | null } | null)?.total ?? null,
    actuated: actuatedRow(r),
  })), changes, bomLines);
  const { applyActuatorToItem } = await import("@/lib/actuatorItem");
  for (const p of plan) {
    const who = { code: p.code, docket: p.docket, itemName: p.itemName };
    if (p.action === "LEFT" || p.newCost == null) { out.left.push({ ...who, reason: p.reason ?? "no cost" }); continue; }
    try {
      if (p.actuated) {
        // The bare valve cost is the RM cost; the total (valve + actuator + gearbox + adaptor + assembly) is re-priced from it.
        const r = rows.find((x) => x.id === p.id)!;
        const total = (r.actuatorBreakdown as { total?: number | null } | null)?.total ?? null;
        const typedWhole = r.productCost != null && !(total != null && Math.abs(Number(r.productCost) - total) < 0.01);
        await prisma.enquiryItem.update({ where: { id: p.id }, data: { bareValveCost: p.newCost, ...(typedWhole ? { productCost: null } : {}) } });
        const res = await applyActuatorToItem(p.id);
        if (!res.item) throw new Error(res.skipped ?? "actuator not re-priced");
      } else {
        await recalculateItem(p.id, { productCost: p.newCost });
      }
      await prisma.masterAuditLog.create({ data: { master: LINE_AUDIT_MASTER, recordKey: `${p.docket ?? "-"} / ${p.code} / ${p.id}`, action: "PRODUCT_COST_FROM_RM", field: p.actuated ? "bareValveCost" : "productCost", oldValue: p.oldCost == null ? null : String(p.oldCost), newValue: String(p.newCost), by } });
      out.updated++;
    } catch (e) {
      out.failed.push({ ...who, reason: e instanceof Error ? e.message : String(e) });
    }
  }
  return out;
}

/** Catch-up for Applies made before the lines were updated: each code's latest product cost update whose new cost is still on the RM. */
export async function syncQuotationLinesFromAppliedCosts(by: string): Promise<LineSyncResult & { codes: number }> {
  const audits = await prisma.masterAuditLog.findMany({ where: { master: AUDIT_MASTER, field: "cost", action: { startsWith: "PRODUCT_COST_UPDATE" } }, orderBy: { at: "desc" } });
  const latest = new Map<string, (typeof audits)[number]>();
  for (const a of audits) if (!latest.has(a.recordKey)) latest.set(a.recordKey, a);
  const rms = await prisma.rawMaterial.findMany({ where: { erpItemCode: { in: [...latest.keys()] } }, select: { erpItemCode: true, cost: true } });
  const now = new Map(rms.map((r) => [r.erpItemCode!, dec(r.cost)]));
  const changes: CostChange[] = [];
  for (const [code, a] of latest) {
    const nc = Number(a.newValue), cur = now.get(code);
    if (!Number.isFinite(nc) || cur == null || Math.abs(cur - nc) >= 0.005) continue; // changed again since: not ours to push
    changes.push({ code, oldCost: a.oldValue == null || a.oldValue === "" ? null : Number(a.oldValue), newCost: nc });
  }
  return { ...(await pushToQuotationLines(changes, by)), codes: changes.length };
}

// ------------------------------------------------------------------ nightly

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const money = (n: number | null) => (n == null ? "blank" : `₹${Math.round(n).toLocaleString("en-IN")}`);

/** "Update costs now" on Raw Material: the nightly work at once, without the mail. */
export async function updateCostsNow(by: string): Promise<{ written: number; skipped: number; linesUpdated: number; noRate: number; toCheck: number; sheetRowsNotUsed: number }> {
  const { runId, summary } = await runDry("MANUAL", by);
  const applied = summary.changes + summary.writeBacks > 0 ? await applyRun(runId, null, by) : null;
  return { written: applied?.written ?? 0, skipped: applied?.skipped.length ?? 0, linesUpdated: applied?.lines.updated ?? 0, noRate: summary.noRate, toCheck: summary.kept, sheetRowsNotUsed: summary.issues };
}

/** Nightly: a dry run, then (AUTO_APPLY on) the same Apply as the button, then the mail of what changed and the flags. */
export async function runNightly(): Promise<{ runId: string; summary: Plan["summary"]; applied: ApplyResult | null; applyError: string | null; mailed: boolean; mailError: string | null }> {
  const { runId, summary, settingsNote } = await runDry("NIGHTLY", "system:nightly");
  const s = await loadSettings();
  let applied: ApplyResult | null = null, applyError: string | null = null;
  if (flag(s, "AUTO_APPLY") && summary.changes + summary.writeBacks > 0) {
    try { applied = await applyRun(runId, null, "system:auto-apply"); } catch (e) { applyError = e instanceof Error ? e.message : String(e); }
  }
  const done = { runId, summary, applied, applyError };
  if (!flag(s, "NIGHTLY_MAIL")) return { ...done, mailed: false, mailError: "nightly mail off in settings" };
  if (!isSmtpConfigured()) return { ...done, mailed: false, mailError: "SMTP not configured" };
  const run = (await getRun(runId))!;
  const flagged = run.stored.rows.filter((r) => r.flags.length);
  const base = (process.env.NEXTAUTH_URL ?? process.env.APP_BASE_URL ?? "").replace(/\/$/, "");
  const lines = flagged.slice(0, 300).map((r) => `<tr><td>${esc(r.code)}</td><td>${esc(r.name)}</td><td>${money(r.oldCost)}</td><td>${money(r.newCost)}</td><td>${esc(r.flags.join(" · "))}</td></tr>`).join("");
  const issues = run.stored.issues.slice(0, 100).map((i) => `<li>${esc(i.source)}${i.row ? ` row ${i.row}` : ""}: ${esc(i.reason)}</li>`).join("");
  const appliedLine = applied
    ? `<p><b>Applied automatically: ${applied.written} cost(s) written, ${applied.skipped.length} skipped, ${applied.writeBacks} RM code(s) written to CONSOLIDATED_VALVES.</b>${applied.sheetError ? ` ${esc(applied.sheetError)}` : ""}</p>`
    : applyError ? `<p><b>Automatic apply failed: ${esc(applyError)}</b> – nothing was written.</p>` : "";
  const html = `<p>Product cost run ${new Date().toISOString().slice(0, 10)}${applied ? "" : " – dry run, nothing was changed"}.</p>${appliedLine}
<p>${summary.changes} cost changes${applied ? "" : " waiting for Apply"} · ${summary.flagged} flagged · ${summary.noRate} without a rate · ${summary.writeBacks} RM codes for CONSOLIDATED_VALVES · ${summary.issues} sheet rows not used.<br>${esc(settingsNote.join(" · "))}</p>
${base ? `<p><a href="${base}/raw_material">Open Raw Material</a></p>` : ""}
<table border="1" cellpadding="4" cellspacing="0" style="border-collapse:collapse;font-size:12px"><tr><th>RM code</th><th>Item</th><th>Old</th><th>New</th><th>Flags</th></tr>${lines}</table>
${flagged.length > 300 ? `<p>… ${flagged.length - 300} more on the page.</p>` : ""}${issues ? `<p>Sheet rows not used:</p><ul>${issues}</ul>` : ""}`;
  const text = `Product cost dry run: ${summary.changes} changes, ${summary.flagged} flagged, ${summary.noRate} without a rate.\n` + flagged.slice(0, 300).map((r) => `${r.code} ${money(r.oldCost)} -> ${money(r.newCost)}: ${r.flags.join("; ")}`).join("\n");
  const to = s.FLAG_MAIL_TO.split(",").map((x) => x.trim()).filter(Boolean);
  if (!to.length) return { ...done, mailed: false, mailError: "no recipient in settings" };
  const subject = applied ? `Product costs updated – ${applied.written} changed, ${summary.flagged} flags` : `Product cost dry run – ${summary.flagged} flags, ${summary.changes} changes`;
  const res = await sendPbgMail({ to, subject, html, text: (applied ? `Applied: ${applied.written} written, ${applied.skipped.length} skipped.\n` : "") + text });
  return { ...done, mailed: res.ok, mailError: res.ok ? null : res.error ?? "send failed" };
}

export { SETTING_DEFS };
