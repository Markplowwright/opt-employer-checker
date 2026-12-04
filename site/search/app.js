import { canonKey } from "../lib/normalize2.js";
import { shardPrefix } from "../lib/shards.js";
import { MAP } from "./us-map.js";

// Where the data lives, relative to this file: the site root holds v2/ (lookup shards) and search/<data date>/ (this page's files).
var ROOT = new URL("../", import.meta.url).href, MAX_CHUNKS = 4;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); };
  var FIELDS = { key: 0, name: 1, evTotal: 2, evOpen: 3, size: 4, states: 5, year: 6, h1b: 7, h1bPart: 8, staff: 9, dba: 11, legal: 12 };
  var idx = null, base = "", metaV2 = null, cache = {}, shardMem = {}, token = 0, timer = null, howAuto = true;
  var st = { q: "", mode: "search", stateSel: "", sort: "name", rows: [], all: [], shown: 50, tooMany: false, manyMin: 0, pages: 0, pagesLoaded: 0, selected: null, filters: { state: "", size: "", status: "", since: "", staff: "" } };
  var TOO_MANY = 400;
  var STATES = {AL:"Alabama",AK:"Alaska",AZ:"Arizona",AR:"Arkansas",CA:"California",CO:"Colorado",CT:"Connecticut",DE:"Delaware",DC:"District of Columbia",FL:"Florida",GA:"Georgia",HI:"Hawaii",ID:"Idaho",IL:"Illinois",IN:"Indiana",IA:"Iowa",KS:"Kansas",KY:"Kentucky",LA:"Louisiana",ME:"Maine",MD:"Maryland",MA:"Massachusetts",MI:"Michigan",MN:"Minnesota",MS:"Mississippi",MO:"Missouri",MT:"Montana",NE:"Nebraska",NV:"Nevada",NH:"New Hampshire",NJ:"New Jersey",NM:"New Mexico",NY:"New York",NC:"North Carolina",ND:"North Dakota",OH:"Ohio",OK:"Oklahoma",OR:"Oregon",PA:"Pennsylvania",RI:"Rhode Island",SC:"South Carolina",SD:"South Dakota",TN:"Tennessee",TX:"Texas",UT:"Utah",VT:"Vermont",VA:"Virginia",WA:"Washington",WV:"West Virginia",WI:"Wisconsin",WY:"Wyoming",PR:"Puerto Rico",GU:"Guam",VI:"U.S. Virgin Islands",AS:"American Samoa",MP:"Northern Mariana Islands",FM:"Micronesia"};
  var SMALL = ["VT", "NH", "MA", "RI", "CT", "NJ", "DE", "MD", "DC"];
  var TERR = ["PR", "GU", "VI", "AS", "MP"], stateCounts = null, allRows = null;
  var TONES = { ok: ["#e1f3e8", "#0d5c33"], ended: ["#fcefd2", "#7a4300"], none: ["#e9ecf0", "#3b4450"], warn: ["#fff1b8", "#5c4500"], h1b: ["#e6edfa", "#1b3a80"] };
  var ICON = { ok: "M8 12.5l2.8 2.8L16 9.5", ended: "M12 7.5V12l3 2", none: "M8.5 12h7", warn: "M12 7.5v5M12 15.8v.4" };
  function icon(tone, size) { return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="' + ICON[tone] + '"/></svg>'; }
  function evChip(s) { var t = TONES[s]; return '<span class="chip" style="background:' + t[0] + ";color:" + t[1] + '">' + icon(s, 12) + STATUS_TEXT[s] + "</span>"; }
  function h1bChip(r) {
    var full = r[7], part = r[8], quiet = !full && !part && r[10];
    var text = full ? "H-1B " + full : part ? "H-1B " + part + "*" : "H-1B 0";
    var t = quiet ? TONES.warn : TONES.h1b;
    var tip = quiet ? "Approvals in earlier years, none in FY" + idx.h1b_full_fy : "H-1B approvals, FY" + idx.h1b_full_fy;
    return '<span class="chip' + (quiet ? "" : " plain") + '" title="' + tip + '" style="background:' + t[0] + ";color:" + t[1] + '">' + (quiet ? icon("warn", 12) : "") + text + "</span>";
  }

  // The same name key the extension and the lookup shards use (rule E), so a typed name lines up with the stored keys.
  function norm(s) { return canonKey(s); }
  async function getJson(url, opts) {
    var res = await fetch(url, opts);
    if (!res.ok) throw new Error(url + " " + res.status);
    return res.json();
  }
  async function loadIndex() {
    if (idx) return idx;
    var meta = await getJson(ROOT + "v2/meta.json", { cache: "no-cache" });      // always fresh: it names the current data date
    if (meta.format !== 2) throw new Error("wrong data format " + meta.format);
    var base0 = ROOT + "search/" + meta.data_date + "/", index = await getJson(base0 + "index.json");
    metaV2 = meta; base = base0; idx = index;
    $("dataline").textContent = "Data as of " + idx.data_date + " \u00b7 covers over 99% of what the E-Verify dashboard lists";
    stateCounts = {}; Object.keys(idx.states || {}).forEach(function (c) { stateCounts[c] = idx.states[c].enrolled; });
    return idx;
  }
  function chunkRange(prefix) {           // same algorithm as the build script's chunks_for_prefix
    var firsts = idx.chunks.map(function (c) { return c.first; }), lo = 0, hi = firsts.length;
    while (lo < hi) { var m = (lo + hi) >> 1; if (firsts[m] <= prefix) lo = m + 1; else hi = m; }
    var i = Math.max(0, lo - 1), out = [i], j = i + 1;
    while (j < firsts.length && firsts[j].indexOf(prefix) === 0) { out.push(j); j++; }
    return out;
  }
  function statusOf(r) { return r[2] === 0 ? "none" : r[3] > 0 ? "ok" : "ended"; }
  var STATUS_TEXT = { ok: "E-Verify: enrolled", ended: "E-Verify: ended", none: "E-Verify: not found" };
  function sizeText(c) { return c && idx.size_codes[c] ? idx.size_codes[c] : "—"; }

  function setStatus(html) { $("status").innerHTML = html; }
  function msg(title, body, extra, cls) { return '<div class="msg ' + (cls || "") + '"><b>' + title + "</b><p>" + body + "</p>" + (extra || "") + "</div>"; }
  function exampleLinks() {
    return '<p>Examples: ' + ["acme", "canon", "seatgeek", "equinox"].map(function (e) { return '<a href="#" data-ex="' + e + '">' + e + "</a>"; }).join(" · ") + "</p>";
  }

  async function run() {
    var q = norm($("q").value), my = ++token;
    st.q = q; st.mode = "search"; st.selected = null; closeDrawer();
    $("browse").hidden = !!q; if (!q) renderBrowse();
    if (!q) { $("how").open = true; howAuto = true; } else if (howAuto) { $("how").open = false; howAuto = false; }
    $("filters").hidden = true; $("results").innerHTML = ""; st.tooMany = false;
    if (!q) { setStatus(msg("Search the E-Verify and H-1B lists", 'Type at least 3 letters of an employer name. Results are legal names and “doing business as” names that start with what you type. Names are matched exactly; similar names are never merged.', exampleLinks())); return; }
    if (q.length < 3) { setStatus(msg("Keep typing", "Three or more letters narrow the list enough to show. Two letters would match thousands of names.")); return; }
    setStatus('<div class="msg"><p>Loading names that start with “' + esc(q) + '”…</p></div>');
    try {
      await loadIndex(); if (my !== token) return;
      var ids = chunkRange(q), all = [], many = ids.length > MAX_CHUNKS;
      var load = many ? ids.slice(0, 2) : ids;                   // a very short prefix: fetch just enough for the first 50
      var parts = await Promise.all(load.map(async function (i) {
        var f = idx.chunks[i].f;
        if (!cache[f]) cache[f] = await getJson(base + f);
        return cache[f];
      }));
      if (my !== token) return;
      parts.forEach(function (rows) { rows.forEach(function (r) { if (r[0].indexOf(q) === 0) all.push(r); }); });
      if (many) all = all.slice(0, 50);
      st.tooMany = many; st.manyMin = (ids.length - 2) * idx.chunks[0].n;
      st.all = all; st.shown = 50;
      buildFilters(); applyFilters();
    } catch (e) {
      if (my !== token) return;
      setStatus(msg("Couldn’t load the list", "Check your connection and try again. This does not mean the employer was not found.", '<button type="button" id="retry">Try again</button>', "err"));
      $("retry").onclick = run;
    }
  }

  // Browse by state: pages of 500 enrolled employers, most H-1B approvals first. Pages are fetched only as far as needed.
  async function fetchStatePage(code, n) {
    var key = code + "-" + n;
    if (!cache[key]) cache[key] = await getJson(base + "s/" + key + ".json");
    return cache[key];
  }
  async function loadMoreRows(want) {     // pull pages until the filtered list reaches `want` rows, the pages run out, or 8 pages were read
    var guard = 0;
    while (st.pagesLoaded < st.pages && guard < 8 && st.all.filter(passes).length < want) {
      var rows = await fetchStatePage(st.stateSel, st.pagesLoaded);
      st.all = st.all.concat(rows); st.pagesLoaded++; guard++;
    }
  }
  async function refresh() {            // filters, sort and "show more" all come through here
    var my = token;
    if (st.mode === "state") {
      try { await loadMoreRows(st.shown); } catch (e) {
        if (my !== token) return;
        $("results").innerHTML = msg("Couldn’t load more employers", "Check your connection and try again. This does not mean there are no more employers.", '<button type="button" id="retry">Try again</button>', "err");
        $("retry").onclick = refresh; return;
      }
      if (my !== token) return;
    }
    applyFilters();
  }
  var NAME2CODE = {}; Object.keys(STATES).forEach(function (c) { NAME2CODE[STATES[c]] = c; });
  function heat(n) {            // pale grey-blue for none, up to the UI blue for the most
    if (n == null) return "#dfe6f1"; if (!n) return "#edf0f4";
    var t = Math.min(1, Math.log10(n + 1) / Math.log10(100000)), a = [214, 227, 246], b = [31, 95, 191];
    return "rgb(" + a.map(function (v, k) { return Math.round(v + (b[k] - v) * t); }).join(",") + ")";
  }
  function countText(code) { var n = stateCounts ? stateCounts[code] || 0 : null; return STATES[code] + (n == null ? "" : " · " + n.toLocaleString("en-US") + " enrolled employers"); }
  function pillHtml(code, full) { var n = stateCounts ? stateCounts[code] || 0 : null; return '<button type="button" class="pill" data-state="' + code + '" title="' + esc(countText(code)) + '">' + (full ? esc(STATES[code]) : code) + (n == null ? "" : " <small>" + n.toLocaleString("en-US") + "</small>") + "</button>"; }
  async function renderBrowse() {
    var el = $("browse");
    function draw() {
      var codes = Object.keys(STATES).filter(function (c) { return TERR.indexOf(c) < 0; });
      var shapes = codes.map(function (c) {
        var d = MAP.P[STATES[c]]; if (!d) return "";
        return '<path class="st" d="' + d + '" data-state="' + c + '" role="button" tabindex="0" aria-label="' + esc(countText(c)) + '" style="fill:' + heat(stateCounts ? stateCounts[c] || 0 : null) + '"><title>' + esc(countText(c)) + "</title></path>";
      }).join("");
      var labels = codes.filter(function (c) { return SMALL.indexOf(c) < 0 && MAP.L[STATES[c]]; }).map(function (c) { var l = MAP.L[STATES[c]]; return '<text class="lbl" x="' + l[0] + '" y="' + l[1] + '" text-anchor="middle" dominant-baseline="middle">' + c + "</text>"; }).join("");
      var order = SMALL.filter(function (c) { return MAP.L[STATES[c]]; }).sort(function (a, b) { return MAP.L[STATES[a]][1] - MAP.L[STATES[b]][1]; });
      var calls = order.map(function (c, i) {
        var l = MAP.L[STATES[c]], y = 150 + i * 36;
        return '<g class="co" data-state="' + c + '" role="button" tabindex="0" aria-label="' + esc(countText(c)) + '"><title>' + esc(countText(c)) + '</title><line x1="' + l[0] + '" y1="' + l[1] + '" x2="1004" y2="' + y + '"/><circle cx="' + l[0] + '" cy="' + l[1] + '" r="2.6"/><rect x="1004" y="' + (y - 14) + '" width="58" height="28" rx="6"/><text x="1033" y="' + y + '" text-anchor="middle" dominant-baseline="central">' + c + "</text></g>";
      }).join("");
      var opts = '<option value="">Choose a state or place…</option>' + Object.keys(STATES).sort(function (a, b) { return STATES[a] < STATES[b] ? -1 : 1; }).map(function (c) { return '<option value="' + c + '">' + esc(STATES[c]) + "</option>"; }).join("");
      el.innerHTML = '<h2 id="browseH">Or browse enrolled employers by state</h2><p>Pick a state to see employers enrolled in E-Verify there, most H-1B approvals first. You choose the state yourself. The page never asks where you are.</p>' +
        '<svg class="usmap" viewBox="0 0 1070 610" role="group" aria-label="Map of the United States. Choose a state to browse enrolled employers."><g id="sts">' + shapes + '</g><g aria-hidden="true">' + labels + '</g><g id="cos">' + calls + "</g></svg>" +
        '<div class="legend"><span>Fewer employers</span><i></i><span>More employers</span><span class="lgn">' + (stateCounts ? "Shading shows how many employers are enrolled in each state." : "") + "</span></div>" +
        '<div class="pillrow"><span>Small states, easier to tap here:</span>' + SMALL.map(function (c) { return pillHtml(c); }).join("") + "</div>" +
        '<div class="pillrow"><span>Places that are not states:</span>' + TERR.map(function (c) { return pillHtml(c, true); }).join("") + "</div>" +
        '<div class="pickrow"><label for="stPick">Prefer a list? Also covers Puerto Rico, Guam and other places that are not states.</label><select id="stPick" class="sorts">' + opts + "</select></div>";
      $("stPick").onchange = function () { if (this.value) browseState(this.value); };
    }
    draw();
    if (!idx) { try { await loadIndex(); if (!$("browse").hidden && st.mode !== "state") draw(); } catch (e) {} }
  }
  async function browseState(code) {
    var my = ++token; st.mode = "state"; st.stateSel = code; st.q = ""; st.selected = null; st.tooMany = false; closeDrawer();
    $("browse").hidden = true; $("filters").hidden = true; $("results").innerHTML = "";
    setStatus('<div class="msg"><p>Loading employers in ' + esc(STATES[code]) + "…</p></div>");
    try {
      await loadIndex(); if (my !== token) return;
      var info = (idx.states || {})[code];
      st.pages = info ? info.pages : 0; st.pagesLoaded = 0; st.all = [];
      st.filters = { state: "", size: "", status: "", since: "", staff: "" }; st.shown = 50;
      if (!info) { render(); return; }
      await loadMoreRows(50); if (my !== token) return;
      buildFilters(); applyFilters();
    } catch (e) {
      if (my !== token) return;
      setStatus(msg("Couldn’t load the list", "Check your connection and try again. This does not mean there are no employers in " + esc(STATES[code]) + ".", '<button type="button" id="retry">Try again</button>', "err"));
      $("retry").onclick = function () { browseState(code); };
    }
  }
  function backToSearch() { $("q").value = ""; st.filters = { state: "", size: "", status: "", since: "", staff: "" }; st.sort = "name"; run(); }

  function buildFilters() {
    var states = {}, sizes = {}, years = {};
    st.all.forEach(function (r) { r[5].split(",").forEach(function (s) { if (s) states[s] = 1; }); if (r[4]) sizes[r[4]] = 1; if (r[6]) years[r[6]] = 1; });
    if (st.mode === "state") {          // only some pages are loaded, so offer every option rather than the ones seen so far
      sizes = {}; Object.keys(idx.size_codes).forEach(function (c) { sizes[c] = 1; });
      years = {}; for (var y = +idx.data_date.slice(0, 4); y > +idx.data_date.slice(0, 4) - 10; y--) years[y] = 1;
    }
    function sel(id, label, opts, cur) {
      return '<div class="f"><label for="' + id + '">' + label + '</label><select id="' + id + '">' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === cur ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select></div>";
    }
    var f = st.filters;
    $("filters").innerHTML =
      (st.mode === "state" ? "" : '<label class="switch" for="fEnr"><input type="checkbox" id="fEnr"' + (f.status === "ok" ? " checked" : "") + '><span class="tr" aria-hidden="true"></span>Enrolled in E-Verify only</label>') +
      (st.mode === "state" ? "" : sel("fState", "State", [["", "Any state"]].concat(Object.keys(states).sort().map(function (s) { return [s, s]; })), f.state)) +
      sel("fSize", "Company size", [["", "Any size"]].concat(Object.keys(sizes).sort().map(function (c) { return [c, idx.size_codes[c]]; })), f.size) +
      (st.mode === "state" ? "" : sel("fStatus", "E-Verify status", [["", "Any status"], ["ok", "Enrolled"], ["ended", "Ended"], ["none", "Not found"]], f.status)) +
      sel("fSince", "Enrolled since", [["", "Any year"]].concat(Object.keys(years).sort().reverse().map(function (y) { return [y, y + " or later"]; })), f.since) +
      sel("fStaff", "Possible staffing firms", [["", "Show all"], ["1", "Only possible staffing firms"], ["0", "Hide possible staffing firms"]], f.staff);
    $("filters").hidden = false;
    if ($("fEnr")) $("fEnr").onchange = function () { st.filters.status = this.checked ? "ok" : ""; $("fStatus").value = st.filters.status; st.shown = 50; refresh(); };
    [["fState", "state"], ["fSize", "size"], ["fStatus", "status"], ["fSince", "since"], ["fStaff", "staff"]].forEach(function (p) {
      if (!$(p[0])) return;
      $(p[0]).onchange = function () { st.filters[p[1]] = this.value; if (p[1] === "status") $("fEnr").checked = this.value === "ok"; st.shown = 50; refresh(); };
    });
  }
  function passes(r) {
    var f = st.filters;
    return (!f.state || r[5].split(",").indexOf(f.state) >= 0) && (!f.size || r[4] === f.size) && (!f.status || statusOf(r) === f.status) &&
      (!f.since || (r[6] && r[6] >= +f.since)) && (!f.staff || String(r[9]) === f.staff);
  }
  function applyFilters() {
    st.rows = st.all.filter(passes);
    if (st.mode === "state") { render(); return; }       // listed by H-1B approvals, most first, as the pages are built
    var by = st.sort, ord = { ok: 0, ended: 1, none: 2 };
    var cmp = { name: function (a, b) { return 0; },
      h1b: function (a, b) { return (b[7] || 0) - (a[7] || 0) || (b[8] || 0) - (a[8] || 0); },
      enr: function (a, b) { return b[2] - a[2]; },
      size: function (a, b) { return (a[4] ? 1 : 0) !== (b[4] ? 1 : 0) ? (b[4] ? 1 : 0) - (a[4] ? 1 : 0) : (a[4] < b[4] ? 1 : a[4] > b[4] ? -1 : 0); },
      status: function (a, b) { return ord[statusOf(a)] - ord[statusOf(b)]; } }[by];
    st.rows.sort(function (a, b) { return cmp(a, b) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0); });
    render();
  }

  function render() {
    var n = st.rows.length, q = st.q;
    var inState = st.mode === "state", place = inState ? STATES[st.stateSel] : "";
    var back = '<button type="button" class="back" id="back">← ' + (inState ? "All states" : "Back to search") + "</button>";
    if (!st.all.length) {
      setStatus(inState ? back + msg("No enrolled employers are listed for " + esc(place), "Try another state, or search by employer name.")
        : msg("No names start with “" + esc(q) + "”", "This is not a verdict. The employer may be listed under a different legal name, or may be missing from the data. Try another spelling or a shorter name, or check the E-Verify employer search directly.", "<p><b>Next step:</b> ask the employer whether they use E-Verify, and for their E-Verify company ID. Your DSO can also help.</p>" + '<p><a href="https://www.e-verify.gov/e-verify-employer-search">E-Verify employer search</a></p>'));
      $("results").innerHTML = ""; $("filters").hidden = true; if ($("back")) $("back").onclick = backToSearch; return;
    }
    var tooMany = !inState && (st.tooMany || (st.all.length > TOO_MANY && !hasFilter()));
    var cap = tooMany ? 50 : st.shown, show = st.rows.slice(0, cap);
    var head = tooMany
      ? "Over " + (st.tooMany ? st.manyMin : TOO_MANY).toLocaleString("en-US") + ' names start with “' + esc(q) + '” <span>· showing the first 50. Add letters to narrow the list.</span>'
      : inState ? (hasFilter() ? "Employers in " + esc(place) + " that match your filters" : ((idx.states[st.stateSel] || {}).enrolled || n).toLocaleString("en-US") + " enrolled employers in " + esc(place)) + " <span>· showing " + show.length + ". Listed by H-1B approvals, most first. Each employer lists up to six states.</span>"
      : n.toLocaleString("en-US") + (n === 1 ? " name starts" : " names start") + ' with “' + esc(q) + '” <span>· showing ' + show.length + ". Names are matched exactly; similar names are never merged.</span>";
    var sortHtml = '<label class="sortl" for="fSort">Sort by</label><select id="fSort" class="sorts"' + (tooMany ? ' disabled title="Add letters first. Sorting works on the full list of matches."' : "") + ">" + [["name", "Name, A to Z"], ["h1b", "Most H-1B approvals"], ["enr", "Most E-Verify enrollments"], ["size", "Largest company first"], ["status", "Enrolled first"]].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === st.sort ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select>";
    setStatus((inState ? back : "") + '<div class="count"><b>' + head + '</b><div class="ctl">' + (inState ? "" : sortHtml) + (tooMany || inState ? "" : '<button type="button" class="csv" id="csv">Download CSV</button>') + "</div></div>");
    if ($("csv")) $("csv").onclick = downloadCsv;
    if ($("back")) $("back").onclick = backToSearch;
    if ($("fSort")) $("fSort").onchange = function () { st.sort = this.value; st.shown = 50; applyFilters(); };
    if (st.tooMany) $("filters").hidden = true;      // a very short prefix: only the first 50 are loaded, so filters could not be complete
    if (!n) {
      var more0 = inState && st.pagesLoaded < st.pages;
      $("results").innerHTML = msg("No employers match those filters" + (more0 ? " yet" : ""), more0 ? "None of the " + st.all.length.toLocaleString("en-US") + " employers read so far match. More are available." : "Clear a filter to see the " + st.all.length + (inState ? " employers in " + esc(place) : " names that start with “" + esc(q) + "”") + ".", more0 ? '<button type="button" id="more">Look through more employers</button>' : "");
      if ($("more")) $("more").onclick = function () { st.shown += 50; refresh(); };
      return;
    }
    var fy = idx.h1b_full_fy;
    var rowsHtml = show.map(function (r) {
      var s = statusOf(r);
      return '<tr data-k="' + esc(r[0]) + '"' + (st.selected === r[0] ? ' class="sel"' : "") + '><td class="n">' + esc(r[1]) + (r[9] ? '<button type="button" class="tag" aria-haspopup="true" aria-expanded="false">Possible staffing firm <span aria-hidden="true">ⓘ</span></button>' : "") +
        '</td><td data-l="Doing business as">' + (r[11] ? esc(r[11]) : "—") + '</td><td>' + evChip(s) + '</td><td data-l="H-1B">' + h1bChip(r) + '</td><td data-l="Enrollments">' + (r[2] ? r[2] + " · " + r[3] + " open" : "—") +
        '</td><td data-l="Size">' + sizeText(r[4]) + '</td><td data-l="States">' + (r[5] ? esc(r[5].replace(/,/g, ", ")) : "—") +
        '</td><td><button type="button" class="det" data-k="' + esc(r[0]) + '">Details</button></td></tr>';
    }).join("");
    $("results").innerHTML = '<div class="tablewrap"><div class="sc"><table><caption style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Employers matching ' + esc(q) + '</caption><thead><tr><th scope="col">Employer</th><th scope="col">Doing business as</th><th scope="col">E-Verify</th><th scope="col">H-1B, FY' + fy + '</th><th scope="col">Enrollments</th><th scope="col">Size</th><th scope="col">States</th><th scope="col"><span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Details</span></th></tr></thead><tbody>' + rowsHtml + "</tbody></table></div></div>" +
      (!tooMany && (n > cap || (inState && st.pagesLoaded < st.pages)) ? '<button type="button" class="more" id="more">' + (n > cap ? "Show " + Math.min(50, n - cap) + " more" : "Show more employers") + "</button>" : "");
    if ($("more")) $("more").onclick = function () { st.shown += 50; refresh(); };
  }
  async function entryFor(key) {         // the exact key's entry from the lookup shards; the host sees only a 3-character hash prefix
    var pre = await shardPrefix(key), url = ROOT + "v2/" + metaV2.shard_path + pre + ".json";
    if (!shardMem[pre]) shardMem[pre] = getJson(url).catch(function (e) { delete shardMem[pre]; throw e; });
    var shard = await shardMem[pre];
    return Object.prototype.hasOwnProperty.call(shard, key) ? shard[key] : null;
  }
  function copyLink(key, btn) {
    var url = location.href.split("#")[0] + "#e=" + encodeURIComponent(key);
    function ok() { btn.textContent = "Link copied"; setTimeout(function () { btn.textContent = "Copy link"; }, 2000); }
    function fallback() {
      var db = document.querySelector("#drawer .db"); if (!db || db.querySelector(".lnk")) return;
      var i = document.createElement("input"); i.className = "lnk"; i.readOnly = true; i.value = url; i.setAttribute("aria-label", "Link to this employer"); db.insertBefore(i, db.children[1] || null); i.focus(); i.select();
    }
    try { navigator.clipboard.writeText(url).then(ok, fallback); } catch (e) { fallback(); }
  }
  function downloadCsv() {
    var fy = idx.h1b_full_fy;
    var cell = function (v) { v = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    var lines = [["Employer", "Doing business as", "E-Verify status", "Enrollments on file", "Open enrollments", "Company size", "States", "Enrolled since", "H-1B approved FY" + fy, "Possible staffing firm", "Data as of"].map(cell).join(",")];
    st.rows.forEach(function (r) { lines.push([r[1], r[11] || "", { ok: "Enrolled", ended: "Ended", none: "Not found" }[statusOf(r)], r[2], r[3], sizeText(r[4]), r[5].replace(/,/g, " "), r[6] || "", r[7] || 0, r[9] ? "Yes" : "", idx.data_date].map(cell).join(",")); });
    var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv" }));
    a.download = (st.mode === "state" ? "employers-" + st.stateSel : "employers-" + st.q.replace(/ /g, "-")) + ".csv"; document.body.appendChild(a); a.click(); a.remove();
  }
  function hasFilter() { var f = st.filters; return !!(f.state || f.size || f.status || f.since || f.staff); }

  function closeDrawer() { var d = $("drawer"); if (d) d.remove(); $("layout").classList.remove("open"); }
  async function openDetails(key) {
    var r = st.all.filter(function (x) { return x[0] === key; })[0]; if (!r) return;
    var rowKey = key; key = r[12] || r[0];        // a "doing business as" row opens its legal employer
    st.selected = rowKey;
    document.querySelectorAll("#results tr").forEach(function (tr) { tr.classList.toggle("sel", tr.getAttribute("data-k") === rowKey); });
    closeDrawer();
    var d = document.createElement("aside"); d.className = "drawer"; d.id = "drawer"; d.setAttribute("aria-label", "Employer details");
    d.innerHTML = '<div class="dh"><span>Employer details</span><span class="dact"><button type="button" class="cp" id="cp" title="Copies a link to this employer. Nothing is sent anywhere.">Copy link</button><button type="button" id="dx" aria-label="Close details">×</button></span></div><div class="db"><p class="sm">Loading…</p></div>';
    try { history.replaceState(null, "", "#e=" + encodeURIComponent(key)); } catch (e) {}
    d.querySelector("#cp").onclick = function () { copyLink(key, this); };
    $("layout").appendChild(d); $("layout").classList.add("open"); $("dx").onclick = function () { st.selected = null; closeDrawer(); try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {} render(); };
    var ent = null;
    try { ent = await entryFor(key); }
    catch (e) { d.querySelector(".db").innerHTML = msg("Couldn’t load the details", "Check your connection and try again. This does not mean anything is missing.", '<button type="button" id="rd">Try again</button>', "err"); $("rd").onclick = function () { openDetails(key); }; return; }
    var det = { f: ent && ent.f && ent.f.length ? 1 : 0 };
    var rawRecs = ((ent && ent.r) || []).slice().sort(function (a, b) {       // open enrollments first, then newest
      var ao = !a.t || a.u ? 1 : 0, bo = !b.t || b.u ? 1 : 0;
      return bo - ao || String(b.e || "").localeCompare(String(a.e || ""));
    });
    var recs = rawRecs.slice(0, 6).map(function (x) { return [x.e || "", x.t && !x.u ? x.t : "", x.u ? 1 : 0, x.z || "", x.s || ""]; });
    var h = {}; Object.keys((ent && ent.h) || {}).forEach(function (y) { h[y] = ent.h[y][0]; });
    var s = statusOf(r), fy = idx.h1b_full_fy, part = idx.h1b_partial_fy;
    var openNoEnd = recs.filter(function (x) { return !x[1]; }).length;
    var line = s === "none" ? "No E-Verify enrollment found under this name." : s === "ok" ? (openNoEnd ? "Enrolled, no end date listed." : "Enrolled.") : "Enrollment ended.";
    var years = Object.keys(h).sort(), total = years.reduce(function (a, y) { return a + h[y]; }, 0);
    d.querySelector(".db").innerHTML =
      "<h2>" + esc(r[1]) + '</h2><div class="sm">' + (r[11] ? "Doing business as: " + esc(r[11]) + " · " : "") + "Exact name match: " + esc(key) + '</div><div class="vchipwrap"><span class="vchip" style="background:' + TONES[s][0] + ";color:" + TONES[s][1] + '">' + icon(s, 16) + STATUS_TEXT[s] + '</span></div><div class="big">' + line + "</div>" +
      '<div class="sm">' + (r[2] ? r[2] + (r[2] === 1 ? " enrollment" : " enrollments") + " on file · " : "") + "H-1B FY" + fy + ": " + (r[7] || 0) + "</div>" +
      (recs.length ? "<h3>E-Verify enrollments</h3><ul>" + recs.map(function (x) { return "<li><span>" + esc(x[0] || "?") + (x[1] ? " to " + esc(x[1]) : x[2] ? "" : "") + (x[1] ? "" : " · open") + "</span><span>" + esc((x[4] || "").replace(/,/g, ", ")) + (x[3] ? " · " + sizeText(x[3]) : "") + "</span></li>"; }).join("") + "</ul>" +
        (rawRecs.length > recs.length ? '<div class="sm">Showing the first ' + recs.length + " of " + rawRecs.length + ".</div>" : "") : "") +
      (years.length ? "<h3>H-1B petitions approved · exact name only</h3><ul>" + years.slice(-5).map(function (y) { return "<li><span>FY" + y + (+y === part ? "*" : "") + "</span><span>" + h[y] + "</span></li>"; }).join("") + '</ul><div class="sm">All years in the data: ' + total + ". *FY" + part + " is partial.</div>" : "") +
      (det.f ? '<div class="sm"><b>Possible staffing firm.</b> The name looks like a staffing or consulting company, so your work site may be a client site. Ask where you would work and who would sign your I-983.</div>' : "") +
      '<div class="sm"><b>Next step:</b> ' + (s === "none" ? "ask the employer whether they use E-Verify, and for their E-Verify company ID. If they are enrolled under another legal name, that ID settles it. Your DSO can help." : s === "ended" ? "ask whether the employer has enrolled again, and for their E-Verify company ID." : "ask the employer for their E-Verify company ID. It goes on your I-983.") + "</div>" +
      '<div class="sm">Some E-Verify enrollments cover only federal-contract work.</div>';
    d.insertAdjacentHTML("beforeend", '<div class="dfoot"><span>Data as of ' + esc(idx.data_date) + ' · <a href="https://www.e-verify.gov/e-verify-employer-search">E-Verify source</a> · <a href="https://www.uscis.gov/tools/reports-and-studies/h-1b-employer-data-hub">H-1B source</a></span><span>Unofficial. Not affiliated with DHS or USCIS. This can’t guarantee an I-983 will be accepted. Ask your DSO.</span></div>');
  }

  var pop = null, popFor = null, hoverT = null;
  function hidePop() { if (pop) { pop.remove(); pop = null; } if (popFor) { popFor.setAttribute("aria-expanded", "false"); popFor = null; } }
  function showPop(btn) {
    if (popFor === btn) return; hidePop();
    pop = document.createElement("div"); pop.className = "pop"; pop.setAttribute("role", "tooltip"); pop.id = "pop";
    pop.innerHTML = "<b>Possible staffing firm</b>The name looks like a staffing or consulting company. These firms often place people at other companies, so the place you would actually work may be a client site. Before you accept, ask where you would work, who would supervise you, and which company would sign your I-983. This is a guess from the name only, so a normal employer can be flagged and a staffing firm can be missed.";
    document.body.appendChild(pop); btn.setAttribute("aria-expanded", "true"); btn.setAttribute("aria-describedby", "pop"); popFor = btn;
    var r = btn.getBoundingClientRect(), w = pop.offsetWidth, left = Math.max(12, Math.min(window.scrollX + r.left, window.scrollX + document.documentElement.clientWidth - w - 12));
    pop.style.left = left + "px"; pop.style.top = (window.scrollY + r.bottom + 8) + "px";
    pop.addEventListener("mouseenter", function () { clearTimeout(hoverT); }); pop.addEventListener("mouseleave", function () { hoverT = setTimeout(hidePop, 200); });
  }
  document.addEventListener("mouseover", function (e) { var t = e.target.closest && e.target.closest("button.tag"); if (t) { clearTimeout(hoverT); showPop(t); } });
  document.addEventListener("mouseout", function (e) { if (e.target.closest && e.target.closest("button.tag")) hoverT = setTimeout(hidePop, 250); });
  document.addEventListener("focusin", function (e) { var t = e.target.closest && e.target.closest("button.tag"); if (t) showPop(t); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") hidePop(); var t = e.target; if ((e.key === "Enter" || e.key === " ") && t && t.classList && (t.classList.contains("st") || t.classList.contains("co"))) { e.preventDefault(); browseState(t.getAttribute("data-state")); } });
  document.addEventListener("mouseover", function (e) { var t = e.target; if (t && t.classList && t.classList.contains("st") && t.parentNode.lastChild !== t) t.parentNode.appendChild(t); });
  window.addEventListener("scroll", function () { hidePop(); }, { passive: true });
  var topBtn = $("totop");
  function syncTop() { topBtn.hidden = window.scrollY < 600 || (window.innerWidth <= 1100 && !!$("drawer")); }
  window.addEventListener("scroll", syncTop, { passive: true }); window.addEventListener("resize", syncTop);
  topBtn.onclick = function () {
    var calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
    if (window.matchMedia("(hover: hover)").matches) setTimeout(function () { $("q").focus({ preventScroll: true }); }, calm ? 0 : 450);
  };
  new MutationObserver(syncTop).observe($("layout"), { childList: true });
  $("form").addEventListener("submit", function (e) { e.preventDefault(); run(); });
  $("q").addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(run, 150); });
  document.addEventListener("click", function (e) {
    var ex = e.target.closest && e.target.closest("[data-ex]");
    if (ex) { e.preventDefault(); $("q").value = ex.getAttribute("data-ex"); run(); return; }
    var ti = e.target.closest && e.target.closest("[data-state]");
    if (ti) { browseState(ti.getAttribute("data-state")); return; }
    var tg = e.target.closest && e.target.closest("button.tag");
    if (tg) { if (popFor === tg && e.detail === 0) hidePop(); else if (popFor !== tg) showPop(tg); return; }
    if (!(e.target.closest && e.target.closest(".pop"))) hidePop();
    var b = e.target.closest && e.target.closest("button.det");
    if (b) openDetails(b.getAttribute("data-k"));
  });


  loadIndex().catch(function () {});     // warm the index; a failure is reported by the search itself
  var dl = /[#&]e=([^&]+)/.exec(location.hash);
  if (dl) { var dk = decodeURIComponent(dl[1]); $("q").value = dk; run().then(function () { openDetails(dk); }); } else run();
