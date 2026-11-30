"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@gmd/ui/components/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@gmd/ui/components/dialog";
import { Input } from "@gmd/ui/components/input";
import { Label } from "@gmd/ui/components/label";
import { boeStatus, boeVariance, type BoeInput, type LcInput } from "../logic";
import type { ClientOption, InvoiceOption, LcBoeActions, LcBoeRow, LcOption } from "../types";

// Entry forms for Accounts: one dialog for an LC, one for a BOE (with its invoice lines).
// Validation lives in logic.ts and runs again on the server; the forms only show what the server says.

const s = (v: unknown) => (v == null ? "" : String(v));
const money = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <Label className="mb-1 block text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}
const SELECT = "h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30";

interface FormProps {
  actions: LcBoeActions;
  /** Row being edited; null = a new record. */
  row: LcBoeRow | null;
  onClose: () => void;
  onSaved: () => void;
}

export function LcForm({ actions, row, onClose, onSaved }: FormProps) {
  const [f, setF] = useState(() => ({
    accCode: s(row?.accCode), accName: s(row?.accName), lcNo: s(row?.lcNo), issuingBank: s(row?.issuingBank), lcDate: s(row?.lcDate), lcAmount: s(row?.lcAmount),
    expiryDate: s(row?.expiryDate), amendmentNo: s(row?.amendmentNo), amendmentDate: s(row?.amendmentDate), amendedAmount: s(row?.amendedAmount), contractNos: s(row?.contractNos),
  }));
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));
  const [search, setSearch] = useState("");
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (search.trim().length < 2) return;
    const t = setTimeout(() => void actions.loadClientOptions(search).then((r) => r.success && setClients(r.data)), 300);
    return () => clearTimeout(t);
  }, [search, actions]);

  const save = async () => {
    setSaving(true);
    const input: LcInput = { id: row ? String(row.id) : null, ...f };
    const res = await actions.saveLc(input);
    setSaving(false);
    if (!res.success) return void toast.error(res.error);
    toast.success("LC saved");
    onSaved();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>{row ? "Edit LC" : "New LC"}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`Client${f.accCode ? `: ${f.accName || f.accCode}` : ""}`} className="col-span-2">
            <div className="flex gap-2">
              <Input placeholder="Type 2+ letters of the client name" value={search} onChange={(e) => setSearch(e.target.value)} />
              <select className={SELECT} value={f.accCode} onChange={(e) => setF((p) => ({ ...p, accCode: e.target.value, accName: clients.find((c) => c.accCode === e.target.value)?.accName ?? p.accName }))}>
                {f.accCode && !clients.some((c) => c.accCode === f.accCode) && <option value={f.accCode}>{f.accName || f.accCode}</option>}
                <option value="">Select…</option>
                {clients.map((c) => <option key={c.accCode} value={c.accCode}>{c.accName}</option>)}
              </select>
            </div>
          </Field>
          <Field label="LC no."><Input value={f.lcNo} onChange={set("lcNo")} placeholder="LOLC403012602533" /></Field>
          <Field label="Issuing bank"><Input value={f.issuingBank} onChange={set("issuingBank")} /></Field>
          <Field label="LC date"><Input type="date" value={f.lcDate} onChange={set("lcDate")} /></Field>
          <Field label="LC amount"><Input inputMode="decimal" value={f.lcAmount} onChange={set("lcAmount")} /></Field>
          <Field label="Expiry date"><Input type="date" value={f.expiryDate} onChange={set("expiryDate")} /></Field>
          <Field label="Contracts covered"><Input value={f.contractNos} onChange={set("contractNos")} placeholder="Contract nos, comma separated" /></Field>
          <Field label="Amendment no."><Input value={f.amendmentNo} onChange={set("amendmentNo")} /></Field>
          <Field label="Amendment date"><Input type="date" value={f.amendmentDate} onChange={set("amendmentDate")} /></Field>
          <Field label="LC amount after latest amendment (blank = never amended)" className="col-span-2"><Input inputMode="decimal" value={f.amendedAmount} onChange={set("amendedAmount")} /></Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void save()} disabled={saving}>{saving ? "Saving…" : "Save LC"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function BoeForm({ actions, row, onClose, onSaved }: FormProps) {
  const [f, setF] = useState(() => ({
    boeNo: s(row?.boeNo), boeDate: s(row?.boeDate), lcId: s(row?.lcId), boeAmount: s(row?.boeAmount), courierDocketNo: s(row?.courierDocketNo), acceptanceDate: s(row?.acceptanceDate),
    dueDate: s(row?.dueDate), realisationDate: s(row?.realisationDate), amountRealised: s(row?.amountRealised), interestDeducted: s(row?.interestDeducted), netCredited: s(row?.netCredited), remarks: s(row?.remarks),
  }));
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));
  const [lines, setLines] = useState<{ invoiceNo: string; amount: string }[]>([{ invoiceNo: "", amount: "" }]);
  const [lcs, setLcs] = useState<LcOption[]>([]);
  const [open, setOpen] = useState<InvoiceOption[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void actions.loadLcOptions().then((r) => r.success && setLcs(r.data));
    if (row) void actions.loadBoeInvoices(String(row.id)).then((r) => r.success && r.data.invoices.length && setLines(r.data.invoices.map((l) => ({ invoiceNo: l.invoiceNo, amount: String(l.amount) }))));
  }, [actions, row]);
  const accCode = lcs.find((l) => l.id === f.lcId)?.accCode;
  useEffect(() => {
    if (accCode) void actions.loadInvoiceOptions(accCode).then((r) => r.success && setOpen(r.data));
  }, [accCode, actions]);

  const setLine = (i: number, k: "invoiceNo" | "amount", v: string) =>
    setLines((p) => p.map((l, n) => {
      if (n !== i) return l;
      const next = { ...l, [k]: v };
      // Picking an open invoice pre-fills its balance, which Accounts can overwrite (credit notes, part BOEs).
      const hit = k === "invoiceNo" && !l.amount ? open.find((o) => o.invoiceNo === v) : undefined;
      return hit ? { ...next, amount: String(hit.balance) } : next;
    }));
  const linked = lines.map((l) => Number(l.amount.replace(/,/g, "")) || 0);
  const amount = Number(f.boeAmount.replace(/,/g, "")) || 0;
  const variance = boeVariance(amount, linked);

  const save = async () => {
    setSaving(true);
    const input: BoeInput = { id: row ? String(row.id) : null, ...f, invoices: lines };
    const res = await actions.saveBoe(input);
    setSaving(false);
    if (!res.success) return void toast.error(res.error);
    toast.success("BOE saved");
    onSaved();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-auto">
        <DialogHeader><DialogTitle>{row ? "Edit BOE" : "New BOE"}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-3 gap-3">
          <Field label="BOE no."><Input value={f.boeNo} onChange={set("boeNo")} placeholder="GMDSPL/SIB/019/26-27" /></Field>
          <Field label="BOE date"><Input type="date" value={f.boeDate} onChange={set("boeDate")} /></Field>
          <Field label="LC no.">
            <select className={SELECT} value={f.lcId} onChange={set("lcId")}>
              <option value="">Select…</option>
              {lcs.map((l) => <option key={l.id} value={l.id}>{l.lcNo} ({l.accName})</option>)}
            </select>
          </Field>
          <Field label="BOE amount"><Input inputMode="decimal" value={f.boeAmount} onChange={set("boeAmount")} /></Field>
          <Field label="Bank courier docket no."><Input value={f.courierDocketNo} onChange={set("courierDocketNo")} /></Field>
          <Field label="Client acceptance date"><Input type="date" value={f.acceptanceDate} onChange={set("acceptanceDate")} /></Field>
          <Field label="Due date"><Input type="date" value={f.dueDate} onChange={set("dueDate")} /></Field>
          <Field label="Realisation date"><Input type="date" value={f.realisationDate} onChange={set("realisationDate")} /></Field>
          <Field label="Status (from the dates)"><div className="flex h-8 items-center text-sm font-medium">{boeStatus(f)}</div></Field>
          <Field label="Amount realised"><Input inputMode="decimal" value={f.amountRealised} onChange={set("amountRealised")} /></Field>
          <Field label="Interest / discount deducted"><Input inputMode="decimal" value={f.interestDeducted} onChange={set("interestDeducted")} /></Field>
          <Field label="Net credited (blank = realised less interest)"><Input inputMode="decimal" value={f.netCredited} onChange={set("netCredited")} /></Field>
          <Field label="Remarks" className="col-span-3"><Input value={f.remarks} onChange={set("remarks")} /></Field>
        </div>
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
            <span>Invoices on this BOE (invoice no. and the amount on this BOE)</span>
            <Button variant="outline" size="sm" onClick={() => setLines((p) => [...p, { invoiceNo: "", amount: "" }])}><Plus />Add invoice</Button>
          </div>
          <datalist id="boe-open-invoices">{open.map((o) => <option key={o.invoiceNo} value={o.invoiceNo}>{`balance ${money.format(o.balance)}`}</option>)}</datalist>
          {lines.map((l, i) => (
            <div key={i} className="mb-1.5 flex gap-2">
              <Input list="boe-open-invoices" placeholder="Invoice no." value={l.invoiceNo} onChange={(e) => setLine(i, "invoiceNo", e.target.value)} />
              <Input inputMode="decimal" placeholder="Amount" value={l.amount} onChange={(e) => setLine(i, "amount", e.target.value)} />
              <Button variant="ghost" size="icon" aria-label="Remove invoice" onClick={() => setLines((p) => (p.length > 1 ? p.filter((_, n) => n !== i) : [{ invoiceNo: "", amount: "" }]))}><X /></Button>
            </div>
          ))}
          <p className={`text-xs ${variance === 0 ? "text-muted-foreground" : "font-medium text-amber-700 dark:text-amber-400"}`}>
            Variance (BOE amount less invoice amounts): {money.format(variance)}{variance === 0 ? "" : ". Shown for information, it does not stop the save."}
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void save()} disabled={saving}>{saving ? "Saving…" : "Save BOE"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
