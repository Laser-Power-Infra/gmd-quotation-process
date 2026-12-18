import "server-only";
import { prisma as tenderPrisma } from "@gmd/db-tender";
import { postWhatsApp } from "@gmd/inspection-calls/whatsapp";
import { samePhone } from "@gmd/utility-approvals/rules";
import { SETTING_DEFAULTS } from "@gmd/utility-approvals/types";
import { prisma } from "@/lib/prisma";
import { stockPrisma } from "@gmd/db-stock";
import { parseQty } from "@gmd/purchase/in-transit";
import { NOT_SENT_CLOSURE_STATUS, SENT_CLOSURE_STATUS } from "@/lib/closureStatus";
import { usdMarkup } from "@/lib/productCost/markup";
import { supplierPhoto } from "@/lib/supplierPhoto";
import { sendWhatsAppImage, whatsAppImageReady } from "@/lib/whatsappImage";
import { bomRequestMessage, indianMobile, inOfficeHours, istDayOf, offerMessage, parseSuppliers, poAboveCost, poAlertMessage, poUnitCost, rfqItemText, rfqKey, rfqMessage, topupMessage, topupQty, WA_DEFAULTS, type PoLine, type RfqItem, type TopupItem, type WaKey } from "@/lib/waMessages";
import { computeStockAllocation } from "@gmd/stock-allocation/server";
import { stockAllocationInputs } from "@/lib/stockAllocationInputs";

// Settings and log share the Utility Approvals tables (UtilitySetting, UtilityMessageLog): migrations do not run on
// deploy, and these are the same sender number and the same queue. Keys start with "wa:", channels are the two below.
export const WA_OFFER = "WHATSAPP_OFFER";
export const WA_BOM = "WHATSAPP_BOM";
export const WA_RFQ = "WHATSAPP_RFQ";
export const WA_PO = "WHATSAPP_PO";
export const WA_TOPUP = "WHATSAPP_TOPUP";
const DAY_MS = 86_400_000;

export async function loadWaSettings() {
  const rows = await tenderPrisma.utilitySetting.findMany();
  return { ...SETTING_DEFAULTS, ...WA_DEFAULTS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) } as Record<WaKey | "sender" | "phone:Puja", string>;
}

export const waQueueReady = () => Boolean(process.env.RABBITMQ_URL && process.env.WHATSAPP_QUEUE);

export async function saveWaSetting(key: WaKey, raw: string, by: string): Promise<void> {
  if (!(key in WA_DEFAULTS) || /Since$/.test(key)) throw new Error("Unknown setting.");
  let value = raw.trim();
  if (key === "wa:bomPhone" && value) {
    const phone = indianMobile(value);
    if (!phone) throw new Error("Enter a 10-digit mobile number.");
    value = phone;
  }
  if (/Live$/.test(key) && value !== "true" && value !== "false") throw new Error("Must be on or off.");
  if (key === "wa:quoteFrom" && value && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)))) throw new Error("Enter a date.");
  if (key === "wa:rfqTo") { const { bad } = parseSuppliers(value); if (bad.length) throw new Error(`Write each supplier as "Name: number with country code". Not readable: ${bad.join(", ")}`); }
  if (key === "wa:rfqLive" && value === "true" && !parseSuppliers((await loadWaSettings())["wa:rfqTo"]).list.length) throw new Error("Enter the suppliers and their numbers first.");
  if (key === "wa:bomLive" && value === "true" && !(await loadWaSettings())["wa:bomPhone"]) throw new Error("Enter the BOM person's mobile number first.");
  const put = (k: WaKey, v: string) => tenderPrisma.utilitySetting.upsert({ where: { key: k }, create: { key: k, value: v, updatedBy: by }, update: { value: v, updatedBy: by } });
  for (const [live, since] of [["wa:quoteLive", "wa:quoteSince"], ["wa:poLive", "wa:poSince"]] as const)
    if (key === live && value === "true" && (await loadWaSettings())[live] !== "true") await put(since, new Date().toISOString());
  await put(key, value);
}

