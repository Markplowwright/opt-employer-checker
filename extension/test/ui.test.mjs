// node --test extension/test/ui.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../content/ui.js", import.meta.url), "utf8");

test("detail chips keep an auto right margin so they stay next to the company name", () => {
  // LinkedIn's company row spreads its items apart on wide windows; the margin absorbs the free space.
  assert.match(src, /"display:block;margin:0 auto 0 12px"/);
});

test("list-card chips stay inline on the title line", () => {
  assert.match(src, /display:inline-block;vertical-align:middle;margin-left:8px/);
});

test("detail chips use the medium size (22px), list cards the small one (20px)", () => {
  assert.match(src, /\.row\.m button\.chip\{min-height:22px/);
  assert.match(src, /\.row\.s button\.chip\{min-height:20px/);
  assert.match(src, /class: compact \? "row s" : inline \? "row m i" : "row m"/);
});

test("popup title bar is a drag handle and the popup is clamped inside the window", async () => {
  assert.match(src, /cursor:grab;touch-action:none/);
  assert.match(src, /hd\.addEventListener\("pointerdown"/);
  assert.match(src, /new ResizeObserver\(onResize\)/);
  const { createRequire } = await import("node:module");
  const { clampPos } = createRequire(import.meta.url)("../content/ui.js");
  const c = (l, t) => clampPos(l, t, 300, 400, 1000, 700, 8);
  assert.deepEqual(c(500, 200), { left: 500, top: 200 });
  assert.deepEqual(c(900, 600), { left: 692, top: 292 });   // pushed back up/left so the bottom-right stays visible
  assert.deepEqual(c(-50, -50), { left: 8, top: 8 });
  assert.deepEqual(clampPos(10, 10, 300, 900, 1000, 700, 8), { left: 10, top: 8 }); // taller than window: top stays reachable
});

// ---- collapsed enrollment list (real DOM via linkedom) ----
test("popup details: more than two enrollments show two rows and a 'Show all N' button that expands and collapses", async () => {
  const { parseHTML } = await import("linkedom");
  const { document, window } = parseHTML("<html><body><button id=a>x</button></body></html>");
  Object.assign(globalThis, { document, window });
  window.innerWidth = 1200; window.innerHeight = 800;
  const { createRequire } = await import("node:module");
  const OptUI = createRequire(import.meta.url)("../content/ui.js");
  const rows = (n) => Array.from({ length: n }, (_, i) => ({ enrolled: "2020-01-" + String(i + 10), meta: "NY", tag: "Open", open: true, tone: "ok", state: "open" }));
  const view = (n) => ({ name: "Amazon", key: "amazon", tone: "ok", chip: "Enrolled", eChip: "E-Verify: enrolled", eAria: "x", headline: "Enrolled.", note: "n", records: rows(n),
    h1b: { available: true, chip: "H-1B: 5", mini: "H-1B 5", aria: "a", bars: [], note: "note", short: "", scope: "exact name only" }, staffing: "", dataDate: "2026-11-13" });
  const anchor = document.getElementById("a"); anchor.getBoundingClientRect = () => ({ left: 10, right: 50, top: 10, bottom: 30 });
  const open = (v) => {
    OptUI.openPopup(v, anchor, "");
    const host = [...document.body.children].find((c) => c.shadowRoot); const sr = host.shadowRoot;
    sr.querySelector("button.btn").click();   // Show details
    return sr;
  };
  const sr = open(view(32));
  const recEls = () => [...sr.querySelectorAll(".rec")];
  const text = (root) => root.innerHTML.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.equal(recEls().length, 32);
  assert.equal(recEls().filter((r) => !r.hidden).length, 2);
  assert.match(text(sr), /32 on file/);
  const more = [...sr.querySelectorAll("button.btn")].find((b) => /Show all 32 enrollments/.test(b.textContent));
  assert.ok(more); assert.equal(more.getAttribute("aria-expanded"), "false");
  assert.ok(text(sr).indexOf("H-1B petitions approved") > text(sr).indexOf("Show all 32"));   // H-1B follows the short list
  more.click();
  assert.equal(recEls().filter((r) => !r.hidden).length, 32); assert.match(more.textContent, /Show fewer enrollments/); assert.equal(more.getAttribute("aria-expanded"), "true");
  more.click();
  assert.equal(recEls().filter((r) => !r.hidden).length, 2);
  OptUI.closePopup();
  const sr2 = open(view(2));   // two or fewer: no button, no hidden rows
  assert.equal([...sr2.querySelectorAll(".rec")].filter((r) => r.hidden).length, 0);
  assert.ok(![...sr2.querySelectorAll("button.btn")].some((b) => /Show all/.test(b.textContent)));
  OptUI.closePopup();
});

// ---- 1.0.3: amber H-1B chip and the hiring-site line (real DOM via linkedom) ----
test("1.0.3 quiet H-1B chip is amber with the exclamation icon and its words; a normal one is blue without an icon", async () => {
  const { parseHTML } = await import("linkedom");
  const { document, window } = parseHTML("<html><body></body></html>");
  Object.assign(globalThis, { document, window });
  window.innerWidth = 1200; window.innerHeight = 800;
  const { createRequire } = await import("node:module");
  const OptUI = createRequire(import.meta.url)("../content/ui.js");
  const base = { name: "X", key: "x", tone: "ok", chip: "Enrolled", eChip: "E-Verify: enrolled", eAria: "E-Verify: enrolled", headline: "h", note: "n", records: [], staffing: "", dataDate: "2026-11-13" };
  const h1b = (quiet) => ({ available: true, chip: "H-1B: 0 · FY2025", mini: "H-1B 0", aria: "a", bars: [], note: "note", short: "", scope: "exact name only", quiet });
  for (const compact of [false, true]) {
    for (const quiet of [true, false]) {
      const chips = OptUI.createChips(compact); document.body.appendChild(chips.host);
      chips.show({ ...base, h1b: h1b(quiet) }, () => {});
      const btns = chips.host.shadowRoot.querySelectorAll("button.chip");
      const b = btns[1];
      assert.match(b.textContent, compact ? /H-1B 0/ : /H-1B: 0 · FY2025/);
      assert.equal(!!b.querySelector("svg"), quiet, "icon only when quiet");
      assert.match(b.getAttribute("style"), quiet ? /#fff1b8/ : /#e6edfa/);
    }
  }
});

test("1.0.3 details show the hiring-site line and a muted tag for an old ended enrollment", async () => {
  const { parseHTML } = await import("linkedom");
  const { document, window } = parseHTML("<html><body><button id=a>x</button></body></html>");
  Object.assign(globalThis, { document, window });
  window.innerWidth = 1200; window.innerHeight = 800;
  const { createRequire } = await import("node:module");
  const OptUI = createRequire(import.meta.url)("../content/ui.js");
  const view = { name: "SMU", key: "smu", tone: "ok", chip: "Enrolled", eChip: "E-Verify: enrolled", eAria: "x", headline: "Enrolled.", note: "An enrollment started 2025-05-07 is open.",
    statesNote: "Hiring sites listed on this enrollment: TX.",
    records: [{ enrolled: "2025-05-07", meta: "TX", tag: "Open", open: true, tone: "ok", state: "open" }, { enrolled: "2009-09-23", meta: "NM, TX", tag: "Ended 2020-10-21", open: false, tone: "muted", state: "ended" }],
    h1b: { available: false }, staffing: "", dataDate: "2026-11-13" };
  const anchor = document.getElementById("a"); anchor.getBoundingClientRect = () => ({ left: 10, right: 50, top: 10, bottom: 30 });
  OptUI.openPopup(view, anchor, "");
  const sr = [...document.body.children].find((c) => c.shadowRoot).shadowRoot;
  sr.querySelector("button.btn").click();
  const text = sr.innerHTML.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.match(text, /Hiring sites listed on this enrollment: TX\./);
  const tags = [...sr.querySelectorAll(".tag")];
  assert.match(tags[1].getAttribute("style"), /#e9ecf0/);   // gray, not the yellow of an ended-only name
  OptUI.closePopup();
});

test("1.0.3 folded ended enrollments: open rows only, one count button, then the note and one line each", async () => {
  const { parseHTML } = await import("linkedom");
  const { document, window } = parseHTML("<html><body><button id=a>x</button></body></html>");
  Object.assign(globalThis, { document, window }); window.innerWidth = 1200; window.innerHeight = 800;
  const { createRequire } = await import("node:module");
  const OptUI = createRequire(import.meta.url)("../content/ui.js");
  const row = (e, o, extra = {}) => ({ enrolled: e, meta: "11 states", tag: o ? "Open" : "Ended", open: o, tone: o ? "ok" : "muted", state: o ? "open" : "ended", ...extra });
  const view = { name: "SFB", key: "sfb", tone: "ok", chip: "Enrolled", eChip: "E-Verify: enrolled", eAria: "x", headline: "Enrolled.", note: "n", statesNote: "",
    records: [row("2018-06-13", true), row("2014-03-27", false, { fold: true, end: "2021-08-27", nStates: 12 }), row("2013-03-27", false, { fold: true, end: "2020-08-27", nStates: 2, meta: "NJ, NY" })],
    h1b: { available: false }, staffing: "", dataDate: "2026-11-13" };
  const anchor = document.getElementById("a"); anchor.getBoundingClientRect = () => ({ left: 10, right: 50, top: 10, bottom: 30 });
  OptUI.openPopup(view, anchor, "");
  const sr = [...document.body.children].find((c) => c.shadowRoot).shadowRoot;
  sr.querySelector("button.btn").click();
  const text = () => sr.innerHTML.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.equal(sr.querySelectorAll(".rec").length, 1);
  assert.match(text(), /1 open/); assert.match(text(), /2 earlier enrollments \(ended\)/);
  const fb = [...sr.querySelectorAll("button.btn")].find((b) => /earlier enrollments/.test(b.textContent));
  const box = fb.nextSibling; assert.equal(box.hidden, true);
  assert.equal(box.getAttribute("style"), null);   // an inline display on the hidden box would keep it visible in a real browser
  fb.click(); assert.equal(box.hidden, false);
  assert.match(box.textContent, /They ended, but the open enrollment above is still active, so this name is listed as enrolled\./);
  assert.match(box.textContent, /2014-03-27 to 2021-08-27/); assert.match(box.textContent, /12 states/); assert.match(box.textContent, /NJ, NY/);
  OptUI.closePopup();
});

test("1.0.3 the H-1B chip opens the card with details shown; the E-Verify chip opens it as before", async () => {
  const { parseHTML } = await import("linkedom");
  const { document, window } = parseHTML("<html><body><button id=a>x</button></body></html>");
  Object.assign(globalThis, { document, window }); window.innerWidth = 1200; window.innerHeight = 800;
  const { createRequire } = await import("node:module");
  const OptUI = createRequire(import.meta.url)("../content/ui.js");
  const view = { name: "X", key: "x", tone: "ok", chip: "Enrolled", eChip: "E-Verify: enrolled", eAria: "x", headline: "h", note: "n", statesNote: "", records: [],
    h1b: { available: true, chip: "H-1B: 5 · FY2025", mini: "H-1B 5", aria: "a", bars: [{ label: "FY2025", value: 5, partial: false }], note: "note", short: "", scope: "exact name only", quiet: false }, staffing: "", dataDate: "2026-11-13" };
  const anchor = document.getElementById("a"); anchor.getBoundingClientRect = () => ({ left: 10, right: 50, top: 10, bottom: 30 });
  OptUI.openPopup(view, anchor, "", "everify");
  let sr = [...document.body.children].find((c) => c.shadowRoot).shadowRoot;
  assert.equal(sr.querySelector("[data-sec=h1b]"), null);                       // details still closed
  OptUI.openPopup(view, anchor, "", "h1b");
  sr = [...document.body.children].find((c) => c.shadowRoot).shadowRoot;
  assert.ok(sr.querySelector("[data-sec=h1b]"));                                // details open, H-1B section present
  OptUI.closePopup();
  OptUI.openPopup({ ...view, h1b: { available: false } }, anchor, "", "h1b");  // no H-1B data: nothing to jump to, nothing breaks
  sr = [...document.body.children].find((c) => c.shadowRoot).shadowRoot;
  assert.equal(sr.querySelector("[data-sec=h1b]"), null);
  OptUI.closePopup();
});

test("1.0.4 posting panel: one quoted line, the STEM OPT sentence, employer details one click away, footer line", async () => {
  const { parseHTML } = await import("linkedom");
  const { document, window } = parseHTML("<html><body><button id=a>x</button></body></html>");
  Object.assign(globalThis, { document, window });
  window.innerWidth = 1200; window.innerHeight = 800;
  const { createRequire } = await import("node:module");
  const OptUI = createRequire(import.meta.url)("../content/ui.js");
  const view = { name: "Acme", key: "acme", tone: "ok", chip: "Enrolled", eChip: "E-Verify: enrolled", eAria: "x", headline: "Enrolled.", note: "n",
    records: [{ enrolled: "2020-01-10", meta: "NY", tag: "Open", open: true, tone: "ok", state: "open" }],
    h1b: { available: false }, staffing: "", dataDate: "2026-11-13",
    posting: { lines: ["- U.S. citizenship is required.", "Second match."] } };
  const anchor = document.getElementById("a"); anchor.getBoundingClientRect = () => ({ left: 10, right: 50, top: 10, bottom: 30 });
  OptUI.openPopup(view, anchor, "", "posting");
  const sr = [...document.body.children].find((c) => c.shadowRoot).shadowRoot;
  const text = sr.innerHTML.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.match(text, /The posting has a requirement that may need U\.S\. citizenship or a clearance\./);
  assert.match(text, /U\.S\. citizenship is required\./);
  assert.doesNotMatch(text, /Second match/);
  assert.doesNotMatch(text, /- U\.S\./);
  assert.match(text, /This job might not be open to STEM OPT\. Check with the employer for more information\./);
  assert.match(text, /Show employer details/);
  assert.match(text, /Read the full job description for citizenship, clearance, or sponsorship requirements\./);
});

test("every panel footer has a 'Handshake settings' link that asks the worker to open the What's new page", () => {
  assert.match(src, /"Handshake settings"/);
  assert.match(src, /sendMessage\(\{ type: "openWhatsNew" \}\)/);
});

// ---- 1.0.6: "Search more employers" link in every panel (real DOM via linkedom) ----
test("1.0.6 every panel except an error has a 'Search more employers' link to the public search page, opening in a new tab", async () => {
  const { parseHTML } = await import("linkedom");
  const { document, window } = parseHTML("<html><body><button id=a>x</button></body></html>");
  Object.assign(globalThis, { document, window });
  window.innerWidth = 1200; window.innerHeight = 800;
  const { createRequire } = await import("node:module");
  const OptUI = createRequire(import.meta.url)("../content/ui.js");
  const anchor = document.getElementById("a"); anchor.getBoundingClientRect = () => ({ left: 10, right: 50, top: 10, bottom: 30 });
  const base = { name: "X", key: "x", tone: "ok", chip: "Enrolled", eChip: "E-Verify: enrolled", eAria: "x", headline: "h", note: "n", records: [], staffing: "", dataDate: "2026-11-13", h1b: { available: false } };
  const links = (v) => {
    OptUI.openPopup(v, anchor, "");
    const host = [...document.body.children].find((c) => c.shadowRoot);
    const out = [...host.shadowRoot.querySelectorAll("a.btn")];
    OptUI.closePopup();
    return out;
  };
  for (const tone of ["ok", "warn", "ended", "none", "related"]) {
    const a = links({ ...base, tone });
    assert.equal(a.length, 1, tone);
    assert.equal(a[0].getAttribute("href"), "https://markplowwright.github.io/opt-employer-checker/search/");
    assert.equal(a[0].getAttribute("target"), "_blank");
    assert.match(a[0].getAttribute("rel"), /noopener/);
    assert.match(a[0].textContent, /Search more employers/);
  }
  assert.equal(links({ ...base, tone: "error" }).length, 0);   // "couldn't check" keeps its short panel
});
