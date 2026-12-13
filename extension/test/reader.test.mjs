import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { parseHTML } from "linkedom";

const require = createRequire(import.meta.url);
const OptReader = require("../content/reader.js");
const html = readFileSync(new URL("./fixtures/jobs-page.html", import.meta.url), "utf8");
const { document } = parseHTML(html);

test("reads company names from drawn cards, skips cards LinkedIn has not drawn yet", () => {
  const cards = OptReader.readCards(document);
  assert.deepEqual(cards.map((c) => c.name), ["Infosys Limited", "Equinox", "Jobot"]);
  assert.equal(cards[0].jobId, "urn:li:jobPosting:1001");
});

test("falls back to the logo alt text when a card has no subtitle", () => {
  const cards = OptReader.readCards(document);
  assert.equal(cards[2].name, "Jobot");
});

test("anchor is the subtitle when present (chips go right after it)", () => {
  const cards = OptReader.readCards(document);
  assert.ok(cards[0].anchor.className.includes("artdeco-entity-lockup__subtitle"));
});

test("reads the employer from the detail pane and collapses whitespace", () => {
  const d = OptReader.readDetail(document, { pathname: "/jobs/collections/recommended/", search: "" });
  assert.equal(d.name, "Infosys Limited");
});

test("fails quiet on a page it does not understand", () => {
  const { document: other } = parseHTML("<html><body><div class='x'>hello</div></body></html>");
  assert.deepEqual(OptReader.readCards(other), []);
  assert.equal(OptReader.readDetail(other), null);
});

const { document: nd } = parseHTML(readFileSync(new URL("./fixtures/jobs-page-new.html", import.meta.url), "utf8"));

test("newer layout: employer is the first non-location <p> in each job card", () => {
  const cards = OptReader.readCards(nd);
  assert.deepEqual(cards.map((c) => c.name), ["Legora", "Equinox Holdings"]);
});

test("newer layout: detail pane employer is the company link outside the cards, not 'employees' links", () => {
  const d = OptReader.readDetail(nd, { pathname: "/jobs/search-results/", search: "?currentJobId=111" });
  assert.equal(d.name, "Legora");
});

const load = (f) => parseHTML(readFileSync(new URL("./fixtures/" + f, import.meta.url), "utf8")).document;

test("job tracker: 'Employer · Location' lines give the employer", () => {
  const cards = OptReader.readCards(load("jobs-tracker.html"));
  assert.deepEqual(cards.map((c) => c.name), ["Milliman", "Equinox"]);   // ATS suffix dropped
});

test("single job page: employer link confirmed by the page title; 'Show Premium Insights' is ignored", () => {
  const d = OptReader.readDetail(load("job-view.html"), { pathname: "/jobs/view/4486644520/", search: "" });
  assert.equal(d.name, "Jobot");
  assert.equal(OptReader.titleEmployer(load("job-view.html")), "Jobot");
});

test("no title confirmation means no chip (never guess an employer)", () => {
  const doc = load("job-view.html"); doc.title = "Something else";
  assert.equal(OptReader.readDetail(doc, { pathname: "/jobs/view/1/", search: "" }), null);
});

test("company page Jobs tab: employer from the title, anchored to the heading", () => {
  const d = OptReader.readDetail(load("company-jobs.html"), { pathname: "/company/legora/jobs/", search: "" });
  assert.equal(d.name, "Legora"); assert.equal(d.anchor.tagName, "H1");
});

test("jobs home has no selected job, so no detail chip", () => {
  assert.equal(OptReader.readDetail(load("jobs-page-new.html"), { pathname: "/jobs/", search: "" }), null);
});

test("which paths the reader runs on", () => {
  for (const p of ["/jobs/", "/jobs", "/jobs/search-results/", "/jobs/view/1/", "/jobs/collections/recommended/", "/jobs-tracker/", "/my-items/saved-jobs/", "/company/legora/jobs/"]) assert.ok(OptReader.applies({ pathname: p }), p);
  for (const p of ["/feed/", "/in/someone/", "/company/legora/", "/messaging/", "/"]) assert.ok(!OptReader.applies({ pathname: p }), p);
});

test("a page with nothing recognisable gives nothing, on every reader", () => {
  const doc = parseHTML("<html><head><title>x</title></head><body><p>hello</p></body></html>").document;
  assert.deepEqual(OptReader.readCards(doc), []);
  assert.equal(OptReader.readDetail(doc, { pathname: "/jobs/view/1/", search: "" }), null);
});

test("jobs home: the left sidebar profile card + footer is not a job card", () => {
  const foot = Array.from({ length: 13 }, (_, i) => "<p>Footer link " + i + "</p>").join("");
  const { document: d } = parseHTML('<html><head><title>Jobs | LinkedIn</title></head><body><aside><div><img src="me"><p>Premium</p><p>New York City Metropolitan Area</p>' + foot + '</div></aside></body></html>');
  assert.deepEqual(OptReader.readCards(d), []);
});