/**
 * The offer mail went out: note the client's WhatsApp. It is sent by flushOfferMessages (now if it is office hours and
 * this server has the queue, else by the hourly job). Never throws: the mail is already gone.
 */
export async function queueOfferMessage(e: { docketNumber: string; contactNo: string | null; contactPerson: string | null; projectReference: string | null; email: string; revised: boolean }, now = new Date()): Promise<void> {
  try {
    const cfg = await loadWaSettings();
    const to = indianMobile(e.contactNo);
    const own = to && (samePhone(to, cfg.sender) || samePhone(to, cfg["phone:Puja"]));
    const status = !to ? "NO_NUMBER" : own ? "SELF_SKIPPED" : cfg["wa:offerLive"] === "true" ? "WAITING" : "DRY_RUN";
    await tenderPrisma.utilityMessageLog.create({
      data: {
        day: istDayOf(now), person: `Docket ${e.docketNumber}`, channel: WA_OFFER, to: to ?? (e.contactNo ?? ""), status,
        body: offerMessage({ docketNumber: e.docketNumber, contactPerson: e.contactPerson, project: e.projectReference, email: e.email, revised: e.revised }),
      },
    });
    if (status === "WAITING") await flushOfferMessages(now);
  } catch (err) {
    console.error(`[wa] offer message for docket ${e.docketNumber} not queued:`, err);
  }
}

/** Sends the waiting client messages. Each row is claimed first, so two runs never send it twice; one older than 2 days is dropped. */
export async function flushOfferMessages(now = new Date()): Promise<{ sent: number; failed: number }> {
  const out = { sent: 0, failed: 0 };
  if (!waQueueReady() || !inOfficeHours(now) || (await loadWaSettings())["wa:offerLive"] !== "true") return out;
  await tenderPrisma.utilityMessageLog.updateMany({ where: { channel: WA_OFFER, status: "WAITING", at: { lt: new Date(now.getTime() - 2 * DAY_MS) } }, data: { status: "EXPIRED" } });
  for (const m of await tenderPrisma.utilityMessageLog.findMany({ where: { channel: WA_OFFER, status: "WAITING" }, orderBy: { at: "asc" } })) {
    const claim = await tenderPrisma.utilityMessageLog.updateMany({ where: { id: m.id, status: "WAITING" }, data: { status: "SENDING" } });
    if (!claim.count) continue;
    const error = await postWhatsApp(m.to, m.body);
    await tenderPrisma.utilityMessageLog.update({ where: { id: m.id }, data: { status: error ? "FAILED" : "SENT", error } });
    if (error) out.failed++; else out.sent++;
  }
  return out;
}

/** Items whose BOM the app drafted and nobody has submitted yet. `isNew` = drafted after the last request that went out. */
async function bomText(name: string): Promise<string | null> {
  const [drafts, last] = await Promise.all([
    prisma.bomChange.findMany({ where: { kind: "CREATE", status: "DRAFT", createdBy: "system" }, orderBy: { createdAt: "desc" } }),
    tenderPrisma.utilityMessageLog.findFirst({ where: { channel: WA_BOM, status: "SENT" }, orderBy: { at: "desc" }, select: { at: true } }),
  ]);
  if (!drafts.length) return null;
  const items = await prisma.fullItem.findMany({ where: { itemCode: { in: drafts.map((d) => d.itemCode) } }, select: { itemCode: true, itemName: true } });
  const names = new Map(items.map((i) => [i.itemCode, i.itemName]));
  return bomRequestMessage(
    name,
    drafts.map((d) => ({ itemCode: d.itemCode, itemName: names.get(d.itemCode) ?? null, source: d.source, isNew: !last || d.createdAt > last.at })),
    `${(process.env.APP_BASE_URL ?? "").replace(/\/+$/, "")}/bom`,
  );
}

