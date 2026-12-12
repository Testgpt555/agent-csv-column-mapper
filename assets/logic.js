(function (root) {
  "use strict";

  // ---------- CSV parsing ----------
  function parseCsv(text) {
    var rows = [];
    var row = [];
    var field = "";
    var inQuotes = false;
    var i = 0;
    var len = text.length;
    // strip BOM
    if (len > 0 && text.charCodeAt(0) === 0xfeff) { i = 1; }
    while (i < len) {
      var ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
          inQuotes = false; i++; continue;
        }
        field += ch; i++; continue;
      }
      if (ch === '"') { inQuotes = true; i++; continue; }
      if (ch === ',') { row.push(field); field = ""; i++; continue; }
      if (ch === '\r') { i++; continue; }
      if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ""; i++; continue; }
      field += ch; i++;
    }
    // trailing field / row
    if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
    // drop fully empty trailing rows
    while (rows.length && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === "") {
      rows.pop();
    }
    if (rows.length === 0) { return { headers: [], rows: [] }; }
    var headers = rows[0].map(function (h) { return h.trim(); });
    var data = rows.slice(1).map(function (r) {
      var out = [];
      for (var c = 0; c < headers.length; c++) { out.push(r[c] === undefined ? "" : r[c]); }
      return out;
    });
    return { headers: headers, rows: data };
  }

  // ---------- Schema parsing ----------
  var KNOWN_TYPES = ["string", "int", "integer", "float", "number", "decimal", "bool", "boolean", "date", "datetime"];

  function normalizeType(t) {
    if (!t) { return "string"; }
    var s = String(t).trim().toLowerCase();
    if (s === "integer") { return "int"; }
    if (s === "number" || s === "decimal") { return "float"; }
    if (s === "boolean") { return "bool"; }
    if (s === "datetime") { return "datetime"; }
    return s;
  }

  function parseSchema(text) {
    var lines = String(text || "").split(/\r?\n/);
    var cols = [];
    var errors = [];
    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i].trim();
      if (!raw || raw.charAt(0) === "#") { continue; }
      var parts = raw.split(":");
      var name = (parts[0] || "").trim();
      if (!name) { errors.push("Line " + (i + 1) + ": missing column name"); continue; }
      var type = parts.length > 1 ? normalizeType(parts[1]) : "string";
      var required = false;
      if (parts.length > 2) {
        var flag = parts[2].trim().toLowerCase();
        required = (flag === "required" || flag === "true" || flag === "yes" || flag === "1");
      }
      if (KNOWN_TYPES.indexOf(type) === -1) {
        errors.push("Line " + (i + 1) + ": unknown type '" + parts[1].trim() + "' (using string)");
        type = "string";
      }
      cols.push({ name: name, type: type, required: required });
    }
    return { columns: cols, errors: errors };
  }

  // ---------- Type checking ----------
  function isBlank(v) { return v === undefined || v === null || String(v).trim() === ""; }

  function valueMatchesType(value, type) {
    if (isBlank(value)) { return true; }
    var s = String(value).trim();
    switch (type) {
      case "int": return /^[+-]?\d+$/.test(s);
      case "float": return /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s);
      case "bool": return /^(true|false|0|1|yes|no|y|n)$/i.test(s);
      case "date": return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
      case "datetime": return !isNaN(Date.parse(s));
      case "string":
      default: return true;
    }
  }

  // ---------- Mapping ----------
  // mapping: { targetName: sourceName }
  function autoMap(targetColumns, sourceHeaders) {
    var map = {};
    var norm = function (s) { return String(s).toLowerCase().replace(/[^a-z0-9]/g, ""); };
    var used = {};
    targetColumns.forEach(function (t) {
      var tn = norm(t.name);
      var best = null;
      for (var i = 0; i < sourceHeaders.length; i++) {
        var sh = sourceHeaders[i];
        if (used[sh]) { continue; }
        var sn = norm(sh);
        if (sn === tn) { best = sh; break; }
        if (!best && (sn.indexOf(tn) !== -1 || tn.indexOf(sn) !== -1)) { best = sh; }
      }
      if (best) { map[t.name] = best; used[best] = true; }
    });
    return map;
  }

  function validateMapping(targetColumns, sourceHeaders, mapping, sourceRows) {
    var issues = [];
    var headerIndex = {};
    sourceHeaders.forEach(function (h, i) { headerIndex[h] = i; });

    targetColumns.forEach(function (t) {
      var src = mapping[t.name];
      if (!src) {
        if (t.required) {
          issues.push({ level: "err", target: t.name, message: "Required target column '" + t.name + "' is not mapped." });
        } else {
          issues.push({ level: "warn", target: t.name, message: "Optional target column '" + t.name + "' is not mapped (will be blank)." });
        }
        return;
      }
      if (!(src in headerIndex)) {
        issues.push({ level: "err", target: t.name, message: "Mapped source column '" + src + "' does not exist in the CSV." });
        return;
      }
      var idx = headerIndex[src];
      var bad = 0;
      var firstBad = null;
      for (var r = 0; r < sourceRows.length; r++) {
        var v = sourceRows[r][idx];
        if (!valueMatchesType(v, t.type)) {
          bad++;
          if (firstBad === null) { firstBad = { row: r + 2, value: v }; }
        }
      }
      if (bad > 0) {
        issues.push({
          level: "err",
          target: t.name,
          message: "Type mismatch: '" + src + "' -> '" + t.name + "' expects " + t.type + "; " + bad + " value(s) fail (first at CSV row " + firstBad.row + ": '" + firstBad.value + "')."
        });
      }
    });

    // duplicate source usage
    var seen = {};
    Object.keys(mapping).forEach(function (tgt) {
      var s = mapping[tgt];
      if (!s) { return; }
      if (seen[s]) {
        issues.push({ level: "warn", target: tgt, message: "Source column '" + s + "' is mapped to more than one target." });
      }
      seen[s] = true;
    });

    return issues;
  }

  function buildOutput(targetColumns, sourceHeaders, mapping, sourceRows) {
    var headerIndex = {};
    sourceHeaders.forEach(function (h, i) { headerIndex[h] = i; });
    var outHeaders = targetColumns.map(function (t) { return t.name; });
    var outRows = sourceRows.map(function (row) {
      return targetColumns.map(function (t) {
        var src = mapping[t.name];
        if (!src || !(src in headerIndex)) { return ""; }
        return row[headerIndex[src]];
      });
    });
    return { headers: outHeaders, rows: outRows };
  }

  function csvEscape(v) {
    var s = v === undefined || v === null ? "" : String(v);
    if (/[",\r\n]/.test(s)) { return '"' + s.replace(/"/g, '""') + '"'; }
    return s;
  }

  function toCsv(headers, rows) {
    var lines = [];
    lines.push(headers.map(csvEscape).join(","));
    rows.forEach(function (r) { lines.push(r.map(csvEscape).join(",")); });
    return lines.join("\r\n") + "\r\n";
  }

  function buildProfile(targetColumns, mapping) {
    var map = {};
    targetColumns.forEach(function (t) {
      if (mapping[t.name]) { map[t.name] = mapping[t.name]; }
    });
    return {
      version: 1,
      kind: "schema-mapper-profile",
      targets: targetColumns.map(function (t) { return { name: t.name, type: t.type, required: !!t.required }; }),
      mapping: map
    };
  }

  function applyProfile(profile, targetColumns, sourceHeaders) {
    var result = {};
    var map = (profile && profile.mapping) || {};
    var headers = {};
    sourceHeaders.forEach(function (h) { headers[h] = true; });
    targetColumns.forEach(function (t) {
      var src = map[t.name];
      if (src && headers[src]) { result[t.name] = src; }
    });
    return result;
  }

  var api = {
    parseCsv: parseCsv,
    parseSchema: parseSchema,
    normalizeType: normalizeType,
    valueMatchesType: valueMatchesType,
    autoMap: autoMap,
    validateMapping: validateMapping,
    buildOutput: buildOutput,
    toCsv: toCsv,
    buildProfile: buildProfile,
    applyProfile: applyProfile
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.SchemaMapperLogic = api;
})(typeof window !== "undefined" ? window : this);
