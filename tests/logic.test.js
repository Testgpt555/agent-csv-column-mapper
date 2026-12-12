'use strict';
var assert = require('assert');
var L = require('../assets/logic.js');

var checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}
function eq(a, b, msg) {
  assert.deepStrictEqual(a, b, msg);
  checks++;
}

// parseSchema
var s = L.parseSchema('id:integer:required\nfull_name:string\nemail\n# comment\nbad:weird');
eq(s.columns.length, 4, 'schema column count');
eq(s.columns[0], { name: 'id', type: 'integer', required: true }, 'schema first column');
eq(s.columns[2], { name: 'email', type: 'string', required: false }, 'schema default type');
ok(s.errors.length === 1, 'schema unknown type error');

// parseCsv with quotes and embedded commas
var c = L.parseCsv('a,b,c\n1,"x,y","he said ""hi"""\n2,3,4');
eq(c.header, ['a', 'b', 'c'], 'csv header');
eq(c.rows.length, 2, 'csv row count');
eq(c.rows[0][1], 'x,y', 'csv quoted comma');
eq(c.rows[0][2], 'he said "hi"', 'csv escaped quotes');

// coerce
ok(L.coerce('42', 'integer').ok, 'integer ok');
ok(!L.coerce('4.2', 'integer').ok, 'integer rejects decimal');
ok(L.coerce('4.2', 'number').ok, 'number ok');
ok(!L.coerce('abc', 'number').ok, 'number rejects text');
ok(L.coerce('yes', 'boolean').value === 'true', 'boolean yes');
ok(!L.coerce('maybe', 'boolean').ok, 'boolean rejects maybe');
ok(L.coerce('2020-01-05', 'date').ok, 'date ok');
ok(!L.coerce('2020/01/05', 'date').ok, 'date rejects slash');
ok(L.coerce('', 'integer').ok, 'empty coerces ok');

// autoMap
var targets = [
  { name: 'id', type: 'integer', required: true },
  { name: 'full_name', type: 'string', required: true },
  { name: 'email', type: 'string', required: false }
];
var header = ['ID', 'Full Name', 'Email', 'extra'];
var am = L.autoMap(targets, header);
eq(am.id, 'ID', 'automap id');
eq(am.full_name, 'Full Name', 'automap normalized');
eq(am.email, 'Email', 'automap email');

// validateMapping
var v = L.validateMapping(targets, header, { id: 'ID' });
eq(v.unmappedRequired, ['full_name'], 'unmapped required');
ok(v.issues.some(function (i) { return i.level === 'err'; }), 'has error issue');
var v2 = L.validateMapping(targets, header, { id: 'ID', full_name: 'Full Name', email: 'Email' });
eq(v2.unmappedRequired, [], 'all mapped');

// transform + type errors
var rows = [['1', 'Ada', 'ada@x.com'], ['2', 'Bob', 'bob@x.com']];
var tr = L.transform(targets, header, { id: 'ID', full_name: 'Full Name', email: 'Email' }, rows);
eq(tr.header, ['id', 'full_name', 'email'], 'transform header');
eq(tr.rows[0], ['1', 'Ada', 'ada@x.com'], 'transform row');
eq(tr.typeErrors.length, 0, 'no type errors');
var badRows = [['x', 'Ada', '']];
var tr2 = L.transform(targets, header, { id: 'ID', full_name: 'Full Name' }, badRows);
eq(tr2.typeErrors.length, 1, 'one type error');
eq(tr2.typeErrors[0].column, 'id', 'type error column');
eq(tr2.rows[0][2], '', 'unmapped optional empty');

// toCsv quoting
var csv = L.toCsv(['a', 'b'], [['x,y', 'z"q']]);
ok(csv.indexOf('"x,y"') !== -1, 'toCsv quotes comma');
ok(csv.indexOf('"z""q"') !== -1, 'toCsv escapes quote');

// profile round-trip
var prof = L.buildProfile(targets, { id: 'ID' });
eq(prof.version, 1, 'profile version');
var parsed = L.parseProfile(JSON.stringify(prof));
ok(parsed.error === null, 'profile parses');
eq(parsed.profile.mapping.id, 'ID', 'profile mapping preserved');
var badProf = L.parseProfile('{not json');
ok(badProf.error !== null, 'bad profile errors');

console.log('ok - ' + checks + ' checks passed');
