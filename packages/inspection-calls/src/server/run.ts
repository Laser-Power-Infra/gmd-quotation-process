import "server-only";
import { prisma } from "@gmd/db-tender";
import { stockPrisma } from "@gmd/db-stock";
import { computeStockAllocation } from "@gmd/stock-allocation/server";
import type { InputsLoader } from "@gmd/stock-allocation/types";
import { parseGmdDate } from "@gmd/ui/lib/dateParse";
import { buildMessage, niceDate, type MessageItem } from "../message";
import { whatsappPayload } from "../whatsappPayload";
import { decide, expectedReady, isSunday, offerStep, upcomingStep, type Action } from "../rules";
import type { Person } from "../types";
import { loadSettingValues, positive } from "./settings";
import { istDay } from "./time";

type Trigger = NonNullable<Awaited<ReturnType<typeof prisma.callTrigger.findFirst>>>;
interface LiveLine { id: string; contractNo: string; itemCode: string; itemName: string; party: string; poNo: string | null; project: string | null; offerDone: boolean }
interface Draft { type: string; person: Person; contractNo: string; itemCode: string; keyLot: string; lot: string; qty: number | null; basis: string; openedOn: string; windowStart?: string; windowEnd?: string }

export interface RunResult { day: string; live: boolean; skipped?: string; opened: number; closed: number; messages: number; sent: number; failed: number; held: number }

const lineKey = (contractNo: string, itemCode: string) => `${contractNo}|${itemCode}`;
const toDay = (s: string | null | undefined): string | null => {
  const d = parseGmdDate(s);
  return d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : null;
};
const link = () => `${(process.env.APP_BASE_URL ?? "").replace(/\/+$/, "")}/inspection_calls`;

/** Live Contract Review lines with MC received: the same rule the Stock Allocation engine uses. */
async function liveLines(): Promise<LiveLine[]> {
  const rows = await prisma.contractReview.findMany({
    where: { OR: [{ status: null }, { status: "" }], clearanceStatus: "APPROVED", mcReceivedPending: { equals: "Received", mode: "insensitive" } },
    select: { id: true, contractNo: true, itemCode: true, itemName: true, partyNameDump: true, erpPartyNameFromGmdSupplyHistory: true, poNo: true, projectReference: true, offerPendingDone: true },
    orderBy: { id: "asc" },
  });
  return rows.map((r) => ({
    id: r.id, contractNo: r.contractNo, itemCode: r.itemCode, itemName: r.itemName ?? r.itemCode,
    party: r.partyNameDump || r.erpPartyNameFromGmdSupplyHistory || "-", poNo: r.poNo, project: r.projectReference,
    offerDone: (r.offerPendingDone ?? "").trim().toUpperCase() === "DONE",
  }));
}

function statusLabel(t: Trigger, action: Action, today: string): string {
  if (action === "escalate") return `Escalated: ${t.person} has not raised the call`;
  if (action === "remind") return "Reminder";
  if (t.type === "PREPARE") return "Prepare call";
  if (t.type === "GRN") return "Raise call now";
  if (t.type === "ASSEMBLY") return "Assembly needed";
  return t.openedOn < today ? "Overdue" : "Due today";
}

function itemOf(t: Trigger, lines: Map<string, LiveLine>, byContract: Map<string, LiveLine[]>, status: string): MessageItem {
  const line = lines.get(lineKey(t.contractNo, t.itemCode)) ?? byContract.get(t.contractNo)?.[0];
  return {
    contractNo: t.contractNo, party: line?.party ?? "-", poNo: line?.poNo ?? null, project: line?.project ?? null,
    item: t.itemCode ? (line?.itemName ?? t.itemCode) : "Planned inspection lot", qty: t.qty,
    lotText: t.lot ? `Lot ${t.lot}` : "", basis: t.basis ?? "", windowStart: t.windowStart ?? t.openedOn, windowEnd: t.windowEnd, status,
  };
}

/**
 * Puts the message on the RabbitMQ queue the WhatsApp (Evolution) worker reads. Returns null once the broker has
 * taken it, so "SENT" in the log means queued: delivery itself is the worker's.
 */
