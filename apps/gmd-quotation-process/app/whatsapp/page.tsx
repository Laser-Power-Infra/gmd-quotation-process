"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@gmd/ui/components/button";
import { Input } from "@gmd/ui/components/input";
import { Label } from "@gmd/ui/components/label";
import type { WaKey } from "@/lib/waMessages";
import { loadAutoQuoteAction, loadWaPageAction, saveWaSettingAction, sendWaTestAction } from "./actions";

type Auto = Extract<Awaited<ReturnType<typeof loadAutoQuoteAction>>, { success: true }>["data"];
type View = Extract<Awaited<ReturnType<typeof loadWaPageAction>>, { success: true }>["data"];

const ACTION = { SEND: "Ready to send", WAIT: "Waiting for cost", HOLD: "Held for a person" } as const;
const STATUS: Record<string, string> = {
  SENT: "Sent", FAILED: "Failed", SENDING: "Sending", WAITING: "Waiting for office hours", DRY_RUN: "Not sent (switched off)",
  NO_NUMBER: "No mobile number on docket", SELF_SKIPPED: "Own number, skipped", EXPIRED: "Not sent in 2 days, dropped",
};

export default function Page() {
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [auto, setAuto] = useState<Auto | null>(null);
  const [autoError, setAutoError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [rfqTo, setRfqTo] = useState("");
  const [quoteFrom, setQuoteFrom] = useState("");

  const show = (v: View) => { setView(v); setPhone(v.settings["wa:bomPhone"]); setName(v.settings["wa:bomName"]); setRfqTo(v.settings["wa:rfqTo"]); setQuoteFrom(v.settings["wa:quoteFrom"]); };
  useEffect(() => { void loadWaPageAction().then((r) => (r.success ? show(r.data) : setError(r.error))); void loadAutoQuoteAction().then((r) => (r.success ? setAuto(r.data) : setAutoError(r.error))); }, []);

  const save = async (key: WaKey, value: string) => {
    setBusy(true);
    const r = await saveWaSettingAction(key, value);
    setBusy(false);
    if (r.success) { show(r.data); toast.success("Saved"); } else toast.error(r.error);
  };
  const test = async () => {
    setBusy(true);
    const r = await sendWaTestAction();
    setBusy(false);
    if (r.success) toast.success("Five test messages queued"); else toast.error(r.error);
  };

  if (error) return <main className="p-6 text-sm text-destructive">{error}</main>;
  if (!view) return <main className="p-6 text-sm text-muted-foreground">Loading...</main>;

  const toggle = (key: WaKey, title: string, text: string) => {
    const on = view.settings[key] === "true";
    return (
      <section className="flex items-start justify-between gap-4 rounded-md border p-4">
        <div>
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{text}</p>
        </div>
        <Button variant={on ? "default" : "outline"} role="switch" aria-checked={on} aria-label={title} disabled={busy} onClick={() => save(key, on ? "false" : "true")}>{on ? "On" : "Off"}</Button>
      </section>
    );
  };

  return (
    <main className="min-h-0 flex-1 overflow-auto bg-background p-4">
      <div className="mx-auto flex max-w-4xl flex-col gap-4">
        <h1 className="text-lg font-semibold tracking-tight">WhatsApp and auto quotation</h1>
        <p className="text-sm text-muted-foreground">
          Sent from {view.sender}, Monday to Saturday, 9 am to 7 pm.
          {!view.queueReady && <span className="text-destructive"> This server has no WhatsApp connection (RABBITMQ_URL and WHATSAPP_QUEUE are not set).</span>}
        </p>
        {toggle("wa:quoteLive", "Auto quotation", "Validates and mails the first quotation by itself within 24 hours. Items without a cost are left out and named in the mail. Covers dockets created after this is switched on, and pending ones from the day below with whatever items have a cost. A docket whose mail says not to quote is held. No limit on mails per hour.")}
        <section className="flex flex-wrap items-end gap-3 rounded-md border p-4">
          <div><Label htmlFor="quote-from">Include pending dockets from</Label><Input id="quote-from" type="date" value={quoteFrom} onChange={(e) => setQuoteFrom(e.target.value)} className="mt-1 w-44" /></div>
          <Button variant="outline" disabled={busy} onClick={async () => { await save("wa:quoteFrom", quoteFrom); setAuto(null); void loadAutoQuoteAction().then((r) => (r.success ? setAuto(r.data) : setAutoError(r.error))); }}>Save</Button>
        </section>
        <section>
          <h2 className="mb-2 text-sm font-semibold">{`${auto?.live ? "Dockets" : "Preview (nothing is sent while this is off): dockets"} from ${auto ? new Date(auto.from).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }) : "..."}`}{auto && `, ${auto.rows.filter((r) => r.action === "SEND").length} ready of ${auto.rows.length}`}</h2>
          {autoError && <p className="text-sm text-destructive">{autoError}</p>}
          {!auto && !autoError && <p className="text-sm text-muted-foreground">Checking dockets...</p>}
          {auto?.rows.length === 0 && <p className="text-sm text-muted-foreground">No unsent dockets.</p>}
          <ul className="divide-y rounded-md border empty:hidden">
            {auto?.rows.map((r) => (
              <li key={r.enquiryId} className="p-3 text-sm">
                <span className="font-medium">{r.docketNumber}</span> · {r.partyName} · {ACTION[r.action]} · {r.sendIds.length} of {r.totalItems} items costed{r.value > 0 && ` · Rs ${r.value.toLocaleString("en-IN")}`}
                {r.reasons.map((x) => <p key={x} className="mt-1 text-muted-foreground">{x}</p>)}
                {r.action === "SEND" && r.leftOut.length > 0 && <p className="mt-1 text-muted-foreground">Left out: {r.leftOut.join("; ")}</p>}
              </li>
            ))}
          </ul>
        </section>
        {toggle("wa:offerLive", "Quotation mailed: message to client", "Goes to the docket's phone number when the quotation mail is sent.")}
        {toggle("wa:bomLive", "BOM creation request", "Once a day, one list of every item waiting for a BOM.")}
        {toggle("wa:poLive", "Purchase order above Raw Material cost", `Alert to ${view.testTo} when a new PO line is dearer than the item's Raw Material cost.`)}
        {toggle("wa:rfqLive", "Price enquiry to China suppliers", "Once a day, items on pending dockets that have no cost: specification, quantity and a reference photo. No client name and no price of ours.")}
        {toggle("wa:topupLive", "Order addition to Tina", "Once a day, from this number to the Tina number below: items of live orders (clearance and MC received) that are short after stock, assembly and allocated shipments, and that we have bought from Tianjin before. Her open PO lines with free qty are taken off first. An item is asked again only when the gap grows. No client name and no price of ours.")}
        <section className="rounded-md border p-4">
          <Label htmlFor="wa-rfq">Suppliers, one per line as Name: number with country code</Label>
          <textarea id="wa-rfq" rows={3} value={rfqTo} onChange={(e) => setRfqTo(e.target.value)} placeholder="Tina: 86..." className="mt-1 w-full rounded-md border bg-background p-2 text-sm" />
          <Button variant="outline" className="mt-2" disabled={busy} onClick={() => save("wa:rfqTo", rfqTo)}>Save suppliers</Button>
        </section>
        <section className="flex flex-wrap items-end gap-3 rounded-md border p-4">
          <div><Label htmlFor="wa-name">BOM request goes to</Label><Input id="wa-name" value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-44" /></div>
          <div><Label htmlFor="wa-phone">Mobile number</Label><Input id="wa-phone" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 w-44" /></div>
          <Button variant="outline" disabled={busy} onClick={async () => { const p = phone; if (name !== view.settings["wa:bomName"]) await save("wa:bomName", name); await save("wa:bomPhone", p); }}>Save</Button>
          <Button variant="outline" disabled={busy || !view.queueReady} onClick={test}>Send test to {view.testTo}</Button>
        </section>
        <section>
          <h2 className="mb-2 text-sm font-semibold">Last 50 messages</h2>
          {view.log.length === 0 && <p className="text-sm text-muted-foreground">No messages yet.</p>}
          <ul className="divide-y rounded-md border empty:hidden">
            {view.log.map((m) => (
              <li key={m.id} className="p-3 text-sm">
                <details>
                  <summary className="cursor-pointer">
                    {new Date(m.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} · {m.person} · {m.to || "-"} · <span className={m.status === "FAILED" ? "text-destructive" : ""}>{STATUS[m.status] ?? m.status}</span>
                  </summary>
                  <p className="mt-2 whitespace-pre-wrap text-muted-foreground">{m.body}</p>
                  {m.error && <p className="mt-2 text-destructive">{m.error}</p>}
                </details>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
