export const CANONICAL_COLUMNS = [
  
  "ERP ITEM CODE",
  "ITEM NAME (proposed)-AUTO",
  "L1",
  "L2-VALVE TYPE",
  "L3-DIA",
  "L4-COMPONENT",
  "L5- MATERIAL",
  "L6-STD",
  "L7-DIMENSION",
   "L8 -ITEM CATEGORY",
  "UM",
  "Available Stock",
  "CONV",
  "1 pcs wgt",
  "AUM",
  "cost",
  "USD cost",
  "HSN CODE",
  "HSN Code Validation",
  "CONV",
  "MAJOR MARKING",
  "NEW ITEM STATUS",
  "CURRENT STATUS",
  "RM TYPE",
  "INDIAN/IMPORTED",
  "Order Qty",
];

export const STATUS_COLUMNS = new Set(["NEW ITEM STATUS", "CURRENT STATUS", "RM TYPE","INDIAN/IMPORTED" ]);
export const NUMERIC_COLUMNS = new Set(["Available Stock", "cost", "1 pcs wgt", "USD cost"]);

/**
 * Headers the table sorts and filters as dates. Shared with the server-side
 * query builders so both sides agree on which columns hold dates.
 */
export const DATE_SORT_HEADERS = new Set([
  "Date",
  "expiryDate",
  "PBG VALID TILL",
  "PBG CLAIM TILL",
]);

export function isDateHeader(header: string): boolean {
  if (DATE_SORT_HEADERS.has(header)) return true;
  const lower = header.toLowerCase();
  return lower.includes("date") || lower.includes("warranty");
}

export const RM_TYPE_OPTIONS: string[] = [
  "1538",
  "9523",
  "ANSI",
  "COMMON",
  "WAFER TYPE",
  "ACT WIS",
  "ACT WOS",
  "ACT SPH",
  "ACT SPC",
  "ACT WIS-F",
  "GB SPUR",
  "GB WORM",
  "CAP",
  "CONS",
];

export const FIXED_DROPDOWN_OPTIONS: Record<string, string[]> = {
  "NEW ITEM STATUS": ["Updated"],
  "RM TYPE": RM_TYPE_OPTIONS,
};

/**
 * Extra L7-DIMENSION options, merged on top of the GMD Category sheet list and
 * the Trading Valve cascade.
 *
 * Kept here rather than in the page because both `app/raw_material/page.tsx` and
 * `getTradingValveOptionsAction` (`app/actions.ts`) need the same list — the
 * cascade is the Transferred Items table's source for L7, so adding the value
 * only client-side would leave the cascade without it.
 *
 * NOT to be added to FIXED_DROPDOWN_OPTIONS: that map takes priority over
 * `categoryOptions` in GMDUpdateTable, so it would REPLACE the sheet's L7 list
 * rather than extend it.
 */
export const HARDCODED_L7_OPTIONS: string[] = ["SA25A22-RPM22"];

/**
 * Extends `options["L7-DIMENSION"]` with HARDCODED_L7_OPTIONS, append-only.
 *
 * Safe to apply repeatedly and to an options map that has no L7 entry at all.
 * Returns the input unchanged when every extra is already present, so callers
 * wrapped in `useMemo` keep referential stability.
 */
export function withHardcodedL7Options(
  options: Record<string, string[]>,
): Record<string, string[]> {
  const existing = options["L7-DIMENSION"] ?? [];
  const missing = HARDCODED_L7_OPTIONS.filter((v) => !existing.includes(v));
  const l4 = options["L4-COMPONENT"] ?? [];
  const missingL4 = EXTRA_L_COMBOS.map((c) => c[3]).filter((v) => !l4.includes(v));
  if (missing.length === 0 && missingL4.length === 0) return options;
  return {
    ...options,
    ...(missing.length ? { "L7-DIMENSION": [...existing, ...missing] } : {}),
    ...(missingL4.length ? { "L4-COMPONENT": [...l4, ...missingL4] } : {}),
  };
}

/**
 * L4-COMPONENT values with no catalogue row yet (needed to create the first
 * item code). Tuples are in L_HEADERS order (L1..L8, "" = any); the cascade
 * treats them as extra catalogue rows and the L4 list gets the value.
 */
export const EXTRA_L_COMBOS: string[][] = [
  ["", "ELECTRICAL ITEMS", "", "PRESSURE TRANSMITTER", "", "STD", "", "ELECTRICAL"],
  ["", "ELECTRICAL ITEMS", "", "SMPS", "", "STD", "", "ELECTRICAL"],
  ["", "", "", "HYDRAULIC RUBBER HOSE", "", "STD", "", "SPARES"],
];

export const COL_INDEX_TO_DB_FIELD: Record<number, string> = {
  0: "erpItemCode",
  1: "itemNameAuto",
  2: "l1",
  3: "l2ValveType",
  4: "l3Dia",
  5: "l4Component",
  6: "l5Material",
  7: "l6Std",
  8: "l7Dimension",
  9: "l8ItemCategory",
  10: "um",
  11: "availableStock",
  12: "conv1",
  13: "pcsWgt",
  14: "aum",
  15: "cost",
  16: "usdRateOption",
  17: "hsnCode",
  18: "hsnCodeValidation",
  19: "conv2",
  20: "majorMarking",
  21: "newItemStatus",
  22: "currentStatus",
  23: "rmType",
  24: "indianImported",
  25: "orderDelivery",
};

export function resolveGMDUpdateField(
  headers: string[],
  colIndex: number,
): string | null {
  const header = headers[colIndex];
  if (!header) return null;
  switch (header) {
    case "ITEM NAME (derived)":
      return "itemNameDerived";
    case "BOM ID":
      return "bomId";
    case "Vendor Reference":
      return "vendorReference";
    case "Attachment":
      return "attachmentUrl";
  }
  const derivedIdx = headers.indexOf("ITEM NAME (derived)");
  const canonical =
    derivedIdx !== -1 && colIndex > derivedIdx ? colIndex - 1 : colIndex;
  return COL_INDEX_TO_DB_FIELD[canonical] ?? null;
}
