// Decides which list card shows the job that is open, and what the finder said about that job.
// Classic script (no imports); the page, the clock and the readers are passed in, so tests can drive it with fake time.
//
// Why this exists: LinkedIn's list cards carry no job id, and when a job is opened the page address, the tab title and the
// description text each update at a slightly different moment. So nothing here trusts one signal. A result is used only when
// the signals agree, and when they do not (yet) the answer is "not ready": the card keeps its normal chips and the next scan
// tries again. A missing orange chip is fine; an orange chip on the wrong job is not.
//
// The rules:
//   1. The job id comes from the page address. The card comes from the click (read at click time, because LinkedIn redraws a
//      card as soon as it is selected). With no click (page load, keyboard), a card is used only if it is the single card
//      showing that job title and employer.
//   2. The description is accepted only when it is not the previous job's text left on the page, and, right after a click,
//      only when the tab title names the job on the card that was clicked.
//   3. Text identical to the previous job's is accepted only after a short wait AND when the detail pane's own header shows
//      the new job's title and its header text has changed (a repost really can have the same text; a pane that has not
//      redrawn yet still shows the old job's header).
(function (root) {
  var SETTLE = 600;       // ms the previous job's text may stay on the page before it is taken as this job's (identical repost)
  var CLICK_TTL = 5000;   // ms a click stays the explanation for a job change
  var RECLICK = 2000;     // ms after clicking with the page still on the same job before the click is taken as "this card shows it" (longer than the slowest address update seen in the timing tests)
  var WAIT_MAX = 8000;    // ms after a job opens during which the caller is asked to keep re-checking

  function create(env) {
    var now = env.now, hasTitle = env.cardHasTitle, find = env.find, log = env.log || function () {};
    var cur = null;               // {id, since, prevText}: the job that is open now
    var lastText = "";            // description text last accepted (the previous job's, when a new job opens)
    var lastSig = "";             // the detail header's text when that description was accepted
    var recs = {};                // job id -> {el, idx, n, title, lines, final}
    var byEl = new WeakMap();     // card element -> rec
    var clicked = null;           // {el, idx, n, fromId, at}
    var found = { text: null, lines: null };
    var seenStep = {};

    function step(id, text) { var k = id + "|" + text; if (!seenStep[k]) { seenStep[k] = 1; log("job " + id + ": " + text); } }   // each distinct line once per job
    function lookup(text) { if (found.text !== text) found = { text: text, lines: find(text) }; return found.lines; }
    function cardObj(cards, el, idx, n) {          // the current card object for a remembered card: by element, else by position
      for (var i = 0; i < cards.length; i++) if (cards[i].el === el) return { c: cards[i], i: i };
      if (cards.length === n && idx >= 0 && cards[idx]) return { c: cards[idx], i: idx };
      return null;
    }

    function click(cards, target, fromId) {
      try {
        var idx = -1;
        for (var i = 0; i < cards.length; i++) if (cards[i].el.contains(target)) { idx = i; break; }
        clicked = idx < 0 ? null : { el: cards[idx].el, idx: idx, n: cards.length, fromId: fromId || "", at: now() };
        log("click: " + (clicked ? "card #" + idx + " of " + cards.length + " (page had job " + (fromId || "none") + ")" : "not on a list card"));
      } catch (e) { clicked = null; }
    }

    // snap: { id, title, getText(), paneHasTitle(title), paneSig(), cards:[{el,name}], detail:{name}|null }.
    // Returns { lines, wait }. lines is for the detail chip and comes only from the text the pane shows right now, so it can
    // never disagree with what is on screen: an array (flagged), null (nothing found) or undefined (no description yet).
    // Tying a result to a list card is the part that needs the signals to agree; that happens in bind().
    function update(snap) {
      var t = now(), id = snap.id;
      if (!snap.detail || !id) { cur = null; return { lines: undefined, wait: false }; }
      if (!cur || cur.id !== id) {
        if (cur && recs[cur.id]) recs[cur.id].final = true;       // leaving a job: what it showed is settled
        cur = { id: id, since: t, prevText: lastText };
        step(id, "opened");
      }
      var text = snap.getText();
      var lines = text ? lookup(text) : undefined;
      var rec = recs[id];
      var done = function (ready) {
        var bound = rec ? (rec.title === snap.title ? bind(snap, rec, t) : false) : false;   // the tab title must be this job's before its card is looked for
        var reclickSoon = !!(clicked && clicked.fromId === id && t - clicked.at < RECLICK);   // clicked the open job again: look once more after a moment
        return { lines: lines, wait: ((!ready || !bound) && t - cur.since < WAIT_MAX) || reclickSoon };
      };
      if (rec && rec.final) return done(true);                    // a job read earlier: its card is found again, nothing re-checked

      var pending = !!(clicked && clicked.fromId !== id && t - clicked.at <= CLICK_TTL);
      var clickedNow = pending ? cardObj(snap.cards, clicked.el, clicked.idx, clicked.n) : null;
      var why = "";
      if (!text) why = "no description on the page yet";
      else if (rec && rec.title !== snap.title) why = "tab title changed before the page address did";
      else if (rec && rec.sig !== snap.paneSig()) why = "the job header changed before the page address did";
      else {
        // 1. the signals must agree on which job this is
        if (clickedNow) { if (!hasTitle(clickedNow.c.el, snap.title)) why = "tab title does not match the clicked card yet"; }
        else if (!snap.paneHasTitle(snap.title)) why = "the job header does not show the tab's job title yet";
        // 2. the text must be this job's, not the previous job's left on the page
        if (!why && text === cur.prevText) {
          if (t - cur.since < SETTLE) why = "description is still the previous job's";
          else if (!snap.paneSig() || snap.paneSig() === lastSig) why = "description unchanged and the job header has not changed either";
        }
      }
      if (why) { step(id, "waiting: " + why); return done(false); }

      if (!rec) rec = recs[id] = { el: null, idx: -1, n: 0, title: snap.title, sig: snap.paneSig(), lines: undefined, final: false };
      rec.lines = lines;
      lastText = text; lastSig = snap.paneSig();
      step(id, "ready: " + (lines ? "flagged" : "nothing found"));
      return done(true);
    }

    // Tie the job's record to its list card.
    function bind(snap, rec, t) {
      var id = snap.id, name = snap.detail.name.toLowerCase();
      var cand = snap.cards.filter(function (c) { return c.name.toLowerCase() === name && hasTitle(c.el, snap.title); });
      var has = function (el) { return cand.filter(function (c) { return c.el === el; })[0] || null; };
      var fresh = !!(clicked && t - clicked.at <= CLICK_TTL);
      var pending = fresh && clicked.fromId !== id;                // a click that is the reason the page changed to this job
      var again = fresh && clicked.fromId === id && t - clicked.at >= RECLICK;   // the open job's own card was clicked and the page did not change
      var pick = null, oldEl = rec.el;
      if (again) { var ca = cardObj(snap.cards, clicked.el, clicked.idx, clicked.n); pick = ca && has(ca.c.el); if (pick && pick.el === rec.el) return true; }
      if (!pick && rec.el && has(rec.el)) return true;            // still the same card
      if (!pick) {
        if (pending) {
          var co = cardObj(snap.cards, clicked.el, clicked.idx, clicked.n);
          pick = co && has(co.c.el);
        } else if (rec.idx < 0) {
          if (cand.length === 1) pick = cand[0];                  // never tied yet, no click: only when it is the single card with this title
        } else {
          // Already tied to a card once. It moves only with a click (above). Without one it may follow a redraw
          // (same position), or, when its old card is gone from the list altogether, take the single card left.
          var there = !!(rec.el && snap.cards.some(function (c) { return c.el === rec.el; }));
          if (snap.cards.length === rec.n && snap.cards[rec.idx]) pick = has(snap.cards[rec.idx].el);
          if (!pick && !there && cand.length === 1) pick = cand[0];
        }
      }
      if (!pick) { step(id, "waiting: no single card to tie it to (" + cand.length + " match the title)"); return false; }   // an earlier tie is kept: cardLines still checks the card shows this title
      rec.el = pick.el; rec.idx = snap.cards.indexOf(pick); rec.n = snap.cards.length; rec.title = snap.title;
      byEl.set(pick.el, rec);
      step(id, (oldEl ? "re-bound" : "bound") + " to card #" + rec.idx);
      return true;
    }

    // Lines to show on a list card, or null.
    function cardLines(el) {
      var rec = byEl.get(el);
      if (!rec || rec.el !== el || !rec.lines || !hasTitle(el, rec.title)) return null;   // LinkedIn reuses card elements: trust it only while it still shows this title
      return rec.lines;
    }

    return { click: click, update: update, cardLines: cardLines };
  }

  var api = { create: create, SETTLE: SETTLE };
  root.OptTracker = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