async function postWhatsApp(to: string, text: string): Promise<string | null> {
  const url = process.env.RABBITMQ_URL, queue = process.env.WHATSAPP_QUEUE;
  if (!url) return "RABBITMQ_URL is not set.";
  if (!queue) return "WHATSAPP_QUEUE is not set.";
  const { default: amqplib } = await import("amqplib");
  let conn: Awaited<ReturnType<typeof amqplib.connect>> | null = null;
  try {
    // shortcut: one connection per message, fine for a handful a day; share a channel if this ever sends in bulk.
    conn = await amqplib.connect(url, { timeout: 10_000 });
    conn.on("error", () => {}); // a refused queue closes the connection; the await below already reports it
    const ch = await conn.createConfirmChannel();
    await ch.checkQueue(queue); // the queue is the worker's: never create or redeclare it from here
    const body = whatsappPayload(to, text);
    ch.sendToQueue(queue, Buffer.from(JSON.stringify(body)), { persistent: true, contentType: "application/json", messageId: body.id });
    await ch.waitForConfirms();
    return null;
  } catch (err) {
    return `RabbitMQ: ${err instanceof Error ? err.message : "could not queue the message."}`;
  } finally {
    await conn?.close().catch(() => {});
  }
}

/**
 * The daily job: open triggers from Stock Allocation (Rule A), purchase lots (Rule B) and call plans (Rule C), close the
 * ones whose offer is done, then message each person once, grouped by contract. With sending OFF nothing is sent and no
 * reminder clock moves; every message is logged as DRY_RUN.
 */
