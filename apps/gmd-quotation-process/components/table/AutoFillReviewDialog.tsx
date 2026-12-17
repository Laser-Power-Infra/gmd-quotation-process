"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@gmd/ui/components/dialog";
import { Button } from "@gmd/ui/components/button";
import type { AutoFillChange } from "@/lib/detailsCheck";

const rowKey = (c: AutoFillChange) => `${c.itemId}:${c.field}`;

/** Auto-Fill review step: every proposed change as old → new with Accept / Reject per row. */
export default function AutoFillReviewDialog({
  changes,
  spec,
  applying,
  onApply,
  onClose,
}: {
  /** null = closed */
  changes: AutoFillChange[] | null;
  /** Set when the changes come from the client's specification: what was read and what needs a person. */
  spec?: { docket: string; files: string[]; unread: string[]; notes: string[]; unmatched: string[] } | null;
  applying: boolean;
  onApply: (accepted: AutoFillChange[]) => void;
  onClose: () => void;
}) {
  const [rejected, setRejected] = useState<Set<string>>(new Set());
  useEffect(() => setRejected(new Set()), [changes]);

  const list = changes ?? [];
  const accepted = list.filter((c) => !rejected.has(rowKey(c)));
  const toggle = (c: AutoFillChange) =>
    setRejected((prev) => {
      const next = new Set(prev);
      if (!next.delete(rowKey(c))) next.add(rowKey(c));
      return next;
    });

  return (
    <Dialog open={changes !== null} onOpenChange={(v) => { if (!v && !applying) onClose(); }}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold text-foreground">
            {spec ? `As per specification, ${spec.docket}` : "Review Auto-Fill"} ({accepted.length} of {list.length} accepted)
          </DialogTitle>
        </DialogHeader>
        {spec && (
          <div className="max-h-40 space-y-1 overflow-auto text-[11px]">
            <p className="text-muted-foreground">Read: {spec.files.join(", ")}</p>
            {list.length === 0 && <p className="font-semibold">No change needed: the items already match what was read.</p>}
            {spec.notes.map((n) => <p key={n} className="text-amber-800 dark:text-amber-300">{n}</p>)}
            {spec.unmatched.length > 0 && <p className="text-amber-800 dark:text-amber-300">No data sheet found for: {spec.unmatched.join("; ")}</p>}
            {spec.unread.length > 0 && <p className="text-amber-800 dark:text-amber-300">Not read (scanned or too long): {spec.unread.join(", ")}</p>}
          </div>
        )}
        <div className="max-h-[60vh] overflow-auto border border-border rounded">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-muted text-[10px] uppercase text-muted-foreground">
              <tr>
                <th className="p-1.5 text-left">Item</th>
                <th className="p-1.5 text-left">Field</th>
                <th className="p-1.5 text-left">Old → New</th>
                <th className="p-1.5 text-right">
                  <button type="button" className="underline cursor-pointer" onClick={() => setRejected(new Set())}>Accept all</button>
                  {" · "}
                  <button type="button" className="underline cursor-pointer" onClick={() => setRejected(new Set(list.map(rowKey)))}>Reject all</button>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => {
                const off = rejected.has(rowKey(c));
                return (
                  <tr key={rowKey(c)} className={`border-t border-border ${off ? "opacity-50" : ""}`}>
                    <td className="p-1.5 max-w-[360px] truncate" title={c.itemName}>{c.itemName}</td>
                    <td className="p-1.5 font-semibold">{c.field}</td>
                    <td className="p-1.5">
                      <span className="text-muted-foreground">{c.oldValue || "(blank)"}</span>
                      {" → "}
                      <span className="font-semibold">{c.newValue}</span>
                      {c.verify && (
                        <span className="ml-1.5 rounded bg-amber-100 px-1 text-[9px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">verify</span>
                      )}
                      {c.reason && <div className="mt-0.5 text-[10px] text-muted-foreground">{c.reason}</div>}
                    </td>
                    <td className="p-1.5 text-right">
                      <Button type="button" size="sm" variant={off ? "outline" : "default"} onClick={() => toggle(c)}>
                        {off ? "Rejected" : "Accepted"}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Changing size, type, MOC, PN or op type re-resolves the item code (and clears the BOM pick if the code changes). Check cost and VA% after applying.
        </p>
        <DialogFooter className="pt-2 border-t border-border flex justify-end gap-2">
          <DialogClose render={<Button type="button" variant="outline" size="sm" disabled={applying} />}>Cancel</DialogClose>
          <Button type="button" size="sm" disabled={applying || accepted.length === 0} onClick={() => onApply(accepted)}>
            {applying ? "Saving..." : `Apply ${accepted.length} change${accepted.length === 1 ? "" : "s"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
