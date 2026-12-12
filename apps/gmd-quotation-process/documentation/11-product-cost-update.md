# 11 — Product Cost Update — `/raw_material/product_cost`

> Puja, 12-12-2026. Fills **COST** and **USD COST** on the Raw Material page from the supplier rates, with a dry run first.
> Code: `lib/productCost/` (rules in `engine.ts`, matching in `attrs.ts`, sheet rows in `sources.ts`, DB / sheet in `run.ts`,
> factors in `settings.ts`). Screen: `app/raw_material/product_cost/`. Nightly job: `schedular_function/run-product-cost.ts`.

## Rules

| Rule | How |
|---|---|
| Checked | Only items with a quotation (a CONSOLIDATED_VALVES / Tina row for them) or a BOM record (component of an FG BOM, or an FG item with a BOM). Others – e.g. a pattern with neither – are not listed ("Not checked" count). |
| Reviewed prices | Google Sheet tab set in settings `REVIEW_SPREADSHEET_ID` / `REVIEW_TAB` (default PRODUCT_COST_12DEC; columns RM code, Proposed cost (INR), USD rate, Basis, Status, Note), read on every run. A reviewed cost wins over quotes and the TPAV / actuated rules, is never scaled by the size check and always goes to **Will change**, whatever the docket scope (Apply writes it, audit action `PRODUCT_COST_UPDATE_REVIEWED`); same as the cost on file = nothing to change. Status / note REJECT without a cost refuses the app's quote; Status "Check" and notes show as flags; bad rows are listed under "sheet rows not used". |
| Rate source | CONSOLIDATED_VALVES (GMD CLIENTS WISE) and Tina's rate list. A row with an RM code (col U) prices that code; a row without one is matched on **type, seat, PN, size, MOC, standard** – all six must agree. IS 1538 and IS 9523 are never mixed. One RM item = its code is written back to col U on Apply; several = listed, never guessed. |
| Which quote | Latest dated quote wins. A supplier quoting higher than its own earlier quote is flagged and the earlier lower rate kept. |
| Conversion | USD × RBI rate × `USD_MARKUP` (1.0825). New Global less `NEW_GLOBAL_DISCOUNT_PCT` (15 %). Suppliers in `EXCLUDED_SUPPLIERS` (Pappu, job workers) are never used. |
| TPAV in CS | DI air valve × `TPAV_DI_AIR_FACTOR` (1.5) + CS sluice valve, same size (and PN when both state one). |
| Actuated | Valve (same item without actuator) + actuator at the master price (new wiring diagram – old-stock actuators are never picked) + Viral gearbox + adaptor / assembly estimate (`ADAPTOR_ASSEMBLY_BANDS`). Sluice / RS / knife gate get a gearbox only above `SLUICE_GEARBOX_ABOVE_DN` (300); BFVs always. Same selection code as docket actuator pricing (`lib/actuatorSelect.ts`). |
| Size order | Same item, smaller size never costs more than a bigger one: the smaller is scaled down (bigger × DN ratio) and flagged. |
| Scope | Only RM items with a blank cost or used on a pending docket (offer not sent, not frozen) line that is not validated; the rest is listed as "Kept". Kept items with a new rate can be written on purpose: tick them, "Apply incl. kept", or setting `SCOPE_ALL_ITEMS` = 1 (every run, nightly included). Those writes are logged as `PRODUCT_COST_UPDATE_OUT_OF_SCOPE`. |
| Writes (Apply only) | `RawMaterial.cost` / `usdRateOption`, the RM code into CONSOLIDATED_VALVES col U (blank cells only, re-read first), and an audit row for each change (`SupplierRateHistory` + `MasterAuditLog`, master `RAW_MATERIAL` / `CONSOLIDATED_VALVES`). |
| Quotation lines | After Apply (and "Update quotation lines" for earlier Applies) the new cost goes onto the product cost of pending docket lines (offer not sent, not frozen, line not validated) linked by `rmItemCode`, or `costRefCode` when the line has no BOM ID – only when the line is blank or still carries the old RM cost; a different figure (typed by hand) is left and listed. Actuated lines: bare valve cost updated and the actuator total re-priced. The line rate is recalculated as on any product cost change. Audit: MasterAuditLog master `QUOTATION_LINE`, action `PRODUCT_COST_FROM_RM`. Code `lib/productCost/quotationLines.ts`. |
| Not touched | VA % and validated / sent / frozen lines. |

## Screen

1. **Run dry run** – reads the sheets, works out old cost → new cost with flags and stores it (`ProductCostRun`). Nothing is changed.
2. Check the lists: Will change / Flagged / No rate / Kept, plus "sheet rows not used (why)".
3. **Apply** – all changes or only the ticked rows. Refused for a dry run older than `DRY_RUN_MAX_AGE_HOURS` or already applied. A row whose cost moved since the dry run, or that left the scope, is skipped and listed.
4. **Settings** – every factor above, the RBI rate of the day, the sheet columns and Tina's list. Each save is in the Masters audit log.

## Nightly

`POST /api/scheduler/product-cost` (ofelia `product-cost.conf`, 02:30 IST): dry run, then **applied automatically** (`AUTO_APPLY` = 1, the default; same scope and checks as the Apply button), result + flags mailed to `FLAG_MAIL_TO` (SMTP env). `AUTO_APPLY` = 0 turns it back into a dry run for Apply by hand.

USD rate: a typed RBI rate (`USD_INR_RBI` + date) is used for `USD_RBI_MAX_AGE_DAYS` (3) days; otherwise each run takes the live USD/INR rate itself (`lib/gmd_lib/exchangeRate.ts`) and says so on the run – no daily typing needed.

## Before first use (settings)

- `USD_INR_RBI` – optional: blank or older than 3 days = the live rate is used.
- `CV_COLUMNS` – rate / supplier / offer / date / RM code are pre-set (H, P, Q, R, U). Fill `desc` (and `type` / `seat` / `pn` / `size` / `moc` / `std` where the sheet has them) so rows without an RM code can be matched.
- `TINA_SPREADSHEET_ID`, `TINA_TAB`, `TINA_COLUMNS` – Tina's list is not read until set.
- `ADAPTOR_ASSEMBLY_BANDS` – placeholders (₹2,500–5,000); replace with actual figures.

## Deploy

Migrations `20261212100000_product_cost_update` (two tables) and `20261212110000_product_cost_review_prices` (one table), additive. Copy
`schedular_function/infra/product-cost-sync.sh` and `product-cost.conf` to the infra repo for the nightly run.