/** At most one BOM request a day, in office hours. */
export async function sendBomRequests(now = new Date()): Promise<{ status: string }> {
  const cfg = await loadWaSettings();
  const to = cfg["wa:bomPhone"], live = cfg["wa:bomLive"] === "true";
  if (!to) return { status: "NO_NUMBER" };
  if (!inOfficeHours(now)) return { status: "OFF_HOURS" };
  if (live && !waQueueReady()) return { status: "NO_QUEUE" };
  const day = istDayOf(now);
  if (await tenderPrisma.utilityMessageLog.findFirst({ where: { channel: WA_BOM, day, status: live ? { in: ["SENDING", "SENT"] } : "DRY_RUN" } })) return { status: "DONE_TODAY" };
  const body = await bomText(cfg["wa:bomName"]);
  if (!body) return { status: "NOTHING_PENDING" };
  const row = await tenderPrisma.utilityMessageLog.create({ data: { day, person: cfg["wa:bomName"], channel: WA_BOM, to, status: live ? "SENDING" : "DRY_RUN", body } });
  if (!live) return { status: "DRY_RUN" };
  const error = await postWhatsApp(to, body);
  await tenderPrisma.utilityMessageLog.update({ where: { id: row.id }, data: { status: error ? "FAILED" : "SENT", error } });
  return { status: error ? "FAILED" : "SENT" };
}

const appLink = (path: string) => `${(process.env.APP_BASE_URL ?? "").replace(/\/+$/, "")}${path}`;
const RFQ_MAX = 10;
const RFQ_REPEAT_DAYS = 30;

/** Items on pending dockets that still have no product cost and are described well enough to ask a price for. Same items on several dockets are one line. */
async function rfqItems(): Promise<RfqItem[]> {
  const rows = await prisma.enquiryItem.findMany({
    where: {
      productCost: null, parentItemId: null, quantity: { gt: 0 }, itemType: { notIn: ["CF SET", "ACTUATOR"] },
      enquiry: {
        emailSentBy: null,
        AND: [
          { OR: [{ closureStatus: null }, { closureStatus: { notIn: [SENT_CLOSURE_STATUS, NOT_SENT_CLOSURE_STATUS] } }] },
          { OR: [{ duplicate: null }, { duplicate: { not: "Yes" } }] },
        ],
      },
    },
    select: { itemType: true, size: true, pnRating: true, moc: true, operationType: true, rmType: true, quantity: true },
    orderBy: { createdAt: "desc" },
  });
  const out = new Map<string, RfqItem>();
  for (const r of rows) {
    const [itemType, size, pn, moc] = [r.itemType, r.size, r.pnRating, r.moc].map((v) => (v ?? "").trim());
    if ([itemType, size, pn, moc].some((v) => !v || v === "-")) continue;
    const item = { itemType, size, pn, moc, operation: r.operationType?.trim() || null, rmType: r.rmType?.trim() || null, qty: Number(r.quantity) };
    const old = out.get(rfqKey(item));
    if (old) old.qty += item.qty; else out.set(rfqKey(item), item);
  }
  return [...out.values()];
}

