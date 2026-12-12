(function () {
  "use strict";
  var L = window.SchemaMapperLogic;

  var state = {
    targetColumns: [],
    sourceHeaders: [],
    sourceRows: [],
    mapping: {}
  };

  var $ = function (id) { return document.getElementById(id); };

  function setStatus(el, text, kind) {
    el.textContent = text;
    el.className = "status" + (kind ? " " + kind : "");
  }

  function sampleSchema() {
    return [
      "id:int:required",
      "full_name:string:required",
      "email:string",
      "signup_date:date",
      "is_active:bool"
    ].join("\n");
  }

  function sampleCsv() {
    return [
      "user_id,name,mail,joined,active",
      "1,Ada Lovelace,ada@example.com,2023-01-04,true",
      "2,Grace Hopper,grace@example.com,2022-11-19,false",
      "3,Alan Turing,alan@example.com,2021-06-23,true"
    ].join("\n");
  }

  function parseInputs() {
    var schemaRes = L.parseSchema($("schema-input").value);
    var csvRes = L.parseCsv($("csv-input").value);
    var status = $("parse-status");

    if (schemaRes.columns.length === 0) {
      setStatus(status, "Target schema has no columns.", "err");
      return;
    }
    if (csvRes.headers.length === 0) {
      setStatus(status, "Source CSV has no header row.", "err");
      return;
    }

    state.targetColumns = schemaRes.columns;
    state.sourceHeaders = csvRes.headers;
    state.sourceRows = csvRes.rows;
    state.mapping = {};

    var msg = "Parsed " + schemaRes.columns.length + " target column(s) and " + csvRes.rows.length + " source row(s).";
    if (schemaRes.errors.length) {
      msg += " Schema warnings: " + schemaRes.errors.join("; ");
      setStatus(status, msg, "err");
    } else {
      setStatus(status, msg, "ok");
    }

    $("mapping-panel").hidden = false;
    $("preview-panel").hidden = false;
    $("export-panel").hidden = false;
    renderMapping();
    renderPreview();
  }

  function sampleFor(header) {
    var idx = state.sourceHeaders.indexOf(header);
    if (idx === -1) { return ""; }
    for (var r = 0; r < state.sourceRows.length; r++) {
      var v = state.sourceRows[r][idx];
      if (v !== undefined && String(v).trim() !== "") { return String(v); }
    }
    return "";
  }

  function renderMapping() {
    var srcList = $("source-list");
    srcList.innerHTML = "";
    state.sourceHeaders.forEach(function (h) {
      var li = document.createElement("li");
      li.className = "chip";
      li.draggable = true;
      li.dataset.source = h;
      var name = document.createElement("span");
      name.textContent = h;
      var sample = document.createElement("span");
      sample.className = "sample";
      sample.textContent = sampleFor(h);
      li.appendChild(name);
      li.appendChild(sample);
      li.addEventListener("dragstart", function (e) {
        e.dataTransfer.setData("text/plain", h);
        e.dataTransfer.effectAllowed = "copy";
        li.classList.add("dragging");
      });
      li.addEventListener("dragend", function () { li.classList.remove("dragging"); });
      srcList.appendChild(li);
    });

    var tgtList = $("target-list");
    tgtList.innerHTML = "";
    state.targetColumns.forEach(function (t) {
      var li = document.createElement("li");
      li.className = "target" + (state.mapping[t.name] ? " mapped" : "");
      li.dataset.target = t.name;

      var left = document.createElement("span");
      var label = t.name + " : " + t.type + (t.required ? " *" : "");
      left.textContent = label;

      var right = document.createElement("span");
      if (state.mapping[t.name]) {
        right.className = "mapped-src";
        right.textContent = "\u2190 " + state.mapping[t.name];
        var unmap = document.createElement("button");
        unmap.type = "button";
        unmap.className = "unmap";
        unmap.textContent = "\u00d7";
        unmap.title = "Unmap";
        unmap.addEventListener("click", function (e) {
          e.stopPropagation();
          delete state.mapping[t.name];
          renderMapping();
          renderPreview();
        });
        right.appendChild(unmap);
      } else {
        right.className = "meta";
        right.textContent = "drop here";
      }

      li.appendChild(left);
      li.appendChild(right);

      li.addEventListener("dragover", function (e) {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        li.classList.add("dragover");
      });
      li.addEventListener("dragleave", function () { li.classList.remove("dragover"); });
      li.addEventListener("drop", function (e) {
        e.preventDefault();
        li.classList.remove("dragover");
        var src = e.dataTransfer.getData("text/plain");
        if (!src) { return; }
        state.mapping[t.name] = src;
        renderMapping();
        renderPreview();
      });
      tgtList.appendChild(li);
    });
  }

  function renderPreview() {
    var issuesEl = $("issues");
    issuesEl.innerHTML = "";
    var issues = L.validateMapping(state.targetColumns, state.sourceHeaders, state.mapping, state.sourceRows);
    if (issues.length === 0) {
      var ok = document.createElement("div");
      ok.className = "issue ok";
      ok.textContent = "All required columns mapped and types look good.";
      issuesEl.appendChild(ok);
    } else {
      issues.forEach(function (iss) {
        var d = document.createElement("div");
        d.className = "issue " + iss.level;
        d.textContent = iss.message;
        issuesEl.appendChild(d);
      });
    }

    var out = L.buildOutput(state.targetColumns, state.sourceHeaders, state.mapping, state.sourceRows);
    var table = $("preview-table");
    var thead = table.querySelector("thead");
    var tbody = table.querySelector("tbody");
    thead.innerHTML = "";
    tbody.innerHTML = "";

    var trh = document.createElement("tr");
    out.headers.forEach(function (h) {
      var th = document.createElement("th");
      th.textContent = h;
      trh.appendChild(th);
    });
    thead.appendChild(trh);

    var limit = Math.min(out.rows.length, 20);
    for (var r = 0; r < limit; r++) {
      var tr = document.createElement("tr");
      out.rows[r].forEach(function (v) {
        var td = document.createElement("td");
        if (v === "") { td.className = "empty"; td.textContent = "(blank)"; }
        else { td.textContent = v; }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    }
    if (out.rows.length > limit) {
      var trMore = document.createElement("tr");
      var tdMore = document.createElement("td");
      tdMore.colSpan = out.headers.length;
      tdMore.className = "empty";
      tdMore.textContent = "\u2026 " + (out.rows.length - limit) + " more row(s) not shown";
      trMore.appendChild(tdMore);
      tbody.appendChild(trMore);
    }
  }

  function download(filename, text, mime) {
    var blob = new Blob([text], { type: mime || "text/plain;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function wire() {
    $("parse-btn").addEventListener("click", parseInputs);

    $("load-sample").addEventListener("click", function () {
      $("schema-input").value = sampleSchema();
      $("csv-input").value = sampleCsv();
      parseInputs();
    });

    $("csv-file").addEventListener("change", function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) { return; }
      var reader = new FileReader();
      reader.onload = function () {
        $("csv-input").value = String(reader.result || "");
        parseInputs();
      };
      reader.readAsText(f);
    });

    $("auto-map").addEventListener("click", function () {
      state.mapping = L.autoMap(state.targetColumns, state.sourceHeaders);
      renderMapping();
      renderPreview();
    });

    $("clear-map").addEventListener("click", function () {
      state.mapping = {};
      renderMapping();
      renderPreview();
    });

    $("export-csv").addEventListener("click", function () {
      var out = L.buildOutput(state.targetColumns, state.sourceHeaders, state.mapping, state.sourceRows);
      download("remapped.csv", L.toCsv(out.headers, out.rows), "text/csv;charset=utf-8");
    });

    $("export-profile").addEventListener("click", function () {
      var profile = L.buildProfile(state.targetColumns, state.mapping);
      download("mapping-profile.json", JSON.stringify(profile, null, 2), "application/json");
    });

    $("profile-file").addEventListener("change", function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) { return; }
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var profile = JSON.parse(String(reader.result || "{}"));
          state.mapping = L.applyProfile(profile, state.targetColumns, state.sourceHeaders);
          renderMapping();
          renderPreview();
        } catch (err) {
          setStatus($("parse-status"), "Could not read profile: " + err.message, "err");
        }
      };
      reader.readAsText(f);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", wire);
  } else {
    wire();
  }
})();
