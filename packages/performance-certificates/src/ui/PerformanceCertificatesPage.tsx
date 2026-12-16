"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useDispatch, useSelector } from "react-redux";
import { toast } from "sonner";
import { Button } from "@gmd/ui/components/button";
import { DataTable } from "@gmd/ui/components/data-table/DataTable";
import { FilterChips, type FilterChip } from "@gmd/ui/components/data-table/FilterChips";
import { Pagination } from "@gmd/ui/components/data-table/Pagination";
import { SearchField } from "@gmd/ui/components/data-table/SearchField";
import { useServerTable } from "@gmd/ui/components/data-table/useServerTable";
import type { DataColumn } from "@gmd/ui/components/data-table/types";
import { Input } from "@gmd/ui/components/input";
import { cn } from "@gmd/ui/lib/utils";
import { COLUMNS } from "../columns";
import { queryOf, pcActions, selectPcTable } from "../state/slices";
import type { AnnexureRow, PcActions, PcKpis, PcPageData, PcPdf, PcRow } from "../types";

export interface PerformanceCertificatesPageProps {
  actions: PcActions;
  /** Host header (title); rendered above the KPI cards. */
  header?: ReactNode;
  /** Builds and downloads the workbook (xlsx lives in the host app). The Export button shows only when given. */
  exportWorkbook?: (rows: PcRow[]) => void | Promise<void>;
}

const RED = "font-semibold text-red-700 dark:text-red-400";
const AMBER = "font-semibold text-amber-700 dark:text-amber-400";
const GREEN = "text-green-700 dark:text-green-400";
const FLAG: Record<string, string> = { Yes: GREEN, "Check term": AMBER, Skip: "text-muted-foreground", Received: GREEN, "Flagged to Puja": RED, "Request sent": AMBER, CLOSED: "text-muted-foreground" };