/** One price enquiry a day to each supplier, at most 10 items; an item is asked again only after 30 days. */
export async function sendRfqs(now = new Date()): Promise<string> {
  const cfg = await loadWaSettings();
  const { list } = parseSuppliers(cfg["wa:rfqTo"]);
  const live = cfg["wa:rfqLive"] === "true";
  if (!live || !list.length) return "OFF";
  if (!inOfficeHours(now)) return "OFF_HOURS";
  if (!waQueueReady()) return "NO_QUEUE";
  const all = await rfqItems();
  if (!all.length) return "NOTHING_PENDING";
  const asked = await tenderPrisma.utilityMessageLog.findMany({ where: { channel: WA_RFQ, at: { gte: new Date(now.getTime() - RFQ_REPEAT_DAYS * DAY_MS) }, status: { in: ["SENDING", "SENT"] } }, select: { person: true, day: true, error: true } });
  const day = istDayOf(now);
  let sent = 0;
  for (const s of list) {
    const mine = asked.filter((a) => a.person === s.name);
    if (mine.some((a) => a.day === day)) continue;
    // `error` holds the item keys of a message that went out (the table has no column of its own for them).
    const done = new Set(mine.flatMap((a) => (a.error ?? "").split("\n")));
    const items = all.filter((i) => !done.has(rfqKey(i))).slice(0, RFQ_MAX);
    if (!items.length) continue;
    const photos = await Promise.all(items.map((i) => supplierPhoto(i)));
    const direct = whatsAppImageReady();
    const links = direct ? "" : photos.map((p, n) => (p ? `Photo (${n + 1}): ${p}` : "")).filter(Boolean).join("\n");
    const body = rfqMessage(s.name, items) + (links ? `\n\n${links}` : "");
    const row = await tenderPrisma.utilityMessageLog.create({ data: { day, person: s.name, channel: WA_RFQ, to: s.phone, status: "SENDING", error: items.map(rfqKey).join("\n"), body } });
    const error = await postWhatsApp(s.phone, body);
    await tenderPrisma.utilityMessageLog.update({ where: { id: row.id }, data: error ? { status: "FAILED", error } : { status: "SENT" } });
    if (error) continue;
    sent++;
    if (direct) for (const [n, p] of photos.entries()) if (p) {
      const e = await sendWhatsAppImage(s.phone, p, rfqItemText(items[n], n + 1));
      if (e) console.warn(`[wa] photo ${n + 1} to ${s.name} not sent: ${e}`);
    }
  }
  return sent ? `SENT ${sent}` : "DONE";
}

/** PO lines that reached the app after `since` with a rate above the RM cost. */
async function poLinesAbove(since: Date): Promise<(PoLine & { id: string; unit: number })[]> {
  const rows = await stockPrisma.purchaseOrderLine.findMany({ where: { created_at: { gte: since }, itemCode: { not: null } }, orderBy: { created_at: "desc" } });
  const codes = [...new Set(rows.map((r) => r.itemCode!.trim()))];
  const rms = new Map((await prisma.rawMaterial.findMany({ where: { erpItemCode: { in: codes } }, select: { erpItemCode: true, cost: true, pcsWgt: true, itemNameAuto: true } })).map((r) => [r.erpItemCode!, r]));
  const markup = await usdMarkup();
  return rows.flatMap((r) => {
    const rm = rms.get(r.itemCode!.trim());
    const line = { id: `${r.poNo}/${r.poLineNo}`, poNo: r.poNo, poDate: r.poDate, supplier: r.supplierName, code: r.itemCode!.trim(), name: r.itemName ?? rm?.itemNameAuto ?? null, uom: r.uom, rate: parseQty(r.rate), exchange: parseQty(r.exchangeRate), rmCost: rm?.cost == null ? null : Number(rm.cost), pcsWgt: parseQty(rm?.pcsWgt ?? null) };
    const unit = poUnitCost(line, markup);
    return poAboveCost(unit, line.rmCost) ? [{ ...line, unit: unit! }] : [];
  });
}

