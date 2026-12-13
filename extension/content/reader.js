// Reads employer names from LinkedIn job pages. Classic script (no imports) so it can run as a content script
// and also be loaded in Node tests. Fails quiet: if LinkedIn changes its page, it returns nothing.
//
// LinkedIn runs more than one page layout at once (and changes them), so nothing here depends on one layout.
// Several independent readers are tried; each uses a stable signal instead of hashed class names:
//   1. classic list cards      (readable artdeco names + data-job-id)
//   2. location-line cards     (newer layout: a card is the block around ONE location line + a logo or job link)
//   3. title-confirmed employer for the detail pane / single job page ("<job> | <Employer> | LinkedIn")
//   3b. when the tab title is only "Jobs | LinkedIn" (the newer search layout), the open job's own header: the job title is a
//      link to /jobs/view/<the id in the page address> and the employer link sits above it
//   4. company page jobs tab   ("<Employer>: Jobs | LinkedIn")
// tests/fixtures hold a compact copy of each page type; if LinkedIn changes one, its test fails.
(function (root) {
  var CARD = "li[data-occludable-job-id] .job-card-container[data-job-id]";
  var CARD_COMPANY = ".artdeco-entity-lockup__subtitle";
  var DETAIL_COMPANY = ".job-details-jobs-unified-top-card__company-name";
  var JOB_LINK = "a[href*='currentJobId='], a[href*='/jobs/view/']";
  var LOCATION = /\((on-site|remote|hybrid)\)|, [A-Z]{2}\b|metropolitan area|united states$|\b(area|region)$/i;   // also "Greater Richmond Region", "San Francisco Bay Area"
  var DOT = /^(.+?)\s+[·•]\s+(.+)$/;          // "Employer · Location" on one line (job tracker)
  var NOT_EMPLOYER = /^(premium|promoted|viewed|saved|applied|new|easy apply|actively reviewing applicants)$/i;
  var MAX_LINES = 12;                                   // a job card is short; the sidebar profile card + footer is not
  var PATHS = /^\/(jobs(\/|$)|jobs-tracker|my-items\/|company\/[^/]+\/jobs)/;

  function clean(t) { return (t || "").replace(/\s+/g, " ").trim(); }
  // LinkedIn's tracker shows some posters as "Equinox-SMART_RECRUITERS"; drop that ATS suffix.
  function tidy(name) { return clean(name).replace(/-[A-Z0-9]+_[A-Z0-9_]+$/, ""); }
  function applies(loc) { return !!(loc && PATHS.test(loc.pathname || "")); }

  // ---- 1. classic cards
  function companyFromClassic(card) {
    var sub = card.querySelector(CARD_COMPANY);
    var name = clean(sub && sub.textContent);
    if (!name) {                                    // fallback: the logo's alt text, "<Company> logo"
      var img = card.querySelector("img[alt$=' logo']");
      if (img) name = clean(img.getAttribute("alt").replace(/ logo$/, ""));
    }
    return name;
  }
  function readClassic(doc) {
    var out = [], cards = doc.querySelectorAll(CARD);
    for (var i = 0; i < cards.length; i++) {
      var name = companyFromClassic(cards[i]);
      if (name) out.push({ el: cards[i], anchor: cards[i].querySelector(CARD_COMPANY) || cards[i], jobId: cards[i].getAttribute("data-job-id"), name: name });
    }
    return out;
  }

  // ---- 2. location-line cards (newer layouts, job tracker)
  function leafPs(el) {
    var all = el.querySelectorAll("p"), out = [];
    for (var i = 0; i < all.length; i++) if (all[i].children.length === 0 && clean(all[i].textContent)) out.push(all[i]);
    return out;
  }
  function isLoc(p) { return LOCATION.test(clean(p.textContent)); }
  function isBullet(p) { return /^[\u00b7\u2022|\-]+$/.test(clean(p.textContent)); }   // "•" separators between card fields
  function countLines(lines) { var n = 0; for (var i = 0; i < lines.length; i++) if (!isBullet(lines[i])) n++; return n; }
  function dotEmployer(p) { var m = DOT.exec(clean(p.textContent)); return m && LOCATION.test(m[2]) ? tidy(m[1]) : ""; }

  function employerIn(lines) {
    var j, n;
    for (j = 0; j < lines.length; j++) { n = dotEmployer(lines[j]); if (n) return { anchor: lines[j], name: n }; }
    for (j = 0; j < lines.length; j++) if (!isLoc(lines[j]) && !isBullet(lines[j]) && !NOT_EMPLOYER.test(clean(lines[j].textContent))) return { anchor: lines[j], name: tidy(lines[j].textContent) };
    return null;
  }
  // The job id behind a list card, from whichever signal the layout has: data attributes, the componentkey, or the card's own job link.
  function cardJobId(card) {
    try {
      for (var el = card, up = 0; el && up < 4; el = el.parentElement, up++) {
        var v = (el.getAttribute && (el.getAttribute("data-job-id") || el.getAttribute("data-occludable-job-id") || el.getAttribute("componentkey"))) || "";
        var m = /(\d{6,})\s*$/.exec(v);
        if (m) return m[1];
      }
      var a = card.querySelector(JOB_LINK), h = (a && a.getAttribute("href")) || "";
      var m2 = /currentJobId=(\d+)/.exec(h) || /\/jobs\/view\/(?:[^/?]*-)?(\d+)/.exec(h);
      return m2 ? m2[1] : "";
    } catch (e) { return ""; }
  }
  function readByLocation(doc) {
    var out = [], seen = [], ps = leafPs(doc);
    for (var i = 0; i < ps.length; i++) {
      if (!isLoc(ps[i])) continue;
      var el = ps[i], card = null, lines = null;
      for (var up = 0; up < 14 && el.parentElement; up++) {
        var par = el.parentElement, pl = leafPs(par), locs = 0;
        for (var k = 0; k < pl.length; k++) if (isLoc(pl[k])) locs++;
        if (locs > 1) break;                          // grew past one card
        el = par; lines = pl;
        if (pl.length >= 2 || (pl.length === 1 && dotEmployer(pl[0]))) card = el;
      }
      if (!card || seen.indexOf(card) >= 0 || countLines(lines) > MAX_LINES) continue;
      // a real card has a logo or a job link; the page header and detail pane do not (or have headings / company links)
      if (!card.querySelector("img, figure, " + JOB_LINK)) continue;
      if (card.querySelector("h1, h2, h3, a[href*='/company/']")) continue;
      var emp = employerIn(lines);
      if (!emp || !emp.name) continue;
      seen.push(card);
      out.push({ el: card, anchor: emp.anchor, jobId: cardJobId(card), name: emp.name });
    }
    return out;
  }

  // ---- all list cards: every reader, deduped by anchor element
  function readCards(doc) {
    var all = readClassic(doc).concat(readByLocation(doc)), out = [], anchors = [];
    for (var i = 0; i < all.length; i++) {
      if (anchors.indexOf(all[i].anchor) >= 0) continue;
      anchors.push(all[i].anchor);
      out.push(all[i]);
    }
    return out;
  }

  // ---- 3. detail pane / single job page, confirmed by the page title
  function titleEmployer(doc) {
    var m = /^.+\|\s*([^|]+?)\s*\|\s*LinkedIn$/.exec(clean(doc.title));
    return m ? m[1] : "";
  }
  // The job title from the page title ("<job> | <Employer> | LinkedIn"), with LinkedIn's "(3) " unread-count prefix removed.
  // When the tab title does not name the job (the newer search layout says only "Jobs | LinkedIn"), the page's own job header
  // is used instead, if the caller passes the page address (and the list card elements, so a card's link is never taken).
  function titleJob(doc, loc, cardEls) {
    var m = /^(.+?)\s*\|\s*[^|]+?\s*\|\s*LinkedIn$/.exec(clean(doc.title).replace(/^\(\d+\)\s*/, ""));
    if (m) return m[1];
    var ph = loc ? paneHeader(doc, loc, cardEls || []) : null;
    return ph ? ph.title : "";
  }
  // ---- 3b. the open job's header, read from the page (no tab title to go by)
  // The job title in the header is a link to /jobs/view/<id>, with the SAME id as the page address, so it is that job's header and
  // nothing else (a pane still showing the previous job has another id and gives nothing). The employer link is the first real
  // company link above it in the same header block. Links inside list cards are never used.
  var APPLY_TEXT = /^(apply|apply now|easy apply|continue|continue to apply|reapply|save|saved)$/i;
  var NOT_EMPLOYER_LINK = /\/company\/[^/?#]+\/(insights|admin|posts|about|people|jobs|events|videos)(\/|\?|#|$)/i;
  function inAny(el, els) { for (var i = 0; i < els.length; i++) if (els[i] === el || els[i].contains(el)) return true; return false; }
  function paneHeader(doc, loc, cardEls) {
    try {
      var id = jobIdFrom(loc);
      if (!id) return null;
      var ls = doc.querySelectorAll("a[href*='/jobs/view/" + id + "']");
      for (var i = 0; i < ls.length; i++) {
        var a = ls[i], title = clean(a.textContent);
        if (!title || title.length > 150 || APPLY_TEXT.test(title) || inAny(a, cardEls) || (a.closest && a.closest("button"))) continue;
        for (var el = a.parentElement, up = 0; el && up < 8; el = el.parentElement, up++) {
          var grew = false;
          for (var k = 0; k < cardEls.length; k++) if (el.contains(cardEls[k])) grew = true;
          if (grew) break;                                                 // reached the list: this is not the header any more
          // querySelectorAll lists the links in page order, so everything before the job-title link comes above it
          var cl = el.querySelectorAll("a[href*='/company/'], a[href*='/jobs/view/" + id + "']");
          for (var j = 0; j < cl.length && cl[j] !== a; j++) {
            if (cl[j].getAttribute("href").indexOf("/company/") < 0) continue;
            var t = clean(cl[j].textContent);
            if (!t || t.length > 80 || NOT_EMPLOYER_LINK.test(cl[j].getAttribute("href") || "")) continue;
            if (inAny(cl[j], cardEls)) continue;
            return { title: title, employer: t, el: cl[j] };
          }
        }
      }
    } catch (e) { /* fall through */ }
    return null;
  }
  // Does this list card show exactly this job title on a line of its own? (cards carry no job id in the newer layout)
  function cardHasTitle(card, title) {
    try {
      var want = clean(title).toLowerCase();
      if (!want || !card) return false;
      var all = card.querySelectorAll("*");
      for (var i = 0; i < all.length; i++) {
        if (all[i].children.length) continue;
        var t = clean(all[i].textContent).toLowerCase();
        // the title line, alone or followed by LinkedIn's extra words ("Title, Verified job", "Title with verification")
        if (t === want || (t.indexOf(want) === 0 && !/[a-z0-9]/.test(t.charAt(want.length)))) return true;
      }
    } catch (e) { /* fall through */ }
    return false;
  }
  // Does the detail pane's own header (the block around the employer link, below the list) show this job title?
  // Used to confirm that a description left unchanged really belongs to the new job. Stops before it reaches the list cards.
  function paneHasTitle(detailEl, cardEls, title) {
    try {
      for (var a = detailEl, up = 0; a && up < 8; a = a.parentElement, up++) {
        for (var i = 0; i < cardEls.length; i++) if (a.contains(cardEls[i])) return false;
        if (cardHasTitle(a, title)) return true;
      }
    } catch (e) { /* fall through */ }
    return false;
  }
  // The detail pane's header text (title, employer, place, applicant count...): changes when the pane shows another job.
  function paneSig(detailEl, cardEls, title) {
    try {
      for (var a = detailEl, up = 0; a && up < 8; a = a.parentElement, up++) {
        for (var i = 0; i < cardEls.length; i++) if (a.contains(cardEls[i])) return "";
        if (cardHasTitle(a, title)) return blockText(a).slice(0, 600);
      }
    } catch (e) { /* fall through */ }
    return "";
  }
  function getLoc(doc, loc) { return loc || doc.location || (doc.defaultView && doc.defaultView.location) || null; }

  function readDetail(doc, loc) {
    var el = doc.querySelector(DETAIL_COMPANY), name = clean(el && el.textContent);
    if (name) return { el: el, anchor: el.parentElement || el, name: name };      // classic detail pane

    loc = getLoc(doc, loc);
    var path = (loc && loc.pathname) || "", search = (loc && loc.search) || "";

    var cm = /^(.+?):\s*Jobs\s*\|\s*LinkedIn$/.exec(clean(doc.title));             // company page, Jobs tab
    if (cm && /^\/company\/[^/]+\/jobs/.test(path)) {
      var h = doc.querySelector("h1");
      return h ? { el: h, anchor: h, name: clean(cm[1]) } : null;
    }

    if (!/\/jobs\/view\//.test(path) && !/currentJobId=/.test(search)) return null; // no selected job on this page
    var want = titleEmployer(doc);
    if (!want) {                                                                   // newer search layout: tab title is only "Jobs | LinkedIn"
      var ph = paneHeader(doc, loc, readCards(doc).map(function (c) { return c.el; }));
      return ph ? { el: ph.el, anchor: ph.el.parentElement || ph.el, name: ph.employer } : null;
    }
    var cards = readByLocation(doc), ls = doc.querySelectorAll("a[href*='/company/']");
    for (var i = 0; i < ls.length; i++) {
      var t = clean(ls[i].textContent);
      if (!t || t.toLowerCase() !== want.toLowerCase()) continue;                 // the title confirms which link is the employer
      var inCard = false;
      for (var c = 0; c < cards.length; c++) if (cards[c].el.contains(ls[i])) inCard = true;
      if (!inCard) return { el: ls[i], anchor: ls[i].parentElement || ls[i], name: t };
    }
    return null;
  }

  // Where to put small chips on a list card: on the job title line. The title block is the nearest non-empty
  // element before the employer line. If it is (inside) a link, chips go after the link, never inside it.
  function titleSlot(card, anchor) {
    var el = anchor;
    while (el && el !== card) {
      var sib = el.previousElementSibling;
      while (sib && !clean(sib.textContent)) sib = sib.previousElementSibling;
      if (sib) {
        var a = sib.tagName === "A" ? sib : sib.closest && sib.closest("a");
        // a link that only wraps the title: chips go after it. A link that wraps the whole card (it contains the
        // employer line too, as on Jobs home) is not a safe place: use the title's text block inside it instead.
        if (a && card.contains(a) && !a.contains(anchor)) return { ref: a, mode: "after" };
        // LinkedIn wraps the title in layout-only divs (display: contents). Chips must go inside the title's own
        // text block (<p> or heading) to share its line; checked on the live search page.
        var inner = sib.querySelector && sib.querySelector("p, h1, h2, h3, h4");
        return { ref: inner || sib, mode: "append" };
      }
      el = el.parentElement;
    }
    return null;
  }

  // ---- the job description text, for the posting finder ----
  // Only the job the person has open has its description on the page, so this reads the opened job only.
  // Two ways, both quiet on failure: the classic description box, or the "About the job" heading and the
  // smallest block around it that holds real text (the newer layout has no stable id or class for it).
  var BLOCK = /^(P|DIV|LI|UL|OL|H[1-6]|SECTION|ARTICLE|TR|BR|TABLE|DL|DT|DD)$/;
  var SKIP_TAG = /^(SCRIPT|STYLE|SVG|NOSCRIPT|BUTTON)$/;
  var DESC_HEAD = /^about the job$/i;
  var STOP_LINE = /^(about the company|about the hiring team|meet the hiring team|set alert for similar jobs|jobs you may be interested in|show more jobs|similar jobs|people also viewed)$/i;
  var CLASSIC_DESC = "#job-details, .jobs-description__content .jobs-box__html-content, .jobs-description-content__text";
  var MIN_TEXT = 100, MAX_TEXT = 40000;

  // Text with a line break at every block element (textContent runs paragraphs together).
  function blockText(el) {
    var out = [];
    (function walk(n, depth) {
      if (depth > 60) return;
      for (var c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) out.push(c.nodeValue);
        else if (c.nodeType === 1) {
          var tag = String(c.tagName || "").toUpperCase();
          if (SKIP_TAG.test(tag)) continue;
          var blk = BLOCK.test(tag);
          if (blk) out.push("\n");
          walk(c, depth + 1);
          if (blk) out.push("\n");
        }
      }
    })(el, 0);
    return out.join("").replace(/[ \t\u00a0]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{2,}/g, "\n").trim();
  }
  function cutAtStop(text) {
    var lines = text.split("\n"), keep = [];
    for (var i = 0; i < lines.length; i++) { if (STOP_LINE.test(lines[i].trim())) break; keep.push(lines[i]); }
    return keep.join("\n").trim();
  }
  function jobIdFrom(loc) {
    var m = /[?&]currentJobId=(\d+)/.exec((loc && loc.search) || "") || /\/jobs\/view\/(?:[^/]*-)?(\d+)/.exec((loc && loc.pathname) || "");
    return m ? m[1] : "";
  }
  function findHeading(doc) {
    var sets = ["h1, h2, h3, h4, h5, h6", "p, span, div"];
    for (var s = 0; s < sets.length; s++) {
      var els = doc.querySelectorAll(sets[s]);
      for (var i = 0; i < els.length; i++) if (els[i].children.length === 0 && DESC_HEAD.test(clean(els[i].textContent))) return els[i];
    }
    return null;
  }
  // Returns { jobId, text } for the opened job, or null when there is no description on the page.
  function readDescription(doc, loc) {
    try {
      var text = "", box = doc.querySelector(CLASSIC_DESC);
      if (box) text = cutAtStop(blockText(box));
      if (text.length < MIN_TEXT) {
        text = "";
        var head = findHeading(doc);
        for (var up = 0, el = head; head && up < 6 && el.parentElement; up++) {
          el = el.parentElement;
          var t = blockText(el).replace(/^\s*about the job\s*/i, "");
          if (t.length >= MIN_TEXT) { text = cutAtStop(t); break; }
        }
      }
      if (text.length < MIN_TEXT || text.length > MAX_TEXT) return null;
      return { jobId: jobIdFrom(getLoc(doc, loc)), text: text };
    } catch (e) { return null; }
  }

  var api = { paneHeader: paneHeader, paneSig: paneSig, paneHasTitle: paneHasTitle, titleJob: titleJob, cardHasTitle: cardHasTitle, cardJobId: cardJobId, readDescription: readDescription, blockText: blockText, jobIdFrom: jobIdFrom, titleSlot: titleSlot, readCards: readCards, readDetail: readDetail, applies: applies, titleEmployer: titleEmployer, clean: clean };
  root.OptReader = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
