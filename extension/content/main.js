// Finds employers on the page, asks the background worker for their data, and shows chips.
// Never throws into the page: any failure just means no chips for that scan.
(function () {
  if (window.__optEmployerChecker) return;
  window.__optEmployerChecker = true;

  var results = {};       // employer name -> lookup result from the worker
  var pending = {};       // employer name -> true while a request is out
  var timer = null;
  var chips = new WeakMap(); // anchor element -> {name, ui}
  var posted = {};        // job id -> lines the finder quoted from that job's description (null = nothing found)
  var lastDesc = { id: "", text: "" };
  var cardMemo = new WeakMap();   // list card element -> {title, lines} (the newer layout has no job id on its cards, so cards are matched by job title)
  var lastCards = [];             // list cards from the last scan, to tell which card a click landed on
  var clicked = null;             // the list card the person last clicked: {el, idx, n, fromId}, read at click time (LinkedIn redraws the card afterwards)
  var boundTo = {};               // job id -> the list card that shows it (when two cards show the same title, the clicked one)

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

  // Quoted lines for the job that is open, null when its description was read and nothing was found,
  // undefined when there is no description on the page yet. Only the opened job has a description on the page.
  function openJobPosting() {
    if (typeof OptPosting === "undefined") return undefined;
    try {
      // A job already read this visit is answered from memory: no page walking on the many scans LinkedIn triggers.
      var seen = OptReader.jobIdFrom(location);
      if (seen && Object.prototype.hasOwnProperty.call(posted, seen)) return posted[seen];
      var ds = OptReader.readDescription(document, location);
      if (!ds) return undefined;
      // LinkedIn redraws the description a moment after the job changes: the same text under a new job id is the old job's.
      if (ds.jobId && ds.jobId !== lastDesc.id && ds.text === lastDesc.text) return posted[ds.jobId] || null;
      lastDesc = { id: ds.jobId, text: ds.text };
      var ev = OptPosting.findEvidence(ds.text), lines = ev.length ? ev : null;
      if (ds.jobId) posted[ds.jobId] = lines;
      return lines;
    } catch (e) { return undefined; }
  }
  // Remember the open job's result on the list card that shows it: the card with the same job title and employer;
  // when several cards show the same title, the one the person just clicked.
  function bindOpenCard(cards, detail, lines) {
    var title = OptReader.titleJob(document);
    if (!title || !detail) return;
    var id = OptReader.jobIdFrom(location);
    var same = cards.filter(function (c) { return c.name.toLowerCase() === detail.name.toLowerCase() && OptReader.cardHasTitle(c.el, title); });
    function inSame(el) { return same.filter(function (c) { return c.el === el; })[0] || null; }
    var pick = null;
    if (same.length === 1) pick = same[0];
    else if (same.length > 1) {
      // Several cards show this title (LinkedIn lists reposts separately). Never guess: use the card already tied to this job,
      // or the card the person clicked to open it (found by element, or by position if LinkedIn redrew it). Otherwise show nothing.
      if (id && boundTo[id]) pick = inSame(boundTo[id]);
      if (!pick && clicked && id && clicked.fromId !== id) {
        pick = inSame(clicked.el);
        if (!pick && cards.length === clicked.n && cards[clicked.idx]) pick = inSame(cards[clicked.idx].el);
      }
    }
    if (pick) { cardMemo.set(pick.el, { title: title, lines: lines }); if (id) boundTo[id] = pick.el; }
  }
  function cardPosting(c) {
    var rec = c.el && cardMemo.get(c.el);
    if (rec && OptReader.cardHasTitle(c.el, rec.title)) return rec.lines;   // LinkedIn reuses card elements: only trust it while it still shows that title
    var m = /(\d+)$/.exec(c.jobId || "");
    return (m && posted[m[1]]) || null;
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
      var targets = cardList.map(function (c) { return { anchor: c.anchor, card: c.el, name: c.name, kind: "card", jobId: c.jobId, rec: c }; });
      var d = OptReader.readDetail(document, location);
      var openLines = d ? openJobPosting() : undefined;
      if (d && openLines !== undefined) bindOpenCard(cardList, d, openLines);
      if (d) targets.push({ anchor: d.anchor, name: d.name, kind: "detail", lines: openLines || null });
      if (!targets.length) return;
      var need = [];
      targets.forEach(function (t) { if (!results[t.name] && !pending[t.name] && need.indexOf(t.name) < 0) need.push(t.name); });
      targets.forEach(function (t) { place(t, t.kind, t.kind === "detail" ? t.lines : cardPosting(t.rec)); });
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
    try {
      var idx = -1;
      for (var i = 0; i < lastCards.length; i++) if (lastCards[i].el.contains(e.target)) { idx = i; break; }
      clicked = idx < 0 ? null : { el: lastCards[idx].el, idx: idx, n: lastCards.length, fromId: OptReader.jobIdFrom(location) };
    } catch (err) { clicked = null; }
    schedule();
  }, true);
  function schedule() { if (!timer) timer = setTimeout(scan, 400); }
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  schedule();
})();
