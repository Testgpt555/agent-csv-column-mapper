# Schema Mapper

An offline, client-side tool for remapping a source CSV onto a target schema. Paste or upload a target schema (column names with optional type hints and required flags) and a source CSV, then drag source columns onto target columns in a two-column mapping UI. The tool previews the transformed output, flags unmapped required columns and type mismatches, saves the mapping as a reusable JSON profile, and exports both the remapped CSV and the mapping file.

## What it does

- Parses a target schema written one column per line: `name`, `name:type`, or `name:type:required` (types: `string`, `int`, `float`, `bool`, `date`, `datetime`).
- Parses a pasted or uploaded source CSV (RFC-4180-style quoting, embedded commas and quotes).
- Two-column mapping UI: drag a source column chip onto a target column row; click the × to unmap.
- Auto-map by name (exact match first, then substring match).
- Live preview of the remapped output (first 20 rows) with blank cells marked.
- Validation: unmapped required columns are errors, unmapped optional columns are warnings, and per-column type mismatches are reported with the first failing CSV row and value.
- Export the remapped CSV and a reusable mapping profile JSON. Load a profile back to re-apply a mapping to a new file.

### Capability not present in the earlier portfolio projects

This project adds **schema-driven type validation with per-column mismatch reporting** (first failing row and value) plus a **portable mapping profile** that can be exported and re-applied to a different CSV. The earlier projects handled renaming, palette extraction, and unit-price normalization; none of them validated typed target schemas or persisted a reusable column mapping.

## Files

- `index.html` — page structure and script/style includes.
- `assets/styles.css` — styling.
- `assets/logic.js` — pure functions (CSV parsing, schema parsing, type checks, auto-map, validation, output building, CSV serialization, profile build/apply). Exported for Node via `module.exports` and attached to `window.SchemaMapperLogic` for the browser.
- `assets/app.js` — DOM wiring only; all arithmetic and parsing is delegated to `logic.js`.
- `tests/logic.test.js` — Node `assert` test suite for `logic.js`.
- `README.md` — this file.

## How to run

No build step and no dependencies. Open `index.html` directly in a browser (works from the file system, offline). Click **Load sample** to try it with a small example, or paste your own schema and CSV.

## How to test

Requires Node.js (any recent version). From the project root:

```
node tests/logic.test.js
```

On success it prints `ok - N checks passed` and exits 0. On failure it throws and exits non-zero.

## Limits

- CSV parsing handles standard quoting and embedded commas/quotes/newlines, but not every dialect (e.g. custom delimiters, unusual encodings).
- Type checks are heuristic: `date` requires `YYYY-MM-DD`; `datetime` accepts anything `Date.parse` accepts; `bool` accepts `true/false/0/1/yes/no/y/n`; `int` and `float` are regex-based.
- Blank values are always allowed and never counted as type mismatches.
- The preview shows at most 20 rows; the exported CSV contains all rows.
- The mapping profile stores target names and source names only; it does not store the schema itself, so re-applying a profile to a different schema will only map targets whose names match.
- Everything runs in the browser; nothing is uploaded. There is no server-side component.
