/* Tageskreis, Stufe 1: Tagesseite. Alle Daten bleiben im Speicher dieses Geräts. */
(function () {
  "use strict";

  var KEY = "tageskreis.v1";
  var NS = "http://www.w3.org/2000/svg";
  var WD = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
  var MO = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  var TYPES = {
    task: { sym: "•", name: "Aufgabe" },
    event: { sym: "○", name: "Termin" },
    note: { sym: "–", name: "Notiz" },
    idea: { sym: "!", name: "Idee" }
  };
  var TYPE_ORDER = ["task", "event", "note", "idea"];
  var DAY_START = 6, DAY_END = 24; /* Der Kreis zeigt 6 bis 24 Uhr. */

  /* ---------- Hilfen ---------- */
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function svgEl(parent, tag, attrs, text) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function keyOf(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function parseKey(k) { var p = k.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function fmtTime(min) { return pad(Math.floor(min / 60)) + ":" + pad(min % 60); }
  function fmtDay(d) { return WD[d.getDay()] + ", " + d.getDate() + ". " + MO[d.getMonth()]; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }

  /* ---------- Speicher ---------- */
  function emptyStore() { return { version: 1, days: {}, lastBackup: null }; }
  function normalizeEntry(e) {
    if (!e || typeof e !== "object" || typeof e.text !== "string") return null;
    var text = e.text.trim().slice(0, 2000);
    if (!text) return null;
    var type = TYPES[e.type] ? e.type : "note";
    var out = { id: typeof e.id === "string" && e.id ? e.id.slice(0, 40) : uid(), type: type, text: text,
      created: typeof e.created === "string" ? e.created.slice(0, 40) : new Date().toISOString() };
    if (type === "task") {
      out.status = ["open", "done", "moved", "dropped"].indexOf(e.status) >= 0 ? e.status : "open";
      out.prio = e.prio === true;
      if (typeof e.carried === "number" && e.carried > 0) out.carried = Math.min(99, Math.floor(e.carried));
    }
    if (type === "event" && typeof e.time === "number" && e.time >= 0 && e.time < 1440) {
      out.time = Math.floor(e.time);
      out.dur = typeof e.dur === "number" && e.dur > 0 && e.dur <= 1440 ? Math.floor(e.dur) : 60;
    }
    return out;
  }
  function normalizeStore(o) {
    if (!o || typeof o !== "object" || o.version !== 1 || !o.days || typeof o.days !== "object") return null;
    var out = emptyStore();
    var keys = Object.keys(o.days);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], day = o.days[k];
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !day || !Array.isArray(day.entries)) return null;
      var entries = day.entries.map(normalizeEntry).filter(Boolean);
      if (entries.length) out.days[k] = { entries: entries };
    }
    if (typeof o.lastBackup === "string") out.lastBackup = o.lastBackup.slice(0, 40);
    return out;
  }
  var store = emptyStore(), storageOk = true;
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) { var o = normalizeStore(JSON.parse(raw)); if (o) return o; }
    } catch (e) { storageOk = false; }
    return emptyStore();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(store, function (k, v) { return k === "fresh" ? undefined : v; })); storageOk = true; }
    catch (e) { storageOk = false; notice("Speichern ist gerade nicht möglich. Deine Einträge gehen beim Schließen verloren."); }
  }
  function dayOf(key, create) {
    if (!store.days[key] && create) store.days[key] = { entries: [] };
    return store.days[key] || { entries: [] };
  }
  function countAll() {
    var days = 0, entries = 0;
    Object.keys(store.days).forEach(function (k) { var n = store.days[k].entries.length; if (n) { days++; entries += n; } });
    return { days: days, entries: entries };
  }

  /* ---------- Sprache einordnen: einfache Regel, in Stufe 2 übernimmt das Claude ---------- */
  var L = "a-zäöüß";
  function word(pattern) { return new RegExp("(^|[^" + L + "])(?:" + pattern + ")(?![" + L + "])", "i"); }
  var NUM = { ein: 1, eins: 1, zwei: 2, drei: 3, vier: 4, "fünf": 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, "zwölf": 12 };
  var NUMW = Object.keys(NUM).sort(function (a, b) { return b.length - a.length; }).join("|");
  /* "um drei" meint im Alltag fast immer 15 Uhr: Stunden von 1 bis 6 ohne Minuten gelten als Nachmittag. */
  function pm(h) { return h >= 1 && h <= 6 ? h + 12 : h; }
  function wordHour(w) { return pm(NUM[w.toLowerCase()]); }

  /* Findet eine Uhrzeit. Gibt Minuten seit Mitternacht und den Text ohne die Zeitangabe zurück. */
  function parseTime(s) {
    var m, h, mi;
    var tries = [
      [new RegExp("(^|\\s)(?:um\\s+)?(\\d{1,2}):(\\d{2})(?:\\s*uhr)?(?![\\d:])", "i"), function (m) { return [+m[2], +m[3]]; }],
      [new RegExp("(^|\\s)um\\s+(\\d{1,2})\\.(\\d{2})(?:\\s*uhr)?(?![\\d.])", "i"), function (m) { return [+m[2], +m[3]]; }],
      [new RegExp("(^|\\s)(?:um\\s+)?(\\d{1,2})\\.(\\d{2})\\s*uhr(?![" + L + "])", "i"), function (m) { return [+m[2], +m[3]]; }],
      [new RegExp("(^|\\s)um\\s+halb\\s+(\\d{1,2}|" + NUMW + ")(?![" + L + "\\d])", "i"), function (m) {
        var x = /^\d/.test(m[2]) ? pm(+m[2]) : wordHour(m[2]); return [x - 1, 30]; }],
      [new RegExp("(^|\\s)(?:um\\s+)?(\\d{1,2})\\s*uhr(?:\\s+(\\d{2}))?(?![" + L + "])", "i"), function (m) { return m[3] ? [+m[2], +m[3]] : [pm(+m[2]), 0]; }],
      [new RegExp("(^|\\s)um\\s+(\\d{1,2})(?![\\d.:" + L + "])", "i"), function (m) { return [pm(+m[2]), 0]; }],
      [new RegExp("(^|\\s)um\\s+(" + NUMW + ")(?:\\s*uhr)?(?![" + L + "])", "i"), function (m) { return [wordHour(m[2]), 0]; }]
    ];
    for (var i = 0; i < tries.length; i++) {
      m = s.match(tries[i][0]);
      if (!m) continue;
      var r = tries[i][1](m); h = r[0]; mi = r[1];
      if (h >= 0 && h < 24 && mi >= 0 && mi < 60) {
        return { min: h * 60 + mi, rest: (s.slice(0, m.index) + (m[1] || "") + s.slice(m.index + m[0].length)).replace(/\s+/g, " ").trim() };
      }
    }
    return null;
  }

  /* Findet einen Tag: heute, morgen, übermorgen oder einen Wochentag. */
  function parseDay(s, today) {
    var m, rest = function (m) { return (s.slice(0, m.index) + (m[1] || "") + s.slice(m.index + m[0].length)).replace(/\s+/g, " ").trim(); };
    if ((m = s.match(word("übermorgen")))) return { date: addDays(today, 2), rest: rest(m) };
    if (!/(heute|gestern|guten|am|jeden)\s+morgen/i.test(s) && (m = s.match(word("morgen")))) return { date: addDays(today, 1), rest: rest(m) };
    var days = "sonntag|montag|dienstag|mittwoch|donnerstag|freitag|samstag";
    if ((m = s.match(new RegExp("(^|[^" + L + "])(?:(?:am|an diesem|diesen|nächsten|kommenden)\\s+)?(" + days + ")(?![" + L + "])", "i")))) {
      var target = days.split("|").indexOf(m[2].toLowerCase());
      var delta = (target - today.getDay() + 7) % 7 || 7;
      return { date: addDays(today, delta), rest: rest(m) };
    }
    if ((m = s.match(word("heute")))) return { date: today, rest: rest(m) };
    return null;
  }

  var TASK_RX = new RegExp("^(?:und\\s+|dann\\s+)?(?:ich\\s+muss\\s+noch|ich\\s+muss|muss\\s+ich\\s+noch|muss\\s+ich|sollte\\s+ich|ich\\s+sollte\\s+noch|ich\\s+sollte|ich\\s+will\\s+noch|ich\\s+möchte\\s+noch|nicht\\s+vergessen|denk\\s+dran|aufgabe|todo|to-do)\\s*[:,]?\\s*", "i");
  var TASK_ANY = new RegExp("(^|[^" + L + "])(?:ich\\s+muss|muss\\s+noch|muss\\s+ich|nicht\\s+vergessen|denk\\s+dran|ich\\s+sollte|sollte\\s+ich|ich\\s+will\\s+noch)(?![" + L + "])", "i");

  function classify(sentence, today) {
    var s = sentence.trim().replace(/[.!?…]+$/, "").trim();
    if (!s) return null;
    var m, out;
    if ((m = s.match(/^idee\s*[:,]?\s+(.+)$/i))) return { type: "idea", text: cap(m[1]) };
    var isTask = TASK_ANY.test(s) || TASK_RX.test(s);
    var d = parseDay(s, today), base = d ? d.rest : s;
    var t = parseTime(base);
    if (isTask) {
      var txt = (d && keyOf(d.date) !== keyOf(today) ? d.rest : s).replace(TASK_RX, "").trim();
      out = { type: "task", text: cap(txt || s) };
      if (d && keyOf(d.date) !== keyOf(today)) out.day = keyOf(d.date);
      return out;
    }
    if (t || (d && keyOf(d.date) !== keyOf(today))) {
      var text = t ? t.rest : base;
      text = text.replace(/^(ist|habe ich|hab ich|ich habe|gibt es)\s+/i, "").replace(/^[,:\s]+/, "").trim();
      out = { type: "event", text: cap(text || s) };
      if (t) out.time = t.min;
      if (d && keyOf(d.date) !== keyOf(today)) out.day = keyOf(d.date);
      return out;
    }
    return { type: "note", text: cap(s) };
  }
  /* Trennt gesprochenen Text in Sätze. Ein Punkt nach einer Ziffer ("3. Dezember", "14.30") trennt nicht. */
  function splitSentences(raw) {
    var out = [];
    raw.split(/\n+/).forEach(function (line) {
      var start = 0, rx = /[.!?…]+\s+/g, m;
      while ((m = rx.exec(line))) {
        if (m[0].charAt(0) === "." && /\d/.test(line.charAt(m.index - 1))) continue;
        out.push(line.slice(start, m.index + m[0].length));
        start = m.index + m[0].length;
      }
      out.push(line.slice(start));
    });
    return out.map(function (x) { return x.trim(); }).filter(Boolean);
  }

  /* ---------- Zustand der Ansicht ---------- */
  var todayKey = keyOf(new Date());
  var pending = [];
  var editing = null; /* { key, id } */
  var pendingImport = null;
  var lastFocus = null;
  var noticeTimer = null;

  function notice(text, keep) {
    var n = $("notice"); if (!n) return;
    n.textContent = text || "";
    if (noticeTimer) clearTimeout(noticeTimer);
    if (text && !keep) noticeTimer = setTimeout(function () { n.textContent = ""; }, 7000);
  }

  /* ---------- Tageskreis: offener Ring von 6 bis 24 Uhr ---------- */
  function todaysEvents() {
    return dayOf(todayKey).entries.filter(function (e) { return e.type === "event"; }).sort(function (a, b) {
      var x = a.time == null ? -1 : a.time, y = b.time == null ? -1 : b.time; return x - y;
    });
  }
  function renderRing() {
    var now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
    var C = 120, R = 100, span = (DAY_END - DAY_START) * 60;
    function ang(min) { return (135 + Math.max(0, Math.min(1, (min - DAY_START * 60) / span)) * 270) * Math.PI / 180; }
    function pt(min) { var a = ang(min); return [C + R * Math.cos(a), C + R * Math.sin(a)]; }
    function arc(m1, m2) {
      var a = pt(m1), b = pt(m2), large = (ang(m2) - ang(m1)) > Math.PI ? 1 : 0;
      return "M" + a[0].toFixed(2) + " " + a[1].toFixed(2) + " A" + R + " " + R + " 0 " + large + " 1 " + b[0].toFixed(2) + " " + b[1].toFixed(2);
    }
    var events = todaysEvents(), timed = events.filter(function (e) { return e.time != null; });
    var svg = svgEl(null, "svg", { viewBox: "0 0 240 240", "class": "ring", role: "img" });
    svg.setAttribute("aria-label", "Dein Tag von 6 bis 24 Uhr" + (timed.length ? " mit " + plural(timed.length, "Termin", "Terminen") : ""));
    svgEl(svg, "path", { d: arc(DAY_START * 60, DAY_END * 60), fill: "none", stroke: "var(--line)", "stroke-width": 10, "stroke-linecap": "round" });
    if (nowMin > DAY_START * 60) svgEl(svg, "path", { d: arc(DAY_START * 60, nowMin), fill: "none", stroke: "var(--trace)", "stroke-width": 10, "stroke-linecap": "round" });
    timed.forEach(function (e) {
      var end = Math.min(e.time + (e.dur || 60), DAY_END * 60);
      if (end <= DAY_START * 60) return;
      svgEl(svg, "path", { d: arc(Math.max(e.time, DAY_START * 60), end), fill: "none", stroke: "var(--accent)", "stroke-width": 10, "stroke-linecap": "round", opacity: end <= nowMin ? 0.7 : 1 });
    });
    var n = pt(nowMin);
    svgEl(svg, "circle", { cx: n[0].toFixed(2), cy: n[1].toFixed(2), r: 7, fill: "var(--ink)", stroke: "var(--paper)", "stroke-width": 3 });
    var a = pt(DAY_START * 60), b = pt(DAY_END * 60);
    svgEl(svg, "text", { x: a[0].toFixed(1), y: (a[1] + 24).toFixed(1), "text-anchor": "middle", "class": "edge" }, String(DAY_START));
    svgEl(svg, "text", { x: b[0].toFixed(1), y: (b[1] + 24).toFixed(1), "text-anchor": "middle", "class": "edge" }, String(DAY_END));

    var current = timed.filter(function (e) { return e.time <= nowMin && nowMin < e.time + (e.dur || 60); })[0];
    var next = timed.filter(function (e) { return e.time > nowMin; })[0];
    var show = current || next;
    function short(t) { return t.length > 26 ? t.slice(0, 25).trim() + "…" : t; }
    svgEl(svg, "text", { x: C, y: 92, "text-anchor": "middle", "class": "lbl" }, current ? "GERADE" : next ? "ALS NÄCHSTES" : "JETZT");
    svgEl(svg, "text", { x: C, y: 138, "text-anchor": "middle", "class": "big" }, show ? fmtTime(show.time) : fmtTime(nowMin));
    if (show) svgEl(svg, "text", { x: C, y: 162, "text-anchor": "middle", "class": "what" }, short(show.text));
    $("ring").textContent = ""; $("ring").appendChild(svg);
    $("ring-count").textContent = events.length ? plural(events.length, "Termin", "Termine") : "";

    var ul = $("events"); ul.textContent = "";
    events.forEach(function (e) {
      var li = el("li", "row wide");
      var btn = el("button", "row-main"); btn.type = "button";
      btn.appendChild(el("span", "sym", "○"));
      var t = el("span", "txt");
      if (e.time != null) t.appendChild(el("span", "time", fmtTime(e.time)));
      t.appendChild(document.createTextNode(e.text));
      btn.appendChild(t);
      btn.setAttribute("aria-label", e.text + ", ändern");
      btn.addEventListener("click", function () { openEdit(todayKey, e.id); });
      li.appendChild(btn);
      ul.appendChild(li);
    });
    $("events-empty").hidden = events.length > 0;
  }

  /* ---------- Heute ---------- */
  function pressable(btn, onTap, onLong) {
    var timer = null, long = false, sx = 0, sy = 0;
    function cancel() { if (timer) { clearTimeout(timer); timer = null; } }
    btn.addEventListener("pointerdown", function (e) {
      long = false; sx = e.clientX; sy = e.clientY; cancel();
      timer = setTimeout(function () { timer = null; long = true; onLong(); }, 550);
    });
    btn.addEventListener("pointermove", function (e) { if (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10) cancel(); });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (t) { btn.addEventListener(t, cancel); });
    btn.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    btn.addEventListener("click", function (e) { if (long) { long = false; e.preventDefault(); return; } onTap(); });
    btn.addEventListener("keydown", function (e) { if (e.key === "e" || e.key === "E") { e.preventDefault(); onLong(); } });
  }
  function prioCount(key) {
    return dayOf(key || todayKey).entries.filter(function (x) { return x.type === "task" && x.prio && x.status !== "dropped" && x.status !== "moved"; }).length;
  }
  function taskRow(item) {
    var li = el("li", "row");
    if (item.fresh) li.classList.add("fresh");
    if (item.status === "done") li.classList.add("done");
    var b = el("button", "row-main"); b.type = "button";
    b.appendChild(el("span", "sym", item.status === "done" ? "×" : "•"));
    b.appendChild(el("span", "txt", item.text));
    b.setAttribute("aria-label", item.text + (item.status === "done" ? ", erledigt" : ", offen") + ". Tippen zum Abhaken, lange drücken zum Ändern.");
    pressable(b, function () {
      item.status = item.status === "done" ? "open" : "done";
      save(); renderToday();
    }, function () { openEdit(todayKey, item.id); });
    li.appendChild(b);
    var s = el("button", "star", "*"); s.type = "button";
    s.setAttribute("aria-pressed", item.prio ? "true" : "false");
    s.setAttribute("aria-label", item.prio ? "Aus den drei Dingen nehmen" : "Zu den drei Dingen holen");
    s.addEventListener("click", function () {
      if (!item.prio && prioCount() >= 3) { notice("Oben stehen schon drei. Nimm dort zuerst einen Stern weg."); return; }
      item.prio = !item.prio; notice("");
      save(); renderToday();
    });
    li.appendChild(s);
    return li;
  }
  function renderToday() {
    var d = parseKey(todayKey);
    $("weekday").textContent = WD[d.getDay()];
    $("date").textContent = d.getDate() + ". " + MO[d.getMonth()];
    document.title = "Tageskreis";

    var three = $("three"), rest = $("rest"); three.textContent = ""; rest.textContent = "";
    var restCount = 0, threeCount = 0;
    dayOf(todayKey).entries.forEach(function (item) {
      if (item.type === "event") return; /* Termine stehen im Tageskreis */
      if (item.type === "task" && (item.status === "moved" || item.status === "dropped")) return;
      if (item.type === "task" && item.prio) { three.appendChild(taskRow(item)); threeCount++; return; }
      restCount++;
      if (item.type === "task") { rest.appendChild(taskRow(item)); return; }
      var li = el("li", "row wide"); if (item.fresh) li.classList.add("fresh");
      var b = el("button", "row-main"); b.type = "button";
      b.appendChild(el("span", "sym", TYPES[item.type].sym));
      b.appendChild(el("span", "txt", item.text));
      b.setAttribute("aria-label", TYPES[item.type].name + ": " + item.text + ", ändern");
      b.addEventListener("click", function () { openEdit(todayKey, item.id); });
      li.appendChild(b);
      rest.appendChild(li);
    });
    $("empty").hidden = threeCount + restCount > 0;
    $("rest-box").hidden = restCount === 0;
    $("rest-summary").textContent = "Alles andere · " + restCount;

    var open = carryList();
    $("carry-btn").hidden = open.length === 0;
    $("carry-btn").textContent = open.length === 1 ? "1 offene Aufgabe von früher" : open.length + " offene Aufgaben von früher";

    var st = $("open-settings"), c = countAll(), label = "Sicherung";
    if (c.entries > 0) {
      if (!store.lastBackup) label = "Sicherung · noch keine";
      else {
        var age = Math.floor((Date.now() - new Date(store.lastBackup).getTime()) / 86400000);
        if (age >= 7) label = "Sicherung · zuletzt vor " + age + " Tagen";
      }
    }
    st.textContent = label;
    renderRing();
  }

  /* ---------- Blätter ---------- */
  function openSheet(id) {
    Array.prototype.forEach.call(document.querySelectorAll(".sheet-wrap"), function (w) { w.hidden = true; });
    if (!lastFocus) lastFocus = document.activeElement;
    $(id).hidden = false;
  }
  function closeSheets() {
    Array.prototype.forEach.call(document.querySelectorAll(".sheet-wrap"), function (w) { w.hidden = true; });
    editing = null; pendingImport = null;
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
    lastFocus = null;
  }

  /* ---------- Neuer Eintrag ---------- */
  function renderSorted() {
    var ul = $("sorted"); ul.textContent = "";
    pending.forEach(function (p) {
      var li = el("li");
      li.appendChild(el("span", "sym", TYPES[p.type].sym));
      var t = el("span", "txt", p.text);
      var when = [];
      if (p.day && (p.type === "task" || p.type === "event")) when.push(fmtDay(parseKey(p.day)));
      if (p.type === "event" && p.time != null) when.push(fmtTime(p.time) + " Uhr");
      if (when.length) t.appendChild(el("span", "when", when.join(", ")));
      li.appendChild(t);
      var c = el("button", "chip", TYPES[p.type].name); c.type = "button";
      c.setAttribute("aria-label", "Art: " + TYPES[p.type].name + ", ändern");
      c.addEventListener("click", function () {
        p.type = TYPE_ORDER[(TYPE_ORDER.indexOf(p.type) + 1) % TYPE_ORDER.length];
        renderSorted();
      });
      li.appendChild(c);
      ul.appendChild(li);
    });
  }
  function openEntry() {
    $("entry-step-1").hidden = false; $("entry-step-2").hidden = true;
    openSheet("sheet-entry"); $("entry-text").focus();
  }
  function sortEntry() {
    var raw = $("entry-text").value.trim();
    if (!raw) { $("entry-text").focus(); return; }
    var today = parseKey(todayKey);
    pending = splitSentences(raw).map(function (s) { return classify(s, today); }).filter(Boolean);
    if (!pending.length) return;
    renderSorted();
    $("entry-step-1").hidden = true; $("entry-step-2").hidden = false;
  }
  function acceptEntry() {
    var later = {}, laterCount = 0;
    pending.forEach(function (p) {
      var key = (p.type === "task" || p.type === "event") && p.day ? p.day : todayKey;
      var item = { id: uid(), type: p.type, text: p.text, created: new Date().toISOString() };
      if (p.type === "task") { item.status = "open"; item.prio = prioCount(key) < 3; }
      if (p.type === "event" && p.time != null) { item.time = p.time; item.dur = 60; }
      if (key === todayKey) item.fresh = true; else { later[key] = true; laterCount++; }
      dayOf(key, true).entries.push(item);
    });
    var anyEvent = pending.some(function (p) { return !p.day && p.type === "event"; });
    pending = []; $("entry-text").value = "";
    save(); closeSheets(); renderToday();
    if (anyEvent) { $("events-box").hidden = false; $("ring-btn").setAttribute("aria-expanded", "true"); }
    var fresh = document.querySelector("#rest .fresh");
    if (fresh) { $("rest-box").open = true; fresh.scrollIntoView({ block: "center", behavior: "auto" }); }
    var keys = Object.keys(later);
    if (laterCount) notice(keys.length === 1
      ? plural(laterCount, "Eintrag", "Einträge") + " für " + fmtDay(parseKey(keys[0])) + " vorgemerkt."
      : laterCount + " Einträge für spätere Tage vorgemerkt.");
    else notice("");
    setTimeout(function () {
      dayOf(todayKey).entries.forEach(function (x) { delete x.fresh; });
      Array.prototype.forEach.call(document.querySelectorAll(".row.fresh"), function (n) { n.classList.remove("fresh"); });
    }, 1800);
  }

  /* ---------- Eintrag ändern ---------- */
  function findEntry(key, id) { return dayOf(key).entries.filter(function (x) { return x.id === id; })[0] || null; }
  var editType = "note";
  function renderEditTypes() {
    var box = $("edit-types"); box.textContent = "";
    TYPE_ORDER.forEach(function (t) {
      var b = el("button", "chip", TYPES[t].name); b.type = "button";
      b.setAttribute("aria-pressed", editType === t ? "true" : "false");
      b.addEventListener("click", function () { editType = t; renderEditTypes(); });
      box.appendChild(b);
    });
    $("edit-time-row").hidden = editType !== "event";
  }
  function openEdit(key, id) {
    var item = findEntry(key, id); if (!item) return;
    editing = { key: key, id: id };
    editType = item.type;
    $("edit-text").value = item.text;
    $("edit-time").value = item.type === "event" && item.time != null ? fmtTime(item.time) : "";
    var del = $("edit-delete"); del.textContent = "Löschen"; del.classList.remove("warn"); del.dataset.armed = "";
    renderEditTypes();
    openSheet("sheet-edit");
  }
  function saveEdit() {
    if (!editing) return;
    var item = findEntry(editing.key, editing.id); if (!item) { closeSheets(); return; }
    var text = $("edit-text").value.trim();
    if (!text) { $("edit-text").focus(); return; }
    item.text = text.slice(0, 2000);
    if (item.type !== editType) {
      item.type = editType;
      delete item.status; delete item.prio; delete item.carried; delete item.time; delete item.dur;
      if (editType === "task") { item.status = "open"; item.prio = prioCount(editing.key) < 3; }
    }
    if (item.type === "event") {
      var v = $("edit-time").value, m = v.match(/^(\d{1,2}):(\d{2})/);
      if (m) { item.time = +m[1] * 60 + +m[2]; item.dur = item.dur || 60; } else { delete item.time; delete item.dur; }
    }
    save(); closeSheets(); renderToday();
  }
  function deleteEdit() {
    var del = $("edit-delete");
    if (!del.dataset.armed) { del.dataset.armed = "1"; del.textContent = "Wirklich löschen"; del.classList.add("warn"); return; }
    if (!editing) return;
    var day = dayOf(editing.key), id = editing.id;
    day.entries = day.entries.filter(function (x) { return x.id !== id; });
    if (!day.entries.length) delete store.days[editing.key];
    save(); closeSheets(); renderToday();
  }

  /* ---------- Offen von früher ---------- */
  function carryList() {
    var out = [];
    Object.keys(store.days).sort().forEach(function (k) {
      if (k >= todayKey) return;
      store.days[k].entries.forEach(function (e) { if (e.type === "task" && e.status === "open") out.push({ key: k, entry: e }); });
    });
    return out;
  }
  var carryTotal = 0, carryDone = 0;
  function renderCarry() {
    var list = carryList();
    if (!list.length) { closeSheets(); renderToday(); return; }
    var c = list[0];
    $("carry-count").textContent = "Offen geblieben · " + (carryDone + 1) + " von " + carryTotal;
    $("carry-text").textContent = c.entry.text;
    $("carry-from").textContent = "Vom " + fmtDay(parseKey(c.key)) + (c.entry.carried ? " · schon " + c.entry.carried + "-mal mitgenommen" : "");
  }
  function openCarry() {
    carryTotal = carryList().length; carryDone = 0;
    if (!carryTotal) return;
    openSheet("sheet-carry"); renderCarry();
  }
  function decideCarry(keep) {
    var list = carryList(); if (!list.length) { closeSheets(); return; }
    var c = list[0];
    if (keep) {
      c.entry.status = "moved";
      dayOf(todayKey, true).entries.push({ id: uid(), type: "task", text: c.entry.text, status: "open",
        prio: prioCount() < 3, carried: (c.entry.carried || 0) + 1, created: new Date().toISOString() });
    } else {
      c.entry.status = "dropped";
    }
    carryDone++;
    save(); renderCarry(); renderToday();
  }

  /* ---------- Sicherung ---------- */
  function renderSettings() {
    var c = countAll();
    var info = c.entries
      ? "Deine " + plural(c.entries, "Eintrag", "Einträge") + " aus " + plural(c.days, "Tag", "Tagen") + " liegen nur auf diesem Gerät."
      : "Noch keine Einträge. Sie liegen später nur auf diesem Gerät.";
    if (store.lastBackup) {
      var d = new Date(store.lastBackup);
      info += " Letzte Sicherung: " + fmtDay(d) + ".";
    } else if (c.entries) info += " Es gibt noch keine Sicherung.";
    if (!storageOk) info += " Achtung: Der Speicher dieses Browsers ist gesperrt, es wird nichts dauerhaft gespeichert.";
    $("settings-info").textContent = info;
    $("settings-actions").hidden = false; $("import-confirm").hidden = true;
  }
  function openSettings() { $("settings-msg").textContent = ""; renderSettings(); openSheet("sheet-settings"); }
  function exportBackup() {
    if (window.TK_PREVIEW) { $("settings-msg").textContent = "In dieser Vorschau lässt sich keine Datei speichern. In der richtigen App geht es."; return; }
    try {
      var copy = JSON.parse(JSON.stringify(store));
      copy.lastBackup = new Date().toISOString();
      Object.keys(copy.days).forEach(function (k) { copy.days[k].entries.forEach(function (e) { delete e.fresh; }); });
      var blob = new Blob([JSON.stringify(copy, null, 1)], { type: "application/json" });
      var url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = "tageskreis-sicherung-" + keyOf(new Date()) + ".json";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      store.lastBackup = copy.lastBackup; save(); renderSettings(); renderToday();
      $("settings-msg").textContent = "Sicherung gespeichert. Du findest sie bei deinen Downloads.";
    } catch (e) { $("settings-msg").textContent = "Die Sicherung konnte nicht gespeichert werden."; }
  }
  function readImport(file) {
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) { $("settings-msg").textContent = "Die Datei ist zu groß für eine Sicherung."; return; }
    var r = new FileReader();
    r.onerror = function () { $("settings-msg").textContent = "Die Datei konnte nicht gelesen werden."; };
    r.onload = function () {
      var parsed = null;
      try { parsed = normalizeStore(JSON.parse(String(r.result))); } catch (e) { parsed = null; }
      if (!parsed) { $("settings-msg").textContent = "Das ist keine Tageskreis-Sicherung. Es wurde nichts geändert."; return; }
      pendingImport = parsed;
      var n = 0, days = Object.keys(parsed.days).length;
      Object.keys(parsed.days).forEach(function (k) { n += parsed.days[k].entries.length; });
      $("import-info").textContent = "Die Sicherung enthält " + plural(n, "Eintrag", "Einträge") + " aus " + plural(days, "Tag", "Tagen") +
        ". Sie ersetzt alles, was jetzt auf diesem Gerät gespeichert ist.";
      $("settings-actions").hidden = true; $("import-confirm").hidden = false; $("settings-msg").textContent = "";
    };
    r.readAsText(file);
  }
  function applyImport() {
    if (!pendingImport) return;
    store = pendingImport; pendingImport = null;
    save(); renderSettings(); renderToday();
    $("settings-msg").textContent = "Sicherung eingelesen.";
  }

  /* ---------- Start ---------- */
  function tick() {
    var k = keyOf(new Date());
    if (k !== todayKey) { todayKey = k; renderToday(); } else renderRing();
  }
  function boot() {
    store = load();
    try { localStorage.setItem(KEY + ".test", "1"); localStorage.removeItem(KEY + ".test"); } catch (e) { storageOk = false; }

    $("ring-btn").addEventListener("click", function () {
      var box = $("events-box"); box.hidden = !box.hidden;
      this.setAttribute("aria-expanded", box.hidden ? "false" : "true");
    });
    $("open-entry").addEventListener("click", openEntry);
    $("entry-sort").addEventListener("click", sortEntry);
    $("entry-back").addEventListener("click", function () { $("entry-step-2").hidden = true; $("entry-step-1").hidden = false; });
    $("entry-accept").addEventListener("click", acceptEntry);
    $("edit-save").addEventListener("click", saveEdit);
    $("edit-delete").addEventListener("click", deleteEdit);
    $("carry-btn").addEventListener("click", openCarry);
    $("carry-keep").addEventListener("click", function () { decideCarry(true); });
    $("carry-drop").addEventListener("click", function () { decideCarry(false); });
    $("open-settings").addEventListener("click", openSettings);
    $("backup-export").addEventListener("click", exportBackup);
    $("backup-import").addEventListener("click", function () { $("backup-file").value = ""; $("backup-file").click(); });
    $("backup-file").addEventListener("change", function () { readImport(this.files && this.files[0]); });
    $("import-yes").addEventListener("click", applyImport);
    $("import-no").addEventListener("click", function () { pendingImport = null; renderSettings(); });

    Array.prototype.forEach.call(document.querySelectorAll("[data-close]"), function (b) { b.addEventListener("click", closeSheets); });
    Array.prototype.forEach.call(document.querySelectorAll(".sheet-wrap"), function (w) {
      w.addEventListener("click", function (e) { if (e.target === w) closeSheets(); });
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheets(); });
    document.addEventListener("visibilitychange", function () { if (!document.hidden) tick(); });
    setInterval(tick, 30000);

    renderToday();
    if (!storageOk) notice("Der Speicher dieses Browsers ist gesperrt. Einträge bleiben nur, solange die Seite offen ist.", true);
    if (navigator.storage && navigator.storage.persist) { try { navigator.storage.persist(); } catch (e) {} }
  }

  /* Für Tests erreichbar, ohne die App zu verändern. */
  window.TK = { classify: classify, parseTime: parseTime, parseDay: parseDay, splitSentences: splitSentences, normalizeStore: normalizeStore, keyOf: keyOf };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
