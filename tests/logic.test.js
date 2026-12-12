"use strict";

var assert = require("assert");
var L = require("../assets/logic.js");

var checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}
function eq(a, b, msg) {
  assert.deepStrictEqual(a, b, msg);
  checks++;
}

// --- parseCsv ---
var csv = L.parseCsv('a,b,c\n1,2,3\n4,"5,6",7\n');
eq(csv.headers, ["a", "b", "c"], "csv headers");
eq(csv.rows.length, 2, "csv row count");
eq(csv.rows[1][1], "5,6", "quoted comma preserved");

var csv2 = L.parseCsv('x,y\n"he said ""hi""",2\n');
eq(csv2.rows[0][0], 'he said "hi"', "escaped quotes");

var csv3 = L.parseCsv('');
eq(csv3.headers, [], "empty csv headers");
eq(csv3.rows, [], "empty csv rows");

// --- parseSchema ---
var schema = L.parseSchema("id:int:required\nname:string\nemail\njoined:date:required\n# comment\n");
eq(schema.columns.length, 4, "schema column count");
eq(schema.columns[0], { name: "id", type: "int", required: true }, "schema id col");
eq(schema.columns[1], { name: "name", type: "string", required: false }, "schema name col");
eq(schema.columns[2], { name: "email", type: "string", required: false }, "schema default type");
eq(schema.columns[3], { name: "joined", type: "date", required: true }, "schema date col");
eq(schema.errors, [], "schema no errors");

var schemaBad = L.parseSchema("a:weird\n");
eq(schemaBad.columns[0].type, "string", "unknown type falls back to string");
ok(schemaBad.errors.length === 1, "unknown type reported");

// --- normalizeType ---
eq(L.normalizeType("INTEGER"), "int", "normalize integer");
eq(L.normalizeType("Number"), "float", "normalize number");
eq(L.normalizeType("boolean"), "bool", "normalize boolean");
eq(L.normalizeType(""), "string", "normalize empty");

// --- valueMatchesType ---
ok(L.valueMatchesType("42", "int"), "int ok");
ok(!L.valueMatchesType("4.2", "int"), "int rejects float");
ok(L.valueMatchesType("4.2", "float"), "float ok");
ok(L.valueMatchesType("true", "bool"), "bool ok");
ok(!L.valueMatchesType("maybe", "bool"), "bool rejects maybe");
ok(L.valueMatchesType("2023-01-04", "date"), "date ok");
ok(!L.valueMatchesType("2023-13-40", "date"), "date rejects invalid");
ok(L.valueMatchesType("", "int"), "blank allowed");
ok(L.valueMatchesType("anything", "string"), "string always ok");

// --- autoMap ---
var targets = [
  { name: "id", type: "int", required: true },
  { name: "full_name", type: "string", required: true },
  { name: "email", type: "string", required: false }
];
var headers = ["user_id", "name", "mail"];
var auto = L.autoMap(targets, headers);
eq(auto.id, "user_id", "auto id");
eq(auto.full_name, "name", "auto full_name");
eq(auto.email, "mail", "auto email");

// --- validateMapping ---
var rows = [["1", "Ada", "ada@example.com"], ["2", "Grace", "grace@example.com"]];
var goodMap = { id: "user_id", full_name: "name", email: "mail" };
var issues = L.validateMapping(targets, headers, goodMap, rows);
eq(issues.length, 0, "good mapping has no issues");

var missing = L.validateMapping(targets, headers, { id: "user_id" }, rows);
ok(missing.some(function (i) { return i.level === "err" && i.target === "full_name"; }), "missing required flagged");
ok(missing.some(function (i) { return i.level === "warn" && i.target === "email"; }), "missing optional warned");

var badTypeRows = [["abc", "Ada", "ada@example.com"]];
var typeIssues = L.validateMapping(targets, headers, goodMap, badTypeRows);
ok(typeIssues.some(function (i) { return i.level === "err" && i.target === "id"; }), "type mismatch flagged");

var dupIssues = L.validateMapping(targets, headers, { id: "user_id", full_name: "user_id", email: "mail" }, rows);
ok(dupIssues.some(function (i) { return i.level === "warn" && /more than one/.test(i.message); }), "duplicate source warned");

// --- buildOutput ---
var out = L.buildOutput(targets, headers, goodMap, rows);
eq(out.headers, ["id", "full_name", "email"], "output headers");
eq(out.rows[0], ["1", "Ada", "ada@example.com"], "output row 0");
eq(out.rows[1], ["2", "Grace", "grace@example.com"], "output row 1");

var partial = L.buildOutput(targets, headers, { id: "user_id" }, rows);
eq(partial.rows[0], ["1", "", ""], "unmapped targets blank");

// --- toCsv ---
var text = L.toCsv(["a", "b"], [["1", "x,y"], ["2", 'q"z']]);
ok(text.indexOf('"x,y"') !== -1, "csv escapes comma");
ok(text.indexOf('"q""z"') !== -1, "csv escapes quote");
ok(/\r\n$/.test(text), "csv ends with CRLF");

// --- profile round trip ---
var profile = L.buildProfile(targets, goodMap);
eq(profile.kind, "schema-mapper-profile", "profile kind");
eq(profile.mapping, goodMap, "profile mapping");
eq(profile.targets.length, 3, "profile targets");

var applied = L.applyProfile(profile, targets, headers);
eq(applied, goodMap, "profile round trip");

var appliedMissing = L.applyProfile({ mapping: { id: "nope", email: "mail" } }, targets, headers);
eq(appliedMissing, { email: "mail" }, "profile drops unknown source");

console.log("ok - " + checks + " checks passed");
