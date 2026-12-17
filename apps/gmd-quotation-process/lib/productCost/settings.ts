// Product cost update: every factor is an editable setting (ProductCostSetting), never a constant in the logic.
// Pure: defaults + parsing. The DB read / write is in run.ts.

export interface SettingDef { key: string; label: string; def: string; kind: "number" | "text" | "bands" | "columns" | "flag"; help: string }

export const SETTING_DEFS: SettingDef[] = [
  { key: "AUTO_APPLY", label: "Apply automatically every night (1 = on)", def: "1", kind: "flag", help: "1 = the nightly run writes its changes itself (same rules and scope as the Apply button) and mails what it changed. 0 = dry run only, Apply by hand." },
  { key: "SCOPE_ALL_ITEMS", label: "Update all items, not only pending dockets (1 = on)", def: "1", kind: "flag", help: "0 = only blank costs and items on pending (unsent, not validated) docket lines change; the rest is listed as Kept. 1 = every item with a new rate changes, Kept ones included – also in the nightly automatic apply. Docket lines themselves are never touched." },
  { key: "USD_INR_RBI", label: "USD / INR – RBI reference rate (optional)", def: "", kind: "number", help: "Typed RBI reference rate. Used while its date is within the days below; otherwise each run takes the live USD/INR rate itself (flagged as live, not RBI)." },
  { key: "USD_INR_RBI_DATE", label: "RBI rate date", def: "", kind: "text", help: "Date of the typed RBI rate (dd-mm-yyyy)." },
  { key: "USD_RBI_MAX_AGE_DAYS", label: "Typed RBI rate valid for (days)", def: "3", kind: "number", help: "After this the live rate is used, so nothing waits for a typed rate." },
  { key: "USD_MARKUP", label: "USD mark-up factor", def: "1.0825", kind: "number", help: "INR = USD × RBI rate × this factor." },
  { key: "NEW_GLOBAL_DISCOUNT_PCT", label: "New Global discount %", def: "15", kind: "number", help: "Taken off every New Global quote." },
  { key: "NEW_GLOBAL_MATCH", label: "New Global supplier name contains", def: "new global", kind: "text", help: "Supplier names containing this text get the discount above." },
  { key: "EXCLUDED_SUPPLIERS", label: "Never use rates of (comma list)", def: "pappu, job work, jobwork, job-work, job worker", kind: "text", help: "A quote whose supplier contains any of these is never used." },
  { key: "TPAV_DI_AIR_FACTOR", label: "TPAV (CS): DI air valve factor", def: "1.5", kind: "number", help: "TPAV in CS = DI air valve × this + CS sluice valve of the same size." },
  { key: "SLUICE_GEARBOX_ABOVE_DN", label: "Sluice valve gearbox above DN", def: "300", kind: "number", help: "Sluice / RS / knife gate valves get a Viral gearbox only above this DN. BFVs always get one." },
  { key: "ADAPTOR_ASSEMBLY_BANDS", label: "Adaptor / assembly estimate by DN (₹)", def: "150:2500, 300:3500, 600:4500, *:5000", kind: "bands", help: "upToDN:amount, … ; * = all bigger sizes. Rough placeholders – replace with actual figures." },
  { key: "SIZE_ORDER_CHECK", label: "Size order check (1 = on)", def: "1", kind: "flag", help: "A smaller size never costs more than a bigger one of the same item; the smaller one is scaled down and flagged." },
  { key: "CV_SPREADSHEET_ID", label: "CONSOLIDATED_VALVES spreadsheet id", def: "", kind: "text", help: "Blank = env CLIENTS_WISE_SPREADSHEET_ID, else GMD CLIENTS WISE." },
  { key: "CV_TAB", label: "CONSOLIDATED_VALVES tab", def: "CONSOLIDATED_VALVES", kind: "text", help: "Tab name." },
  { key: "CV_COLUMNS", label: "CONSOLIDATED_VALVES columns", def: "rate=H, basis=O, supplier=P, offerNo=Q, date=R, code=U, desc=E, type=A, seat=, pn=B, size=C, moc=D, std=J", kind: "columns", help: "Column letters. code = RM CODE (written back on Apply). desc / type / seat / pn / size / moc / std are used to match rows without an RM code – blank = such rows are only listed." },
  { key: "TINA_SPREADSHEET_ID", label: "Tina's rate list spreadsheet id", def: "", kind: "text", help: "Blank = the CONSOLIDATED_VALVES spreadsheet." },
  { key: "TINA_TAB", label: "Tina's rate list tab", def: "China_Tina_Valve_Rate_List", kind: "text", help: "Tab name." },
  { key: "TINA_COLUMNS", label: "Tina's rate list columns", def: "rate=E, code=Q, date=F, offerNo=G, desc=, type=A, seat=, pn=B, size=C, moc=D, std=", kind: "columns", help: "Column letters, as for CONSOLIDATED_VALVES." },
  { key: "TINA_CURRENCY", label: "Tina's rate currency when not marked", def: "USD", kind: "text", help: "USD or INR, used when a rate has no $ / ₹ sign." },
  { key: "TINA_SUPPLIER", label: "Supplier name for Tina's list", def: "Tina", kind: "text", help: "Shown as the source supplier." },
  { key: "REVIEW_SPREADSHEET_ID", label: "Reviewed price sheet – spreadsheet id", def: "1sf-uCfCSAUovNAWJSiSyojTPFvUSzmp23keF0ymkjIE", kind: "text", help: "Prices checked by a person (RM code, Proposed cost (INR), USD rate, Basis, Status, Note). They win over quotes and always go to Will change. Blank = not read." },
  { key: "REVIEW_TAB", label: "Reviewed price sheet – tab", def: "PRODUCT_COST_12DEC", kind: "text", help: "Read on every run. Change to a new tab name when the next review is ready." },
  { key: "FLAG_MAIL_TO", label: "Nightly flag mail to", def: "puja.agarwal@laserpowerinfra.com", kind: "text", help: "Comma list. The nightly dry run mails its flags here." },
  { key: "NIGHTLY_MAIL", label: "Nightly flag mail (1 = on)", def: "1", kind: "flag", help: "0 = the nightly dry run is stored but not mailed." },
  { key: "DRY_RUN_MAX_AGE_HOURS", label: "Apply only a dry run younger than (hours)", def: "24", kind: "number", help: "An older dry run must be re-run before Apply." },
];

