// Finds employers on the page, asks the background worker for their data, and shows chips.
// Never throws into the page: any failure just means no chips for that scan.
(function () {
  if (window.__optEmployerChecker) return;
  // One reader per site: Handshake's when the page is Handshake (it is only injected there), LinkedIn's otherwise.
  var R = (typeof OptHandshake !== "undefined" && /(^|\.)joinhandshake\.com$/.test(location.hostname)) ? OptHandshake : (typeof OptReader !== "undefined" ? OptReader : null);
  if (!R) return;
  window.__optEmployerChecker = true;

  var results = {};       // employer name -> lookup result from the worker
  var pending = {};       // employer name -> true while a request is out
  var timer = null;
  var chips = new WeakMap(); // anchor element -> {name, ui}
  var lastCards = [];     // list cards from the last scan, to tell which card a click landed on
  var tracker = (typeof OptTracker !== "undefined" && typeof OptPosting !== "undefined") ? OptTracker.create({
    now: function () { return Date.now(); },
    cardHasTitle: function (el, title) { return R.cardHasTitle(el, title); },
    find: function (text) { var ev = OptPosting.findEvidence(text); return ev.length ? ev : null; },
    log: (typeof OptDebug !== "undefined" && OptDebug.log) ? OptDebug.log : null
  }) : null;

  // "What's new" state, kept in chrome.storage.local so every tab agrees: { notice: "show" | "dismissed" | "done", seen, pulsed }.
  // The background worker sets notice:"show" after an update from an older version and "done" once Handshake is turned on.
  var KEY = "opt105", st = null, pulsedThisPage = false;
  function store() { try { return chrome.storage && chrome.storage.local; } catch (e) { return null; } }
  function save(patch) {
    st = Object.assign({}, st || {}, patch);
    var s = store();
    if (s) try { var o = {}; o[KEY] = st; s.set(o); } catch (e) { /* stay quiet */ }
  }
  (function loadState() {
    var s = store();
    if (!s) return;
    try {
      s.get(KEY, function (o) { st = (o && o[KEY]) || {}; schedule(); });
      if (chrome.storage.onChanged) chrome.storage.onChanged.addListener(function (ch, area) { if (area === "local" && ch[KEY]) { st = ch[KEY].newValue || {}; schedule(); } });
    } catch (e) { /* stay quiet */ }
  })();
  function noticeOn() { return !!st && st.notice === "show"; }
  function openNotice() {
    if (!noticeOn()) return null;
    return {
      label: st.fresh ? "Handshake support" : "New: Handshake support",
      onTurnOn: function () { try { chrome.runtime.sendMessage({ type: "openWhatsNew" }); } catch (e) { /* stay quiet */ } },
      onDismiss: function () { save({ notice: "dismissed" }); }
    };
  }

  function ask(names) {
    return new Promise(function (resolve) {
      try {
        chrome.runtime.sendMessage({ type: "lookup", names: names }, function (resp) {
          if (chrome.runtime.lastError || !resp) { resolve(null); return; }
          resolve(resp.results || null);
        });
      } catch (e) { resolve(null); }
    });
  }

  function place(target, kind, lines) {
    var rec = chips.get(target.anchor);
    if (!rec || !rec.ui.host.isConnected) {
      var ui = OptUI.createChips(kind === "card", kind === "detail" && !!target.slot);
      rec = { name: null, ui: ui };
      chips.set(target.anchor, rec);
      var slot = kind === "card" && target.card ? R.titleSlot(target.card, target.anchor) : (kind === "detail" && target.slot ? target.slot : null);
      if (slot && slot.mode === "append") slot.ref.appendChild(ui.host);
      else if (slot) slot.ref.insertAdjacentElement("afterend", ui.host);
      else target.anchor.insertAdjacentElement("afterend", ui.host);
    }
    if (R.afterPlace) R.afterPlace(target);
    var pkey = lines ? lines[0] : "";
    if (rec.name !== target.name || rec.shown !== !!results[target.name] || rec.post !== pkey) {
      rec.name = target.name; rec.post = pkey;
      var res = results[target.name];
      rec.shown = !!res;
      if (!res) { rec.ui.showBusy(); return; }
      var view = OptView.buildView(target.name, res);
      if (lines) view.posting = { lines: lines };
      rec.ui.show(view, function (btn, which) {
        if (noticeOn() && !st.seen) save({ seen: true });   // opening the panel stops the pulse and the dot
        OptUI.openPopup(view, btn, OptView.summary(view), which, openNotice());
      });
    }
    if (target.kind === "detail" && rec.shown) {            // the bigger chip: pulse once after an update, then a steady dot
      var mode = noticeOn() && !st.seen ? ((st.pulsed || pulsedThisPage) ? "dot" : "pulse") : null;
      if (mode === "pulse") { pulsedThisPage = true; save({ pulsed: true }); }
      rec.ui.flag(mode);
    }
  }

  function scan() {
    timer = null;
    try {
      if (!R.applies(location)) return;      // LinkedIn is a single-page app: re-check the path on every scan
      var cardList = R.readCards(document);
      lastCards = cardList;
      var targets = cardList.map(function (c) { return { anchor: c.anchor, card: c.el, name: c.name, kind: "card", rec: c }; });
      var d = R.readDetail(document, location);
      var cardEls = cardList.map(function (c) { return c.el; });
      var open = { lines: undefined, wait: false };
      if (tracker) {
        try {
          open = tracker.update({ id: R.jobIdFrom(location), title: R.titleJob(document, location, cardEls), cards: cardList, detail: d,
            paneSig: function () { return d ? R.paneSig(d.el, cardList.map(function (c) { return c.el; }), R.titleJob(document, location, cardEls)) : ""; },
            paneHasTitle: function (title) { return !!d && R.paneHasTitle(d.el, cardList.map(function (c) { return c.el; }), title); },
            getText: function () { var ds = R.readDescription(document, location); return ds ? ds.text : ""; } });
        } catch (e2) { open = { lines: undefined, wait: false }; }
      }
      if (d) targets.push({ anchor: d.anchor, name: d.name, kind: "detail", lines: open.lines || null, slot: d.slot || null });
      if (open.wait) setTimeout(schedule, 500);      // the page may be mid-update with nothing left to trigger a scan
      if (!targets.length) return;
      var need = [];
      targets.forEach(function (t) { if (!results[t.name] && !pending[t.name] && need.indexOf(t.name) < 0) need.push(t.name); });
      targets.forEach(function (t) { place(t, t.kind, t.kind === "detail" ? t.lines : (tracker ? tracker.cardLines(t.rec.el) : null)); });
      if (!need.length) return;
      need.forEach(function (n) { pending[n] = true; });
      ask(need).then(function (res) {
        need.forEach(function (n) { delete pending[n]; });
        if (res) need.forEach(function (n) { if (res[n]) results[n] = res[n]; });
        else need.forEach(function (n) { results[n] = { error: "worker unavailable", key: "" }; setTimeout(function () { delete results[n]; }, 15000); });
        scan();
      });
    } catch (e) { /* stay quiet */ }
  }

  document.addEventListener("click", function (e) {
    try { if (tracker) tracker.click(lastCards, e.target, R.jobIdFrom(location)); } catch (err) { /* stay quiet */ }
    schedule();
  }, true);
  function schedule() { if (!timer) timer = setTimeout(scan, 400); }
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  schedule();
})();