/** Alert to Puja for new PO lines above the RM cost; each line once. */
export async function sendPoAlerts(now = new Date()): Promise<string> {
  const cfg = await loadWaSettings();
  const since = Date.parse(cfg["wa:poSince"]), to = cfg["phone:Puja"];
  if (cfg["wa:poLive"] !== "true" || !Number.isFinite(since)) return "OFF";
  if (!to || samePhone(to, cfg.sender)) return "NO_NUMBER";
  if (!inOfficeHours(now)) return "OFF_HOURS";
  if (!waQueueReady()) return "NO_QUEUE";
  const told = new Set((await tenderPrisma.utilityMessageLog.findMany({ where: { channel: WA_PO, status: { in: ["SENDING", "SENT"] } }, select: { error: true } })).flatMap((m) => (m.error ?? "").split("\n")));
  const lines = (await poLinesAbove(new Date(since))).filter((l) => !told.has(l.id));
  if (!lines.length) return "NOTHING_NEW";
  const body = poAlertMessage(lines, appLink("/v2/purchase"));
  const row = await tenderPrisma.utilityMessageLog.create({ data: { day: istDayOf(now), person: "Puja", channel: WA_PO, to, status: "SENDING", error: lines.map((l) => l.id).join("\n"), body } });
  const error = await postWhatsApp(to, body);
  await tenderPrisma.utilityMessageLog.update({ where: { id: row.id }, data: error ? { status: "FAILED", error } : { status: "SENT" } });
  return error ? "FAILED" : `SENT ${lines.length}`;
}

const TINA_SUPPLIER = /tianjin|tangfa/i;
const TOPUP_REPEAT_DAYS = 30;

/**
 * What to add to Tina's order: per item code, the shortfall of live order lines (clearance approved, MC received; Blue
 * Star left out, as in Stock Allocation) after stock, assembly and allocated shipments, less what her open PO lines
 * still have free. Only items we have bought from her before. `need` is the whole gap today.
 */
async function topupNeeds(): Promise<(TopupItem & { need: number })[]> {
  const alloc = await computeStockAllocation(stockAllocationInputs);
  const shortIds = alloc.lines.filter((l) => l.shortfall > 0 && l.status !== "Blue Star - left out for now");
  if (!shortIds.length) return [];
  const rows = await tenderPrisma.contractReview.findMany({ where: { id: { in: shortIds.map((l) => l.id) } }, select: { id: true, itemCode: true, mcReceivedPending: true } });
  const live = new Map(rows.filter((r) => r.mcReceivedPending?.trim().toUpperCase() === "RECEIVED").map((r) => [r.id, r.itemCode.trim()]));
  const short = new Map<string, number>();
  for (const l of shortIds) { const code = live.get(l.id); if (code) short.set(code, (short.get(code) ?? 0) + l.shortfall); }
  if (!short.size) return [];
  const po = await stockPrisma.purchaseOrderLine.findMany({
    where: { itemCode: { in: [...short.keys()] }, supplierName: { not: null } },
    select: { poNo: true, poLineNo: true, itemCode: true, itemName: true, supplierName: true, poDate: true },
    orderBy: { created_at: "desc" },
  });
  const tina = po.filter((p) => TINA_SUPPLIER.test(p.supplierName ?? ""));
  const free = new Map((alloc.purchaseLines ?? []).map((v) => [`${v.poNo}|${v.poLineNo}`, Math.max(0, Math.min(v.freeBalance, v.pending))]));
  const out: (TopupItem & { need: number })[] = [];
  for (const [code, gap] of short) {
    const mine = tina.filter((p) => p.itemCode?.trim() === code);
    if (!mine.length) continue;
    const openFree = mine.reduce((n, p) => n + (free.get(`${p.poNo}|${p.poLineNo}`) ?? 0), 0);
    const need = Math.ceil(gap - openFree);
    if (need > 0) out.push({ code, name: (mine.find((p) => p.itemName?.trim())?.itemName ?? code).trim(), qty: need, need });
  }
  return out.sort((a, b) => b.need - a.need);
}