export type Settings = Record<string, string>;

export function withDefaults(stored: Record<string, string | null | undefined>): Settings {
  const out: Settings = {};
  for (const d of SETTING_DEFS) {
    const v = stored[d.key];
    out[d.key] = v == null ? d.def : String(v).trim();
  }
  return out;
}

export function num(s: Settings, key: string): number | null {
  const v = (s[key] ?? "").replace(/,/g, "").trim();
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export const flag = (s: Settings, key: string) => /^(1|on|yes|true)$/i.test((s[key] ?? "").trim());
export const list = (s: Settings, key: string) => (s[key] ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);

/** "150:2500, 300:3500, *:5000" -> amount for a DN (first band whose limit >= dn). Null = no band fits / bad text. */
export function bandAmount(text: string, dn: number | null): number | null {
  if (dn == null || !(dn > 0)) return null;
  for (const part of text.split(",").map((p) => p.trim()).filter(Boolean)) {
    const [lim, amt] = part.split(":").map((x) => x.trim());
    const a = Number(amt);
    if (!Number.isFinite(a)) continue;
    if (lim === "*" || (Number.isFinite(Number(lim)) && dn <= Number(lim))) return a;
  }
  return null;
}

/** "rate=H, code=U, desc=" -> { rate: 7, code: 20 } (0-based index; blank letters left out). */
export function parseColumns(text: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const part of text.split(",")) {
    const [k, v] = part.split("=").map((x) => (x ?? "").trim());
    if (!k || !v || !/^[A-Za-z]{1,3}$/.test(v)) continue;
    out[k] = colIndex(v);
  }
  return out;
}

export function colIndex(letters: string): number {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export function colLetter(index: number): string {
  let n = index + 1, s = "";
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

/** Problems that make a setting unusable (shown on the settings form, refused on save). */
export function validateSetting(key: string, value: string): string | null {
  const d = SETTING_DEFS.find((x) => x.key === key);
  if (!d) return `Unknown setting ${key}`;
  const v = value.trim();
  if (d.kind === "number" && v !== "" && !Number.isFinite(Number(v.replace(/,/g, "")))) return `${d.label}: not a number`;
  if (d.kind === "flag" && v !== "" && !/^(0|1|on|off|yes|no|true|false)$/i.test(v)) return `${d.label}: use 1 or 0`;
  if (d.kind === "bands" && v !== "" && bandAmount(v, 1) == null) return `${d.label}: use upToDN:amount, …, *:amount`;
  if (key === "USD_MARKUP" && v !== "" && !(Number(v) >= 1 && Number(v) < 2)) return "USD mark-up should be between 1 and 2";
  if (key === "NEW_GLOBAL_DISCOUNT_PCT" && v !== "" && !(Number(v) >= 0 && Number(v) < 100)) return "Discount % should be 0–99";
  return null;
}
