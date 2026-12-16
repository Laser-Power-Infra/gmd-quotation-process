# Approved drawings / GTP intake

`POST /api/contract-review/approved-drawings` fills **Upload Drawing** on Contract Review from an approval mail.
The caller is the n8n workflow "GMD – Approved drawings / GTP from mail".

- **Key:** `x-api-key` = the server's `GMD_DRAWINGS_API_KEY` (the same key as `/api/drawings`).
- **Body (JSON):** `refs` (PO or contract nos), `files` (`name`, base64 `data`; PDFs), `coverPages` and `sheets`
  (`file` = index in `files`, `page` = 1-based). A sheet also has `doc` (`GAD`/`GTP`), `family`, `pn` (bar), `sizes`
  (`mm`, `holes`, `qty` = printed PO quantity or null), `rising`, `actuated`, `castSteel`, `drilling`, `drawingNo`. `dryRun: true` only reports.
- **Answer:** `contracts`, `unmatched`, `attached`, `review`, and one entry per live line in `lines`.

Rules (`packages/contract-review/src/lib/approvedDrawings.ts`):

- Only **Live** lines of a contract the PO no points at; a PO on several live contracts is reported, not guessed.
- Only lines with **no drawing**. An existing drawing is never replaced, except a GTP this intake attached itself.
- A drawing goes on a line only when exactly one sheet agrees on valve type, material, size, PN, rising / non-rising and operator.
- When the sheet prints PO quantities, they must equal the order quantity (one sheet, or parts that add up to a merged line).
- Each line's PDF = the approval letter + that line's own sheet (+ its GTP when there is one).
- Item type gets `-9523` only where the hole count proves it (DN 80: 8 holes; DN 200 PN 16: 12 holes). Conflicts are reported.
- The correct / wrong mark stays blank for a person to set.
