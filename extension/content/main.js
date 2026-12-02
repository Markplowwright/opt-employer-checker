// Finds employers on the page, asks the background worker for their data, and shows chips.
// Never throws into the page: any failure just means no chips for that scan.
(function () {
  if (window.__optEmployerChecker) return;
  window.__optEmployerChecker = true;

  var results = {};       // employer name -> lookup result from the worker
  var pending = {};       // employer name -> true while a request is out
  var timer = null;
  var chips = new WeakMap(); // anchor element -> {name, ui}
  var lastCards = [];     // list cards from the last scan, to tell which card a click landed on
  var tracker = (typeof OptTracker !== "undefined" && typeof OptPosting !== "undefined") ? OptTracker.create({
    now: function () { return Date.now(); },
    cardHasTitle: function (el, title) { return OptReader.cardHasTitle(el, title); },
    find: function (text) { var ev = OptPosting.findEvidence(text); return ev.length ? ev : null; },
    log: (typeof OptDebug !== "undefined" && OptDebug.log) ? OptDebug.log : null
  }) : null;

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
      var ui = OptUI.createChips(kind === "card");
      rec = { name: null, ui: ui };
      chips.set(target.anchor, rec);
      var slot = kind === "card" && target.card ? OptReader.titleSlot(target.card, target.anchor) : null;
      if (slot && slot.mode === "append") slot.ref.appendChild(ui.host);
      else if (slot) slot.ref.insertAdjacentElement("afterend", ui.host);
      else target.anchor.insertAdjacentElement("afterend", ui.host);
    }
    var pkey = lines ? lines[0] : "";
    if (rec.name !== target.name || rec.shown !== !!results[target.name] || rec.post !== pkey) {
      rec.name = target.name; rec.post = pkey;
      var res = results[target.name];
      rec.shown = !!res;
      if (!res) { rec.ui.showBusy(); return; }
      var view = OptView.buildView(target.name, res);
      if (lines) view.posting = { lines: lines };
      rec.ui.show(view, function (btn, which) { OptUI.openPopup(view, btn, OptView.summary(view), which); });
    }
  }

  function scan() {
    timer = null;
    try {
      if (!OptReader.applies(location)) return;      // LinkedIn is a single-page app: re-check the path on every scan
      var cardList = OptReader.readCards(document);
      lastCards = cardList;
      var targets = cardList.map(function (c) { return { anchor: c.anchor, card: c.el, name: c.name, kind: "card", rec: c }; });
      var d = OptReader.readDetail(document, location);
      var open = { lines: undefined, wait: false };
      if (tracker) {
        try {
          open = tracker.update({ id: OptReader.jobIdFrom(location), title: OptReader.titleJob(document), cards: cardList, detail: d,
            paneSig: function () { return d ? OptReader.paneSig(d.el, cardList.map(function (c) { return c.el; }), OptReader.titleJob(document)) : ""; },
            paneHasTitle: function (title) { return !!d && OptReader.paneHasTitle(d.el, cardList.map(function (c) { return c.el; }), title); },
            getText: function () { var ds = OptReader.readDescription(document, location); return ds ? ds.text : ""; } });
        } catch (e2) { open = { lines: undefined, wait: false }; }
      }
      if (d) targets.push({ anchor: d.anchor, name: d.name, kind: "detail", lines: open.lines || null });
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
    try { if (tracker) tracker.click(lastCards, e.target, OptReader.jobIdFrom(location)); } catch (err) { /* stay quiet */ }
    schedule();
  }, true);
  function schedule() { if (!timer) timer = setTimeout(scan, 400); }
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  schedule();
})();