test("a 'Premium' label line is never taken as the employer", () => {
  const { document: d } = parseHTML('<html><body><div><img src="x"><a href="/jobs/view/9/">t</a><p>Premium</p><p>Acme Corp</p><p>Austin, TX (On-site)</p></div></body></html>');
  assert.deepEqual(OptReader.readCards(d).map((c) => c.name), ["Acme Corp"]);
});

test("title line slot: chips go after the title link, never inside it", () => {
  const doc = load("jobs-page-new.html");
  const cards = OptReader.readCards(doc);
  const slot = OptReader.titleSlot(cards[0].el, cards[0].anchor);
  assert.equal(slot.mode, "after"); assert.equal(slot.ref.tagName, "A");
  const tr = load("jobs-tracker.html"), tc = OptReader.readCards(tr);
  assert.equal(OptReader.titleSlot(tc[0].el, tc[0].anchor).ref.tagName, "A");
});

test("title line slot: classic card, chips after the title link", () => {
  const cards = OptReader.readCards(document);
  const slot = OptReader.titleSlot(cards[0].el, cards[0].anchor);
  assert.ok(slot && slot.ref.className.includes("job-card-list__title--link"));
});

test("title line slot: title inside layout-only wrappers, chips go into the title's own <p>", () => {
  const { document: d } = parseHTML('<html><body><div id="card"><img src="x"><div><div id="wrap"><p id="t"><span>Help Desk (Verified job)</span><span>Help Desk</span></p></div><div><p id="co">Acme Corp</p></div><p>Austin, TX (On-site)</p></div></div></body></html>');
  const card = d.getElementById("card"), anchor = d.getElementById("co");
  const slot = OptReader.titleSlot(card, anchor);
  assert.equal(slot.mode, "append"); assert.equal(slot.ref.id, "t");
});

test("jobs home: wrapper link around the whole card, bullet separators, many fields; sidebar still ignored", () => {
  const d = load("jobs-home.html");
  const cards = OptReader.readCards(d);
  assert.deepEqual(cards.map((c) => c.name), ["SISL Global", "Embrava"]);
});

test("jobs home: chips go into the title's text block, not after a link that wraps the whole card", () => {
  const d = load("jobs-home.html");
  const [a, b] = OptReader.readCards(d);
  const s1 = OptReader.titleSlot(a.el, a.anchor);
  assert.equal(s1.mode, "append"); assert.equal(s1.ref.tagName, "P");
  assert.equal(OptReader.titleSlot(b.el, b.anchor).ref.tagName, "P");
});

test("cards whose location is a region name (\"Greater Richmond Region\", \"Bay Area\") are still found", () => {
  const card = (title, loc) => '<div><img src="x"><a href="/jobs/view/' + title.length + '/">' + title + "</a><p>Wellspoken</p><p>" + loc + "</p><p>Viewed</p></div>";
  const { document: d } = parseHTML("<html><body><div>" + card("Design Engineering Intern", "Greater Richmond Region") + card("Growth Intern", "San Francisco Bay Area") + "</div></body></html>");
  assert.deepEqual(OptReader.readCards(d).map((c) => c.name), ["Wellspoken", "Wellspoken"]);
});

// ---- job description (1.0.4) ----
const DESC = "We are hiring a support technician for our Brooklyn office and you will help our staff every day with laptops and printers. ";
const page = (body, title = "Support Tech | Acme Corp | LinkedIn") => parseHTML("<html><head><title>" + title + "</title></head><body>" + body + "</body></html>").document;

test("description: the newer layout is found from the 'About the job' heading, with line breaks between paragraphs", () => {
  const d = page("<div><h2>About the job</h2><div><p>" + DESC + "</p><p>This position requires an active Secret clearance.</p></div></div><div><h2>About the company</h2><p>Acme is a company that does many things all over.</p></div>");
  const r = OptReader.readDescription(d, { pathname: "/jobs/search-results/", search: "?currentJobId=4488001" });
  assert.equal(r.jobId, "4488001");
  assert.match(r.text, /requires an active Secret clearance\./);
  assert.ok(r.text.includes("\n"), "paragraphs are on separate lines");
  assert.doesNotMatch(r.text, /About the job/);
  assert.doesNotMatch(r.text, /Acme is a company/, "stops before the company section");
});

test("description: the classic description box is used when it is there", () => {
  const d = page("<div class='jobs-description__content'><div class='jobs-box__html-content' id='job-details'><span>" + DESC + "</span><br><span>U.S. citizenship is required.</span></div></div>");
  const r = OptReader.readDescription(d, { pathname: "/jobs/view/777/", search: "" });
  assert.equal(r.jobId, "777");
  assert.match(r.text, /U\.S\. citizenship is required\./);
});

test("description: job id comes from currentJobId or from /jobs/view/ (with or without a slug)", () => {
  assert.equal(OptReader.jobIdFrom({ pathname: "/jobs/view/123456/", search: "" }), "123456");
  assert.equal(OptReader.jobIdFrom({ pathname: "/jobs/view/it-support-at-acme-998877/", search: "" }), "998877");
  assert.equal(OptReader.jobIdFrom({ pathname: "/jobs/search/", search: "?keywords=x&currentJobId=555&origin=y" }), "555");
  assert.equal(OptReader.jobIdFrom({ pathname: "/jobs/", search: "" }), "");
});

