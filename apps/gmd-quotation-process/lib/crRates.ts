/** Contract Review (CR) rate for an item code. Pure; the writes are in crRates-server.ts. */

export interface CrRow { itemCode: string; rate: string | null; dateOfContract: Date | string | null; createdAt: Date }

export const crKey = (code: string | null | undefined) => (code ?? "").trim().toUpperCase();

const time = (r: CrRow) => {
  const t = r.dateOfContract ? new Date(r.dateOfContract).getTime() : NaN;
  return Number.isFinite(t) ? t : r.createdAt.getTime();
};

/** Newest contract with a rate wins, per item code. */
export function newestCrRates(rows: CrRow[]): Map<string, string> {
  const best = new Map<string, { at: number; rate: string }>();
  for (const r of rows) {
    if (!r.rate?.trim()) continue;
    const key = crKey(r.itemCode), at = time(r), prev = best.get(key);
    if (!prev || at > prev.at) best.set(key, { at, rate: r.rate });
  }
  return new Map([...best].map(([k, v]) => [k, v.rate]));
}

/** (CR rate - product cost) / product cost, as stored in pdcostValidation. */
export function pdVariance(rate: string | null, productCost: unknown): string | null {
  if (!rate || productCost == null) return null;
  const cr = parseFloat(rate.replace(/,/g, "")), pc = Number(productCost);
  return Number.isFinite(cr) && Number.isFinite(pc) && pc !== 0 ? `${(((cr - pc) / pc) * 100).toFixed(2)}%` : null;
}

export interface CrItem { erpItemCode: string | null; contractReviewRate: string | null; pdcostValidation: string | null; productCost: unknown; sent: boolean; contractLinked: boolean }

/**
 * What to write on one item, or null. An open docket follows the newest contract, also after its code changed; a sent docket
 * and one linked to its own contract keep the rate they have, and only a blank is filled.
 */
export function crUpdate(it: CrItem, rates: Map<string, string>): { contractReviewRate: string | null; pdcostValidation: string | null } | null {
  const key = crKey(it.erpItemCode);
  if (!key) return null;
  const had = it.contractReviewRate?.trim() || null;
  if (had && (it.sent || it.contractLinked)) return null;
  const rate = rates.get(key) ?? null;
  if (rate === had) {
    if (!rate) return null;
    const pd = pdVariance(rate, it.productCost);
    return pd === it.pdcostValidation ? null : { contractReviewRate: rate, pdcostValidation: pd };
  }
  return { contractReviewRate: rate, pdcostValidation: pdVariance(rate, it.productCost) };
}