export function PerformanceCertificatesPage({ actions, header, exportWorkbook }: PerformanceCertificatesPageProps) {
  const dispatch = useDispatch();
  const state = useSelector(selectPcTable);
  const query = useMemo(() => queryOf(state), [state]);
  const queryKey = JSON.stringify(query);
  const filterKey = JSON.stringify({ ...query, page: 0, pageSize: 0, sort: null });
  const facetKey = useCallback(
    (key: string) => {
      const omit = <T,>(o: Record<string, T> | undefined) => Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => k !== key));
      return JSON.stringify({ filters: omit(query.filters), dateRanges: omit(query.dateRanges), columnSearch: omit(query.columnSearch), search: query.search });
    },
    [query],
  );
  const table = useServerTable<PcPageData>({
    queryKey,
    filterKey,
    facetKey,
    fetchPage: async () => {
      const res = await actions.loadPage(query);
      if (!res.success) throw new Error(res.error || "Failed to load.");
      return res.data;
    },
    fetchFacet: async (key) => {
      const res = await actions.loadFacet(key, query);
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
  });
  const { data, refresh } = table;
  useEffect(() => {
    if (table.error) toast.error(table.error);
  }, [table.error]);

  const [kpis, setKpis] = useState<PcKpis | null>(null);
  useEffect(() => {
    let live = true;
    void actions.loadKpis(JSON.parse(filterKey)).then((r) => live && (r.success ? setKpis(r.data) : toast.error(r.error)));
    return () => void (live = false);
  }, [actions, filterKey, data]);

  const columns = useMemo<DataColumn<PcRow>[]>(
    () =>
      COLUMNS.map((c) => {
        const base: DataColumn<PcRow> = { key: c.key, label: c.label, kind: c.kind, filter: c.filter, sortable: c.sortable, width: c.width, edit: c.edit, options: c.options, align: c.kind === "number" ? "right" : undefined };
        if (c.key === "eligibility" || c.key === "status" || c.key === "bgStatus") return { ...base, render: (r) => <span className={FLAG[String(r[c.key])]}>{String(r[c.key] ?? "")}</span> };
        if (c.key === "certificateLink") return { ...base, render: (r) => (r.certificateLink ? <a href={String(r.certificateLink)} target="_blank" rel="noreferrer" className="text-primary underline" onClick={(e) => e.stopPropagation()}>View</a> : "") };
        return base;
      }),
    [],
  );
  const chips = useMemo<FilterChip[]>(() => {
    const label = (key: string) => columns.find((c) => c.key === key)?.label ?? key;
    return [
      ...Object.entries(state.filters).flatMap(([key, values]) => values.map((value) => ({ key, label: label(key), value }))),
      ...Object.entries(state.columnSearch).map(([key, value]) => ({ key, label: label(key), value: `contains “${value}”`, search: true })),
      ...Object.entries(state.dateRanges).map(([key, r]) => ({ key, label: label(key), value: `${r.from || "start"} to ${r.to || "today"}`, date: true })),
    ];
  }, [state.filters, state.columnSearch, state.dateRanges, columns]);
  const total = data?.total ?? 0;
  const [exporting, setExporting] = useState(false);

  const onEdit = async (row: PcRow, c: DataColumn<PcRow>, value: string) => {
    const res = await actions.updateOrder(row.id, { [c.key]: value });
    if (!res.success) return toast.error(res.error), false;
    void refresh();
    return true;
  };
  const exportExcel = async () => {
    setExporting(true);
    const res = await actions.exportRows(query);
    if (!res.success) toast.error(res.error);
    else await exportWorkbook?.(res.data);
    setExporting(false);
  };

  const tiles: [label: string, n: number | undefined, flag: string, filters: Record<string, string[]>][] = [
    ["Eligible, not requested", kpis?.eligible, AMBER, { eligibility: ["Yes"], status: ["Pending", "Letter ready"] }],
    ["Request sent", kpis?.requestSent, "", { status: ["Request sent"] }],
    ["Received", kpis?.received, GREEN, { status: ["Received"] }],
    ["Flagged to Puja", kpis?.flagged, RED, { status: ["Flagged to Puja"] }],
    ["Period running", kpis?.running, "", { eligibility: ["Not yet"] }],
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-6">
      {header}
      <div className="flex flex-wrap gap-3">
        {tiles.map(([label, n, flag, filters]) => (
          <button key={label} type="button" onClick={() => dispatch(pcActions.showOnly(filters))} className="min-w-44 rounded-lg border p-3 text-left outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className={cn("text-2xl tabular-nums", n ? flag : "text-muted-foreground")}>{n ?? "-"}</div>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SearchField value={state.search} onCommit={(v) => dispatch(pcActions.setSearch(v))} busy={table.refreshing} placeholder="Search party, PO, invoice, utility" />
        <FilterChips
          chips={chips}
          onRemove={(chip) =>
            chip.date
              ? dispatch(pcActions.setDateRange({ key: chip.key, range: undefined }))
              : chip.search
                ? dispatch(pcActions.setColumnSearch({ key: chip.key, value: "" }))
                : dispatch(pcActions.setFilter({ key: chip.key, values: (state.filters[chip.key] ?? []).filter((v) => !(chip.values ?? [chip.value]).includes(v)) }))
          }
          onClear={() => dispatch(pcActions.clearFilters())}
        />
        {exportWorkbook && (
          <Button className="ml-auto" variant="outline" size="sm" disabled={exporting || total === 0} onClick={() => void exportExcel()}>{exporting ? "Exporting..." : "Export to Excel"}</Button>
        )}
      </div>
      <DataTable
        columns={columns}
        rows={data?.rows ?? []}
        rowId={(r) => r.id}
        sort={state.sort}
        onSortChange={(s) => dispatch(pcActions.setSort(s))}
        filters={state.filters}
        onFilterChange={(key, values) => dispatch(pcActions.setFilter({ key, values }))}
        dateRanges={state.dateRanges}
        onDateRangeChange={(key, range) => dispatch(pcActions.setDateRange({ key, range }))}
        columnSearch={state.columnSearch}
        onColumnSearchChange={(key, value) => dispatch(pcActions.setColumnSearch({ key, value }))}
        facetOptions={table.getFacetOptions}
        onFacetOpen={(key) => void table.requestFacet(key)}
        selectedId={state.selectedId}
        onSelect={(id) => dispatch(pcActions.select(id))}
        onEdit={onEdit}
        renderDetail={(row) => <OrderPanel row={row} actions={actions} onChanged={() => void refresh()} />}
        loading={table.loading}
        refreshing={table.refreshing}
        error={table.error}
        onRetry={() => void refresh()}
        hasFilters={chips.length > 0 || Boolean(state.search)}
        onClearFilters={() => dispatch(pcActions.clearFilters())}
        onPageStep={(d) => {
          const next = state.page + d;
          if (next >= 1 && next <= Math.ceil(total / state.pageSize)) dispatch(pcActions.setPage(next));
        }}
      />
      <Pagination page={state.page} pageSize={state.pageSize} total={total} onPageChange={(p) => dispatch(pcActions.setPage(p))} onPageSizeChange={(sz) => dispatch(pcActions.setPageSize(sz))} />
    </div>
  );
}

function download({ fileName, base64 }: PcPdf) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: "application/pdf" }));
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Under the selected order: its annexure items (rating and rating source editable) and the per-row action buttons. */
function OrderPanel({ row, actions, onChanged }: { row: PcRow; actions: PcActions; onChanged: () => void }) {
  const [items, setItems] = useState<AnnexureRow[] | null>(null);
  const upload = useRef<HTMLInputElement>(null);
  useEffect(() => {
    void actions.loadAnnexure(row.id).then((r) => (r.success ? setItems(r.data) : toast.error(r.error)));
  }, [actions, row.id]);

  const save = async (item: AnnexureRow, field: "pressureRating" | "ratingSource", value: string) => {
    if (value.trim() === (item[field] ?? "")) return;
    const res = await actions.updateAnnexureItem(item.id, { [field]: value });
    if (!res.success) return void toast.error(res.error);
    setItems((all) => all && all.map((i) => (i.id === item.id ? { ...i, [field]: value.trim() || null } : i)));
  };
  const run = async <T,>(fn: () => Promise<{ success: true; data: T } | { success: false; error: string }>, done?: (data: T) => void, ok?: string) => {
    const res = await fn();
    if (!res.success) return void toast.error(res.error);
    done?.(res.data);
    if (ok) toast.success(ok);
    onChanged();
  };

  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <div className="font-semibold">Annexure: {String(row.party)} - {String(row.partyOrderNo ?? row.invoiceNos ?? "")}</div>
        {actions.letterPdf && <Button size="sm" variant="outline" onClick={() => void run(() => actions.letterPdf!(row.id), download)}>Request letter (PDF)</Button>}
        {actions.certificatePdf && <Button size="sm" variant="outline" onClick={() => void run(() => actions.certificatePdf!(row.id), download)}>Certificate (PDF)</Button>}
        {row.certificateLink ? <a href={String(row.certificateLink)} target="_blank" rel="noreferrer" className="text-primary underline">View certificate</a> : null}
        {actions.uploadCertificate && (
          <>
            <Button size="sm" variant="outline" onClick={() => upload.current?.click()}>Upload certificate</Button>
            <input
              ref={upload}
              type="file"
              accept="application/pdf,image/jpeg,image/png"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                const form = new FormData();
                form.set("file", file);
                void run(() => actions.uploadCertificate!(row.id, form), undefined, "Certificate uploaded.");
              }}
            />
          </>
        )}
      </div>
      {items === null ? <div className="text-muted-foreground">Loading...</div> : items.length === 0 ? <div className="text-muted-foreground">No annexure items for this order.</div> : (
        <table className="w-full max-w-5xl text-xs">
          <thead>
            <tr className="text-left text-muted-foreground">
              {["Supply date", "Item", "Size", "Qty", "Pressure rating", "Rating source"].map((h) => <th key={h} className="px-2 py-1 font-normal">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id} className="border-t align-top">
                <td className="px-2 py-1 whitespace-nowrap">{i.supplyDate ?? ""}</td>
                <td className="px-2 py-1">{i.item}</td>
                <td className="px-2 py-1">{i.size ?? ""}</td>
                <td className="px-2 py-1 whitespace-nowrap">{i.qty ?? ""} {i.uom ?? ""}</td>
                <td className="px-2 py-1"><Input aria-label="Pressure rating" className="h-7 w-32" defaultValue={i.pressureRating ?? ""} onBlur={(e) => void save(i, "pressureRating", e.target.value)} /></td>
                <td className="px-2 py-1"><Input aria-label="Rating source" className="h-7 w-48" defaultValue={i.ratingSource ?? ""} onBlur={(e) => void save(i, "ratingSource", e.target.value)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
