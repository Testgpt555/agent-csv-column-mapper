/* UI wiring for CSV Column Mapper. All arithmetic lives in logic.js. */
(function () {
  'use strict';
  var L = window.CsvMapperLogic;

  var state = {
    targetColumns: [],
    sourceHeader: [],
    sourceRows: [],
    mapping: {},
    lastPreview: null
  };

  function $(id) { return document.getElementById(id); }

  function setStatus(el, msg, kind) {
    el.textContent = msg;
    el.className = 'status' + (kind ? ' ' + kind : '');
  }

  function download(filename, text, mime) {
    var blob = new Blob([text], { type: mime || 'text/plain' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function renderSourceList() {
    var ul = $('sourceList');
    ul.innerHTML = '';
    if (!state.sourceHeader.length) {
      var li = document.createElement('li');
      li.className = 'empty';
      li.textContent = 'No source columns yet.';
      ul.appendChild(li);
      return;
    }
    state.sourceHeader.forEach(function (name) {
      var li = document.createElement('li');
      li.className = 'draggable';
      li.draggable = true;
      li.dataset.source = name;
      li.textContent = name;
      li.addEventListener('dragstart', function (e) {
        e.dataTransfer.setData('text/plain', name);
        e.dataTransfer.effectAllowed = 'copy';
      });
      ul.appendChild(li);
    });
  }

  function renderTargetList() {
    var ul = $('targetList');
    ul.innerHTML = '';
    if (!state.targetColumns.length) {
      var li = document.createElement('li');
      li.className = 'empty';
      li.textContent = 'No target columns yet.';
      ul.appendChild(li);
      return;
    }
    var validation = L.validateMapping(state.targetColumns, state.sourceHeader, state.mapping);
    var unmappedReq = {};
    validation.unmappedRequired.forEach(function (n) { unmappedReq[n] = true; });

    state.targetColumns.forEach(function (tc) {
      var li = document.createElement('li');
      li.className = 'drop-target';
      li.dataset.target = tc.name;
      var mapped = state.mapping[tc.name];
      if (mapped) li.classList.add('mapped');
      if (unmappedReq[tc.name]) li.classList.add('required-unmapped');

      var label = document.createElement('strong');
      label.textContent = tc.name;
      li.appendChild(label);

      var tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = tc.type + (tc.required ? ' · required' : '');
      li.appendChild(tag);

      if (mapped) {
        var from = document.createElement('div');
        from.className = 'mapped-from';
        from.textContent = '← ' + mapped;
        li.appendChild(from);
      }

      li.addEventListener('dragover', function (e) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        li.classList.add('drop-hover');
      });
      li.addEventListener('dragleave', function () { li.classList.remove('drop-hover'); });
      li.addEventListener('drop', function (e) {
        e.preventDefault();
        li.classList.remove('drop-hover');
        var src = e.dataTransfer.getData('text/plain');
        if (!src) return;
        state.mapping[tc.name] = src;
        renderTargetList();
        renderIssues();
      });
      li.addEventListener('click', function () {
        if (state.mapping[tc.name]) {
          delete state.mapping[tc.name];
          renderTargetList();
          renderIssues();
        }
      });
      ul.appendChild(li);
    });
  }

  function renderIssues() {
    var box = $('issues');
    box.innerHTML = '';
    if (!state.targetColumns.length) return;
    var v = L.validateMapping(state.targetColumns, state.sourceHeader, state.mapping);
    if (!v.issues.length) {
      var ok = document.createElement('div');
      ok.className = 'issue ok';
      ok.textContent = 'All target columns mapped.';
      box.appendChild(ok);
      return;
    }
    v.issues.forEach(function (iss) {
      var d = document.createElement('div');
      d.className = 'issue ' + iss.level;
      d.textContent = (iss.level === 'err' ? '✖ ' : '⚠ ') + iss.message;
      box.appendChild(d);
    });
  }

  function renderPreview() {
    var wrap = $('previewWrap');
    wrap.innerHTML = '';
    if (!state.targetColumns.length || !state.sourceHeader.length) {
      var p = document.createElement('p');
      p.className = 'empty';
      p.textContent = 'Parse a schema and a CSV to see a preview.';
      wrap.appendChild(p);
      return;
    }
    var result = L.transform(state.targetColumns, state.sourceHeader, state.mapping, state.sourceRows);
    state.lastPreview = result;

    var table = document.createElement('table');
    table.className = 'preview';
    var thead = document.createElement('thead');
    var htr = document.createElement('tr');
    result.header.forEach(function (h) {
      var th = document.createElement('th');
      th.textContent = h;
      htr.appendChild(th);
    });
    thead.appendChild(htr);
    table.appendChild(thead);

    var tbody = document.createElement('tbody');
    var badCells = {};
    result.typeErrors.forEach(function (te) {
      badCells[te.row + ':' + te.column] = true;
    });
    var limit = Math.min(result.rows.length, 50);
    for (var r = 0; r < limit; r++) {
      var tr = document.createElement('tr');
      for (var c = 0; c < result.header.length; c++) {
        var td = document.createElement('td');
        td.textContent = result.rows[r][c];
        if (badCells[(r + 2) + ':' + result.header[c]]) td.classList.add('bad');
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    wrap.appendChild(table);

    if (result.rows.length > limit) {
      var more = document.createElement('p');
      more.className = 'empty';
      more.textContent = 'Showing first ' + limit + ' of ' + result.rows.length + ' rows.';
      wrap.appendChild(more);
    }
    if (result.typeErrors.length) {
      var te = document.createElement('div');
      te.className = 'issues';
      result.typeErrors.slice(0, 20).forEach(function (e) {
        var d = document.createElement('div');
        d.className = 'issue err';
        d.textContent = 'Row ' + e.row + ', column "' + e.column + '": "' + e.value + '" — ' + e.error;
        te.appendChild(d);
      });
      wrap.appendChild(te);
    }
  }

  function parseSchemaFromInput() {
    var res = L.parseSchema($('schemaInput').value);
    state.targetColumns = res.columns;
    // drop mappings to targets that no longer exist
    var keep = {};
    res.columns.forEach(function (c) { keep[c.name] = true; });
    Object.keys(state.mapping).forEach(function (k) { if (!keep[k]) delete state.mapping[k]; });
    var status = $('schemaStatus');
    if (res.errors.length) setStatus(status, res.errors.length + ' issue(s): ' + res.errors[0], 'err');
    else setStatus(status, res.columns.length + ' target column(s) parsed.', 'ok');
    renderTargetList();
    renderIssues();
  }

  function parseCsvFromInput() {
    var res = L.parseCsv($('csvInput').value);
    state.sourceHeader = res.header;
    state.sourceRows = res.rows;
    // drop mappings to sources that no longer exist
    Object.keys(state.mapping).forEach(function (k) {
      if (res.header.indexOf(state.mapping[k]) === -1) delete state.mapping[k];
    });
    var status = $('csvStatus');
    if (res.errors.length) setStatus(status, res.errors.length + ' issue(s): ' + res.errors[0], 'err');
    else setStatus(status, res.header.length + ' column(s), ' + res.rows.length + ' row(s).', 'ok');
    renderSourceList();
    renderTargetList();
    renderIssues();
  }

  function wire() {
    $('parseSchemaBtn').addEventListener('click', parseSchemaFromInput);
    $('parseCsvBtn').addEventListener('click', parseCsvFromInput);

    $('csvFile').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        $('csvInput').value = String(reader.result || '');
        parseCsvFromInput();
      };
      reader.readAsText(file);
    });

    $('autoMapBtn').addEventListener('click', function () {
      if (!state.targetColumns.length || !state.sourceHeader.length) return;
      state.mapping = L.autoMap(state.targetColumns, state.sourceHeader);
      renderTargetList();
      renderIssues();
    });

    $('clearMapBtn').addEventListener('click', function () {
      state.mapping = {};
      renderTargetList();
      renderIssues();
    });

    $('saveProfileBtn').addEventListener('click', function () {
      if (!state.targetColumns.length) return;
      var profile = L.buildProfile(state.targetColumns, state.mapping);
      download('mapping-profile.json', JSON.stringify(profile, null, 2), 'application/json');
    });

    $('profileFile').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var parsed = L.parseProfile(String(reader.result || ''));
        if (parsed.error) {
          setStatus($('schemaStatus'), parsed.error, 'err');
          return;
        }
        state.targetColumns = parsed.profile.targets.map(function (t) {
          return { name: t.name, type: t.type || 'string', required: !!t.required };
        });
        state.mapping = {};
        Object.keys(parsed.profile.mapping).forEach(function (k) {
          state.mapping[k] = parsed.profile.mapping[k];
        });
        $('schemaInput').value = state.targetColumns.map(function (c) {
          return c.name + ':' + c.type + (c.required ? ':required' : '');
        }).join('\n');
        setStatus($('schemaStatus'), 'Profile loaded: ' + state.targetColumns.length + ' target(s).', 'ok');
        renderTargetList();
        renderIssues();
      };
      reader.readAsText(file);
    });

    $('previewBtn').addEventListener('click', renderPreview);

    $('exportCsvBtn').addEventListener('click', function () {
      if (!state.targetColumns.length) return;
      var result = L.transform(state.targetColumns, state.sourceHeader, state.mapping, state.sourceRows);
      var csv = L.toCsv(result.header, result.rows);
      download('remapped.csv', csv, 'text/csv');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wire);
  } else {
    wire();
  }
})();