export async function runInspectionCalls(loadInputs?: InputsLoader, now = new Date()): Promise<RunResult> {
  const today = istDay(now);
  const cfg = await loadSettingValues();
  const live = cfg.live === "true";
  const out: RunResult = { day: today, live, opened: 0, closed: 0, messages: 0, sent: 0, failed: 0, held: 0 };
  if (isSunday(today)) return { ...out, skipped: "Sunday" };

  const clearanceDays = positive(cfg.clearanceDays, 5), transitDays = positive(cfg.transitDays, 3);
  const rules = { reminderDays: positive(cfg.reminderDays, 2), escalationDays: positive(cfg.escalationDays, 4) };
  const lotSizeOf = (contractNo: string) => positive(cfg[`lotSize:${contractNo}`], positive(cfg.lotSize, 500));

  const lines = await liveLines();
  const byKey = new Map(lines.map((l) => [lineKey(l.contractNo, l.itemCode), l]));
  const byContract = new Map<string, LiveLine[]>();
  for (const l of lines) byContract.set(l.contractNo, [...(byContract.get(l.contractNo) ?? []), l]);
  const existing = new Map((await prisma.callTrigger.findMany()).map((t) => [t.key, t]));
  const keyOf = (d: { type: string; person: string; contractNo: string; itemCode: string; keyLot: string }) => [d.type, d.person, d.contractNo, d.itemCode, d.keyLot].join("|");
  /** Creates the trigger once; a closed one is never reopened. */
  const ensure = async (d: Draft) => {
    const key = keyOf(d);
    if (existing.has(key)) return existing.get(key)!;
    const { keyLot: _k, ...data } = d;
    const row = await prisma.callTrigger.create({ data: { key, ...data } });
    existing.set(key, row);
    out.opened++;
    return row;
  };

  // Rule A: stock in hand (physical stock via the Stock Allocation engine; offered stock counts as allocated there)
  const alloc = await computeStockAllocation(loadInputs);
  const balanceById = new Map(alloc.lines.map((l) => [l.id, l.balanceToOffer]));
  const grnLines = new Set([...existing.values()].filter((t) => t.type === "GRN").map((t) => lineKey(t.contractNo, t.itemCode)));
  for (const ol of alloc.offerNow) {
    const l = ol.line;
    const lv = byKey.get(lineKey(l.contractNo, l.itemCode));
    if (!lv || lv.offerDone || ol.offerSent || l.mcPending || grnLines.has(lineKey(l.contractNo, l.itemCode))) continue;
    const balance = balanceById.get(l.id) ?? l.balanceQty, lotSize = lotSizeOf(l.contractNo);
    const washim = existing.get(keyOf({ type: "ASSEMBLY", person: "Washim", contractNo: l.contractNo, itemCode: l.itemCode, keyLot: "" }));
    const step = offerStep({ offerable: ol.offerableQty, balance, lotSize, needsWashim: ol.basis !== "Finished", washimReady: washim?.closedReason === "ready" });
    if (step === "none") continue;
    const where = `@${ol.rmCodes[0]?.location ?? "KGP"}`;
    const base = { contractNo: l.contractNo, itemCode: l.itemCode, keyLot: "", qty: ol.offerableQty, openedOn: today };
    if (step === "washim") await ensure({ ...base, type: "ASSEMBLY", person: "Washim", lot: "", basis: `${ol.basis === "Assemble" ? "Assemble from" : "Fit actuator on"} physical stock ${where}` });
    else await ensure({ ...base, type: "STOCK", person: "Tridip", lot: `1 of ${Math.max(1, Math.ceil(balance / lotSize))}`, basis: `Physical stock ${where}` });
  }

  // Rule B: incoming lots allocated to live contract lines
  const allocs = (await stockPrisma.purchaseAllocation.findMany()).filter((a) => { const l = byKey.get(lineKey(a.contractNo, a.itemCode)); return l && !l.offerDone; });
  const grns = allocs.length
    ? await stockPrisma.grnLine.findMany({ where: { orderVrNo: { in: [...new Set(allocs.map((a) => a.poNo))] }, qtyRecd: { gt: 0 } }, select: { orderVrNo: true, orderSlNo: true, vrDate: true } })
    : [];
  for (const a of allocs) {
    const grnDay = grns.filter((g) => g.orderVrNo === a.poNo && g.orderSlNo === a.poLineNo).map((g) => toDay(g.vrDate)).filter((d): d is string => !!d).sort()[0] ?? null;
    const eta = toDay(a.eta), lot = a.lot?.trim() || `${a.poNo}-${a.poLineNo}`;
    const step = upcomingStep({ eta, grnDay, today, clearanceDays, transitDays });
    const base = { contractNo: a.contractNo, itemCode: a.itemCode, keyLot: lot, lot, qty: a.qty, openedOn: today };
    if (step === "prepare") {
      const basis = `Lot ${lot} expected ready ${niceDate(expectedReady(eta!, clearanceDays, transitDays))}`;
      for (const person of ["Tridip", "Amaresh"] as const) await ensure({ ...base, type: "PREPARE", person, basis });
    } else if (step === "raise") {
      await ensure({ ...base, type: "GRN", person: "Tridip", basis: `Lot ${lot} GRN on ${niceDate(grnDay!)}` });
    }
  }

  // Rule C: call plan windows
  const plans = await prisma.callPlan.findMany({ orderBy: { lotNo: "asc" } });
  for (const p of plans) {
    if (!byContract.has(p.contractNo) || p.windowStart > today) continue;
    const n = plans.filter((x) => x.contractNo === p.contractNo).length;
    await ensure({ type: "PLAN", person: "Tridip", contractNo: p.contractNo, itemCode: "", keyLot: p.lotNo, lot: `${p.lotNo} of ${n}`, qty: p.qty, basis: `Call plan lot ${p.lotNo}`, openedOn: p.windowStart, windowStart: p.windowStart, windowEnd: p.windowEnd });
  }

  // Closure: offer done, the line is no longer live, or the lot's GRN arrived
  const grnLots = new Set([...existing.values()].filter((t) => t.type === "GRN").map((t) => `${t.contractNo}|${t.itemCode}|${t.lot}`));
  for (const t of existing.values()) {
    if (t.status !== "open") continue;
    const cl = t.type === "PLAN" ? byContract.get(t.contractNo) : [byKey.get(lineKey(t.contractNo, t.itemCode))].filter((l): l is LiveLine => !!l);
    const reason = !cl?.length ? "line no longer live" : cl.every((l) => l.offerDone) ? "offer done" : t.type === "PREPARE" && grnLots.has(`${t.contractNo}|${t.itemCode}|${t.lot}`) ? "GRN received" : null;
    if (!reason) continue;
    existing.set(t.key, await prisma.callTrigger.update({ where: { id: t.id }, data: { status: "closed", closedReason: reason, closedOn: today } }));
    out.closed++;
  }

  // Messages: one per person per day, grouped by contract
  const due = new Map<string, { t: Trigger; action: Action }[]>();
  for (const t of existing.values()) {
    if (t.status !== "open" || t.lastSentOn === today) continue;
    const action = decide({ closed: false, openedOn: t.openedOn, firstSentOn: t.firstSentOn, lastSentOn: t.lastSentOn, escalatedOn: t.escalatedOn, pausedUntil: t.pausedUntil, windowEnd: t.windowEnd }, today, rules);
    if (action === "none") continue;
    const to = action === "escalate" ? "Puja" : t.person;
    due.set(to, [...(due.get(to) ?? []), { t, action }]);
  }
  for (const [to, rows] of due) {
    const items = rows.map(({ t, action }) => itemOf(t, byKey, byContract, statusLabel(t, action, today)));
    const text = buildMessage(items, link());
    const phone = cfg[`phone:${to}`] || null;
    out.messages++;
    let status = "DRY_RUN", error: string | null = null;
    if (live) {
      error = phone ? await postWhatsApp(phone, text) : "No WhatsApp number set for this person.";
      status = !phone ? "NO_NUMBER" : error ? "FAILED" : "SENT";
    }
    await prisma.callMessageLog.createMany({ data: rows.map(({ t }) => ({ day: today, person: to, phone, contractNo: t.contractNo, itemCode: t.itemCode, triggerType: t.type, status, error, body: text })) });
    if (status === "SENT") {
      out.sent++;
      for (const { t, action } of rows) await prisma.callTrigger.update({ where: { id: t.id }, data: { firstSentOn: t.firstSentOn ?? today, lastSentOn: today, ...(action === "escalate" ? { escalatedOn: today } : {}) } });
    } else if (status === "DRY_RUN") out.held++;
    else out.failed++;
  }
  return out;
}

