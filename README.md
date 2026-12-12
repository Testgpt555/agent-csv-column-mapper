# CSV Column Mapper

A small, offline, dependency-free web tool for remapping a source CSV onto a target schema.

## What it does

- Paste or upload a **target schema** (one column per line: `name`, `name:type`, or `name:type:required`; types are `string`, `number`, `integer`, `boolean`, `date`).
- Paste or upload a **source CSV** (RFC-4180-style quoting supported).
- **Drag source columns onto target columns** in a two-column mapping UI. Click a mapped target to clear it.
- **Auto-map by name** (case- and punctuation-insensitive).
- **Preview** the transformed output, with type-mismatched cells highlighted and listed.
- **Flags unmapped required columns** and type mismatches.
- **Save the mapping as a reusable JSON profile** and load it back later.
- **Export** the remapped CSV and the mapping profile.

### Capability not present in the earlier portfolio projects

This tool adds **interactive drag-and-drop column mapping with a persisted, reusable mapping profile** — a schema-driven transformation workflow rather than a one-shot converter. It also performs **per-cell type coercion and mismatch reporting** against declared target types.

## Files

- `index.html` — page shell and controls
- `assets/styles.css` — styling
- `assets/logic.js` — pure functions (schema parsing, CSV parsing, coercion, auto-map, validation, transform, CSV serialization, profile build/parse); exported for Node and attached to `window.CsvMapperLogic`
- `assets/app.js` — DOM wiring only; no arithmetic of its own
- `tests/logic.test.js` — Node `assert` test suite
- `README.md` — this file

## How to run

Open `index.html` directly in a browser (works offline from the file system). No build step, no server, no external requests.

1. Paste a target schema, e.g.:
   ```
   id:integer:required
   full_name:string:required
   email:string
   age:integer
   signup_date:date
   ```
2. Paste a source CSV or choose a `.csv` file.
3. Click **Parse schema** and **Parse CSV**.
4. Drag source columns onto target columns (or click **Auto-map by name**).
5. Click **Refresh preview** to inspect output and type errors.
6. Click **Download remapped CSV** and/or **Download mapping profile**.

## How to test

```
node tests/logic.test.js
```

Expected output:

```
ok - 40 checks passed
```

The suite uses only Node's built-in `assert`, requires `../assets/logic.js`, and exits non-zero on failure.

## Limits

- CSV parsing is a pragmatic RFC-4180-style parser; it does not handle every exotic dialect (e.g. custom delimiters, BOM stripping beyond what browsers do).
- Type coercion is strict and simple: `integer` rejects decimals, `date` requires `YYYY-MM-DD`, `boolean` accepts `true/false/1/0/yes/no/y/n`.
- No value transformation beyond type coercion (no splitting, concatenation, or lookups).
- Preview shows the first 50 rows; export includes all rows.
- Mapping profiles are versioned (`version: 1`) but there is no migration logic for future versions.
- Everything runs client-side; nothing is uploaded anywhere.
