/* Pure logic for CSV Column Mapper. No DOM access here. */
(function (root) {
  'use strict';

  var VALID_TYPES = ['string', 'number', 'integer', 'boolean', 'date'];

  function trim(s) { return String(s == null ? '' : s).trim(); }

  /* Parse a target schema. Lines: name | name:type | name:type:required
     Returns { columns: [{name, type, required}], errors: [string] } */
  function parseSchema(text) {
    var errors = [];
    var columns = [];
    var seen = {};
    var lines = String(text == null ? '' : text).split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      var raw = trim(lines[i]);
      if (!raw || raw.charAt(0) === '#') continue;
      var parts = raw.split(':').map(trim);
      var name = parts[0];
      if (!name) { errors.push('Line ' + (i + 1) + ': empty column name'); continue; }
      if (seen[name]) { errors.push('Line ' + (i + 1) + ': duplicate column "' + name + '"'); continue; }
      seen[name] = true;
      var type = parts[1] ? parts[1].toLowerCase() : 'string';
      if (VALID_TYPES.indexOf(type) === -1) {
        errors.push('Line ' + (i + 1) + ': unknown type "' + parts[1] + '" (using string)');
        type = 'string';
      }
      var required = false;
      for (var j = 2; j < parts.length; j++) {
        if (parts[j].toLowerCase() === 'required') required = true;
      }
      columns.push({ name: name, type: type, required: required });
    }
    return { columns: columns, errors: errors };
  }

  /* RFC-4180-ish CSV parser. Returns { header: [string], rows: [[string]], errors: [string] } */
  function parseCsv(text) {
    var errors = [];
    var src = String(text == null ? '' : text);
    var rows = [];
    var field = '';
    var row = [];
    var inQuotes = false;
    var i = 0;
    var n = src.length;
    while (i < n) {
      var ch = src.charAt(i);
      if (inQuotes) {
        if (ch === '"') {
          if (src.charAt(i + 1) === '"') { field += '"'; i += 2; continue; }
          inQuotes = false; i++; continue;
        }
        field += ch; i++; continue;
      }
      if (ch === '"') { inQuotes = true; i++; continue; }
      if (ch === ',') { row.push(field); field = ''; i++; continue; }
      if (ch === '\r') { i++; continue; }
      if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
      field += ch; i++;
    }
    if (inQuotes) errors.push('Unterminated quoted field');
    if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
    // drop trailing fully-empty rows
    while (rows.length && rows[rows.length - 1].every(function (c) { return trim(c) === ''; })) rows.pop();
    if (!rows.length) return { header: [], rows: [], errors: errors.concat(['CSV is empty']) };
    var header = rows[0].map(trim);
    var body = rows.slice(1);
    var width = header.length;
    for (var r = 0; r < body.length; r++) {
      if (body[r].length !== width) {
        errors.push('Row ' + (r + 2) + ' has ' + body[r].length + ' fields, expected ' + width);
      }
    }
    return { header: header, rows: body, errors: errors };
  }

  /* Coerce a raw string to a target type. Returns { ok, value, error } */
  function coerce(raw, type) {
    var v = trim(raw);
    if (v === '') return { ok: true, value: '', error: null };
    switch (type) {
      case 'string':
        return { ok: true, value: v, error: null };
      case 'number': {
        var num = Number(v);
        if (!isFinite(num)) return { ok: false, value: v, error: 'not a number' };
        return { ok: true, value: String(num), error: null };
      }
      case 'integer': {
        if (!/^[+-]?\d+$/.test(v)) return { ok: false, value: v, error: 'not an integer' };
        return { ok: true, value: String(parseInt(v, 10)), error: null };
      }
      case 'boolean': {
        var low = v.toLowerCase();
        if (['true', '1', 'yes', 'y'].indexOf(low) !== -1) return { ok: true, value: 'true', error: null };
        if (['false', '0', 'no', 'n'].indexOf(low) !== -1) return { ok: true, value: 'false', error: null };
        return { ok: false, value: v, error: 'not a boolean' };
      }
      case 'date': {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return { ok: false, value: v, error: 'expected YYYY-MM-DD' };
        var d = new Date(v + 'T00:00:00Z');
        if (isNaN(d.getTime())) return { ok: false, value: v, error: 'invalid date' };
        return { ok: true, value: v, error: null };
      }
      default:
        return { ok: true, value: v, error: null };
    }
  }

  /* Auto-map target columns to source columns by normalized name equality. */
  function autoMap(targetColumns, sourceHeader) {
    function norm(s) { return String(s).toLowerCase().replace(/[^a-z0-9]/g, ''); }
    var byNorm = {};
    for (var i = 0; i < sourceHeader.length; i++) {
      var k = norm(sourceHeader[i]);
      if (!(k in byNorm)) byNorm[k] = sourceHeader[i];
    }
    var map = {};
    for (var t = 0; t < targetColumns.length; t++) {
      var tk = norm(targetColumns[t].name);
      if (tk in byNorm) map[targetColumns[t].name] = byNorm[tk];
    }
    return map;
  }

  /* Validate a mapping. mapping: { targetName: sourceName }
     Returns { issues: [{level, message}], unmappedRequired: [string] } */
  function validateMapping(targetColumns, sourceHeader, mapping) {
    var issues = [];
    var unmappedRequired = [];
    var usedSources = {};
    for (var i = 0; i < targetColumns.length; i++) {
      var tc = targetColumns[i];
      var src = mapping[tc.name];
      if (!src) {
        if (tc.required) {
          unmappedRequired.push(tc.name);
          issues.push({ level: 'err', message: 'Required target "' + tc.name + '" is unmapped.' });
        } else {
          issues.push({ level: 'warn', message: 'Optional target "' + tc.name + '" is unmapped (will be empty).' });
        }
        continue;
      }
      if (sourceHeader.indexOf(src) === -1) {
        issues.push({ level: 'err', message: 'Target "' + tc.name + '" maps to missing source "' + src + '".' });
        continue;
      }
      if (usedSources[src]) {
        issues.push({ level: 'warn', message: 'Source "' + src + '" is mapped to more than one target.' });
      }
      usedSources[src] = true;
    }
    return { issues: issues, unmappedRequired: unmappedRequired };
  }

  /* Transform rows. Returns { header, rows, typeErrors: [{row, column, value, error}] } */
  function transform(targetColumns, sourceHeader, mapping, sourceRows) {
    var header = targetColumns.map(function (c) { return c.name; });
    var idx = {};
    for (var i = 0; i < sourceHeader.length; i++) idx[sourceHeader[i]] = i;
    var out = [];
    var typeErrors = [];
    for (var r = 0; r < sourceRows.length; r++) {
      var srcRow = sourceRows[r];
      var outRow = [];
      for (var t = 0; t < targetColumns.length; t++) {
        var tc = targetColumns[t];
        var srcName = mapping[tc.name];
        var raw = '';
        if (srcName && idx[srcName] != null) raw = srcRow[idx[srcName]];
        var res = coerce(raw, tc.type);
        if (!res.ok) {
          typeErrors.push({ row: r + 2, column: tc.name, value: raw, error: res.error });
        }
        outRow.push(res.value);
      }
      out.push(outRow);
    }
    return { header: header, rows: out, typeErrors: typeErrors };
  }

  /* Serialize a table back to CSV with quoting. */
  function toCsv(header, rows) {
    function esc(v) {
      var s = String(v == null ? '' : v);
      if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '" ';
      return s;
    }
    var lines = [header.map(esc).join(',')];
    for (var i = 0; i < rows.length; i++) lines.push(rows[i].map(esc).join(','));
    return lines.join('\n');
  }

  /* Build a reusable profile object. */
  function buildProfile(targetColumns, mapping) {
    return {
      version: 1,
      targets: targetColumns.map(function (c) { return { name: c.name, type: c.type, required: c.required }; }),
      mapping: Object.assign({}, mapping)
    };
  }

  /* Parse a profile JSON string. Returns { profile, error } */
  function parseProfile(text) {
    try {
      var obj = JSON.parse(text);
      if (!obj || typeof obj !== 'object') return { profile: null, error: 'Profile is not an object' };
      if (!Array.isArray(obj.targets)) return { profile: null, error: 'Profile missing targets array' };
      if (!obj.mapping || typeof obj.mapping !== 'object') return { profile: null, error: 'Profile missing mapping object' };
      return { profile: obj, error: null };
    } catch (e) {
      return { profile: null, error: 'Invalid JSON: ' + e.message };
    }
  }

  var api = {
    VALID_TYPES: VALID_TYPES,
    parseSchema: parseSchema,
    parseCsv: parseCsv,
    coerce: coerce,
    autoMap: autoMap,
    validateMapping: validateMapping,
    transform: transform,
    toCsv: toCsv,
    buildProfile: buildProfile,
    parseProfile: parseProfile
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CsvMapperLogic = api;
})(typeof window !== 'undefined' ? window : this);