/**
 * Test message for one contract: what the job would say for its open calls (or its first live line when it has none),
 * sent to Puja's number only, whatever the sending flag says. No call state changes.
 */
export async function sendTestForContract(contractNoRaw: string, now = new Date()): Promise<string> {
  const contractNo = contractNoRaw.trim().toUpperCase();
  const today = istDay(now);
  const [cfg, lines] = await Promise.all([loadSettingValues(), liveLines()]);
  const mine = lines.filter((l) => l.contractNo.toUpperCase() === contractNo);
  if (!mine.length) throw new Error("No live Contract Review line with MC received for this contract.");
  const phone = cfg["phone:Puja"];
  if (!phone) throw new Error("Set Puja's WhatsApp number in the settings first: the test goes to her only.");
  const byKey = new Map(mine.map((l) => [lineKey(l.contractNo, l.itemCode), l]));
  const byContract = new Map([[mine[0].contractNo, mine]]);
  const open = await prisma.callTrigger.findMany({ where: { contractNo: mine[0].contractNo, status: "open" } });
  const items = open.length
    ? open.map((t) => itemOf(t, byKey, byContract, statusLabel(t, "send", today)))
    : [{ contractNo: mine[0].contractNo, party: mine[0].party, poNo: mine[0].poNo, project: mine[0].project, item: mine[0].itemName, qty: null, lotText: "", basis: "Sample (no open call for this contract)", windowStart: today, windowEnd: null, status: "Due today" }];
  const names = [...new Set(open.map((t) => t.person))].join(", ") || "Tridip";
  const text = `${buildMessage(items, link(), true)}\n\n(Test only: the live message goes to ${names}.)`;
  const error = await postWhatsApp(phone, text);
  await prisma.callMessageLog.createMany({
    data: items.map((i, n) => ({ day: today, person: "Puja", phone, contractNo: i.contractNo, itemCode: open[n]?.itemCode ?? mine[0].itemCode, triggerType: open[n]?.type ?? "TEST", status: error ? "TEST_FAILED" : "TEST_SENT", error, body: text })),
  });
  if (error) throw new Error(error);
  return `Test queued for Puja for ${mine[0].contractNo}.`;
}