test("description: fails quiet when there is no description, too little text, or a broken page", () => {
  assert.equal(OptReader.readDescription(page("<div>hello</div>"), { pathname: "/jobs/", search: "" }), null);
  assert.equal(OptReader.readDescription(page("<div><h2>About the job</h2><p>Short.</p></div>"), { pathname: "/jobs/", search: "" }), null);
  assert.equal(OptReader.readDescription(null, null), null);
  assert.equal(OptReader.readDescription({}, null), null);
});

test("description: buttons, scripts and styles inside the block are not part of the text", () => {
  const d = page("<div><h2>About the job</h2><div><p>" + DESC + "</p><button>Show more</button><script>var x=1</script><style>p{}</style></div></div>");
  const r = OptReader.readDescription(d, { pathname: "/jobs/view/9/", search: "" });
  assert.doesNotMatch(r.text, /Show more|var x|p\{\}/);
});

test("card job id is read from data attributes, the componentkey, or the card's own job link", () => {
  const d = page("<div id=a data-job-id='urn:li:jobPosting:4455667'></div><div id=b componentkey='job-card-component-ref-7788991'></div><div id=c><a href='/jobs/view/it-support-at-acme-3344556/?x=1'>t</a></div><div id=e><a href='/jobs/search-results/?currentJobId=9900112&q=1'>t</a></div><div id=f>none</div>");
  const g = (id) => OptReader.cardJobId(d.getElementById(id));
  assert.equal(g("a"), "4455667"); assert.equal(g("b"), "7788991"); assert.equal(g("c"), "3344556"); assert.equal(g("e"), "9900112"); assert.equal(g("f"), "");
});

test("card title match: exact line, or the title followed by LinkedIn's extra words; not a longer different title", () => {
  const d = page("<div id=a><span>Tier 2 Operations Support Specialist</span></div><div id=b><span>Tier 2 Operations Support Specialist, Verified job</span></div><div id=c><span>Senior Tier 2 Operations Support Specialist</span></div><div id=e><span>Tier 2 Operations Support Specialists</span></div>");
  const h = (id) => OptReader.cardHasTitle(d.getElementById(id), "Tier 2 Operations Support Specialist");
  assert.equal(h("a"), true); assert.equal(h("b"), true); assert.equal(h("c"), false); assert.equal(h("e"), false);
  assert.equal(OptReader.titleJob({ title: "(7) Tier 2 Operations Support Specialist | Booz Allen Hamilton | LinkedIn" }), "Tier 2 Operations Support Specialist");
});

// ---- newer search layout: the tab title is only "Jobs | LinkedIn" (seen 2026-12-12), so the page's own job header is used ----
const gt = load("jobs-search-generic-title.html");
const OPEN = { pathname: "/jobs/search-results/", search: "?currentJobId=4496760388&origin=X" };
const gtCards = () => OptReader.readCards(gt).map((c) => c.el);

test("generic tab title: the employer comes from the header above the job-title link that carries the address's job id", () => {
  const d = OptReader.readDetail(gt, OPEN);
  assert.equal(d.name, "Navan");
  assert.ok(!gtCards().some((c) => c.contains(d.anchor)), "the chip anchor must not be inside a list card");
});

test("generic tab title: the job title is read from the header only when the caller passes the address", () => {
  assert.equal(OptReader.titleJob(gt, OPEN, gtCards()), "IT Support Engineer");
  assert.equal(OptReader.titleJob(gt), "");                       // unchanged behaviour without the address
});

test("generic tab title: a pane still showing another job (address has a different id) gives nothing", () => {
  const other = { pathname: "/jobs/search-results/", search: "?currentJobId=1234567" };
  assert.equal(OptReader.readDetail(gt, other), null);
  assert.equal(OptReader.titleJob(gt, other, gtCards()), "");
});

test("generic tab title: the Apply/Continue link and 'Show Premium Insights' are never taken as the title or the employer", () => {
  const { document: d } = parseHTML('<html><head><title>Jobs | LinkedIn</title></head><body><div><a href="/company/acme/insights/?x=1">Show Premium Insights</a><div><a href="/jobs/view/77/apply/">Continue</a></div></div></body></html>');
  assert.equal(OptReader.readDetail(d, { pathname: "/jobs/search-results/", search: "?currentJobId=77" }), null);
});

test("generic tab title: a job link inside a list card is not the header", () => {
  const { document: d } = parseHTML('<html><head><title>Jobs | LinkedIn</title></head><body><section><div><img alt="x" src="x"><a href="/jobs/view/88/"><span>Help Desk</span></a><p>Acme Corp</p><p>Austin, TX (On-site)</p></div></section></body></html>');
  assert.equal(OptReader.readDetail(d, { pathname: "/jobs/search-results/", search: "?currentJobId=88" }), null);
});

test("a tab title that does name the job still wins over the header (older layouts unchanged)", () => {
  const d = OptReader.readDetail(load("job-view.html"), { pathname: "/jobs/view/4486644520/", search: "" });
  assert.equal(d.name, "Jobot");
});