/** Once a day to Tina, from the app's sender number: items whose gap grew past what was asked in the last 30 days. */
export async function sendTinaTopups(now = new Date()): Promise<string> {
  const cfg = await loadWaSettings();
  if (cfg["wa:topupLive"] !== "true") return "OFF";
  const tina = parseSuppliers(cfg["wa:rfqTo"]).list.find((s) => /tina/i.test(s.name));
  if (!tina) return "NO_NUMBER";
  if (!inOfficeHours(now)) return "OFF_HOURS";
  if (!waQueueReady()) return "NO_QUEUE";
  const day = istDayOf(now);
  const log = await tenderPrisma.utilityMessageLog.findMany({ where: { channel: WA_TOPUP, at: { gte: new Date(now.getTime() - TOPUP_REPEAT_DAYS * DAY_MS) }, status: { in: ["SENDING", "SENT"] } }, select: { day: true, error: true } });
  if (log.some((m) => m.day === day)) return "DONE";
  // `error` holds "code|need" per item of a message that went out
  const asked = new Map<string, number>();
  for (const m of log) for (const l of (m.error ?? "").split("\n")) { const [c, q] = l.split("|"); if (c) asked.set(c, Math.max(asked.get(c) ?? 0, Number(q) || 0)); }
  const items = (await topupNeeds()).map((i) => ({ ...i, qty: topupQty(i.need, asked.get(i.code) ?? 0) })).filter((i) => i.qty > 0);
  if (!items.length) return "NOTHING_NEW";
  const body = topupMessage(tina.name, items);
  const row = await tenderPrisma.utilityMessageLog.create({ data: { day, person: tina.name, channel: WA_TOPUP, to: tina.phone, status: "SENDING", error: items.map((i) => `${i.code}|${i.need}`).join("\n"), body } });
  const error = await postWhatsApp(tina.phone, body);
  await tenderPrisma.utilityMessageLog.update({ where: { id: row.id }, data: error ? { status: "FAILED", error } : { status: "SENT" } });
  return error ? "FAILED" : `SENT ${items.length}`;
}

/** All of them, for the hourly docket-creation job. Never throws. */
export async function runWaMessages(): Promise<{ bom: string; offers: { sent: number; failed: number }; rfq: string; po: string; topup: string } | { error: string }> {
  try {
    return { bom: (await sendBomRequests()).status, offers: await flushOfferMessages(), rfq: await sendRfqs(), po: await sendPoAlerts(), topup: await sendTinaTopups() };
  } catch (err) {
    console.error("[wa] run failed:", err);
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

/** Sample of each message to Puja's own number, whatever the switches say. */
export async function sendWaTest(): Promise<void> {
  const cfg = await loadWaSettings();
  const to = cfg["phone:Puja"];
  if (!to || samePhone(to, cfg.sender)) throw new Error("Puja's number is blank or the same as the sending number.");
  const texts = [
    offerMessage({ docketNumber: "GMD/2026-27/000", contactPerson: null, project: null, email: "client@example.com", revised: false }),
    (await bomText(cfg["wa:bomName"])) ?? "Abhi kisi item ka BOM pending nahi hai.",
    rfqMessage("Supplier", (await rfqItems()).slice(0, RFQ_MAX)),
    poAlertMessage(await poLinesAbove(new Date(Date.now() - 30 * DAY_MS)), appLink("/v2/purchase")),
    topupMessage("Tina", (await topupNeeds()).slice(0, RFQ_MAX)),
  ];
  for (const t of texts) {
    const error = await postWhatsApp(to, `TEST\n\n${t}`);
    if (error) throw new Error(error);
  }
}

export async function loadWaPage() {
  const [cfg, log] = await Promise.all([
    loadWaSettings(),
    tenderPrisma.utilityMessageLog.findMany({ where: { channel: { in: [WA_OFFER, WA_BOM, WA_RFQ, WA_PO, WA_TOPUP] } }, orderBy: { at: "desc" }, take: 50 }),
  ]);
  return {
    settings: Object.fromEntries((Object.keys(WA_DEFAULTS) as WaKey[]).map((k) => [k, cfg[k]])) as Record<WaKey, string>,
    sender: cfg.sender, testTo: cfg["phone:Puja"], queueReady: waQueueReady(),
    log: log.map((m) => ({ id: m.id, at: m.at.toISOString(), person: m.person, to: m.to, status: m.status, error: m.status === "FAILED" ? m.error : null, body: m.body })),
  };
}
