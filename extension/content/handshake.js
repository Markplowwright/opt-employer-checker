// Reads employers from Handshake job pages (app.joinhandshake.com and school addresses like school.joinhandshake.com). Classic script (no imports) so it can run as a
// content script and also be loaded in Node tests. Fails quiet: if Handshake changes its page, it returns nothing.
//
// Handshake's class names are generated and change, so nothing here uses them. Stable signals used instead:
//   - list cards carry the job id:  data-hook="job-result-card | 12108960"  (the "-footer" hook is not a card)
//   - a card's first line of text is the employer, the second is the job title
//   - the job id is in the address:  /job-search/12108960  or  /jobs/12108960
//   - the detail pane / single job page: the job title is an <h1>; the employer name sits just above it,
//     and on a single job page the tab title is "<Job> | <Employer> | Handshake"
(function (root) {
  var CARD = "[data-hook^='job-result-card']";
  var CARD_HOOK = /^job-result-card \| (\d+)$/;
  var PATHS = /^\/(stu\/)?(job-search|jobs)(\/|$)/;
  var TITLE = /^(.+?)\s*\|\s*(.+?)\s*\|\s*Handshake$/;
  var NOT_EMPLOYER = /^(promoted|new|top match|featured|sponsored)$/i;

  function clean(t) { return (t || "").replace(/\s+/g, " ").trim(); }
  function applies(loc) { return !!(loc && PATHS.test(loc.pathname || "")); }
  function jobIdFrom(loc) {
    var m = /^\/(?:job-search|jobs)\/(\d+)/.exec((loc && loc.pathname) || "");
    return m ? m[1] : "";
  }

  // A text element. Our own chips are put inside the employer name element, so children that are our chips do not count.
  function isLeaf(e) {
    for (var i = 0; i < e.children.length; i++) if (!e.children[i].hasAttribute("data-opt-host")) return false;
    return true;
  }
  // The first piece of text inside el that could be an employer name (skips one-letter logo placeholders and badges).
  function firstLeaf(el) {
    var all = el.querySelectorAll("*");
    for (var i = 0; i < all.length; i++) {
      if (!isLeaf(all[i]) || all[i].hasAttribute("data-opt-host")) continue;
      var t = clean(all[i].textContent);
      if (t.length > 1 && !NOT_EMPLOYER.test(t)) return all[i];
    }
    return null;
  }

  function readCards(doc) {
    var out = [], cards = doc.querySelectorAll(CARD);
    for (var i = 0; i < cards.length; i++) {
      var m = CARD_HOOK.exec(cards[i].getAttribute("data-hook") || "");
      if (!m) continue;
      var leaf = firstLeaf(cards[i]);
      if (leaf) out.push({ el: cards[i], anchor: leaf, jobId: m[1], name: clean(leaf.textContent) });
    }
    return out;
  }

  function jobHeading(doc) {
    var main = doc.querySelector("main") || doc.body;
    var hs = main ? main.querySelectorAll("h1") : [];
    for (var i = 0; i < hs.length; i++) {
      var t = clean(hs[i].textContent);
      if (!t || /^jobs$/i.test(t)) continue;                       // the search page's own heading
      if (hs[i].closest && hs[i].closest("[role='dialog']")) continue;   // "Share this job" and similar pop-ups
      return hs[i];
    }
    return null;
  }

  // Returns { el, anchor, name } for the open job, or null.
  function readDetail(doc) {
    try {
      var h = jobHeading(doc);
      if (!h) return null;
      var title = clean(h.textContent), name = "", anchor = null;
      var tm = TITLE.exec(clean(doc.title));
      if (tm && tm[1].toLowerCase() === title.toLowerCase()) {     // the tab title belongs to this job (it can lag behind in a single-page app)
        name = tm[2];
        for (var node = h.parentElement, up = 0; node && up < 6 && !anchor; node = node.parentElement, up++) {
          var leaves = node.querySelectorAll("*");
          for (var i = 0; i < leaves.length; i++) if (isLeaf(leaves[i]) && !leaves[i].hasAttribute("data-opt-host") && clean(leaves[i].textContent) === name) { anchor = leaves[i]; break; }
        }
      }
      if (!name || !anchor) {                                       // search page: the employer block is just above the title
        var main = doc.querySelector("main") || doc.body;
        for (var n = h, k = 0; n && n !== main && k < 4; n = n.parentElement, k++) {   // never look outside the page's main area
          var sib = n.previousElementSibling, leaf = sib && firstLeaf(sib);
          if (leaf && clean(leaf.textContent) !== title) { name = name || clean(leaf.textContent); anchor = leaf; break; }
        }
      }
      if (!name) return null;
      // The chips go inside the employer name element so they sit on the same line, right after the name.
      return { el: h, anchor: anchor || h, name: name, slot: anchor ? { mode: "append", ref: anchor } : null };
    } catch (e) { return null; }
  }

  // Cards have no special place for chips: they go right after the employer name.
  function titleSlot() { return null; }
  // Handshake's card row stretches the employer name to fill the row, which pushes the chips to the far right.
  // Letting the name keep its own width (flex: 0 1 auto, so it still shrinks with "..." when it is long and never collapses to nothing) puts the chips next to it.
  // In the open job, the name sits in a narrow column; "nowrap" keeps the chips on the name's line instead of dropping below it.
  function afterPlace(target) {
    try {
      if (!target || !target.anchor || !target.anchor.style) return;
      if (target.kind === "card") target.anchor.style.flex = "0 1 auto";
      else if (target.kind === "detail" && target.slot) target.anchor.style.whiteSpace = "nowrap";
    } catch (e) { /* stay quiet */ }
  }

  var api = { applies: applies, readCards: readCards, readDetail: readDetail, jobIdFrom: jobIdFrom, titleSlot: titleSlot, afterPlace: afterPlace };
  root.OptHandshake = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
