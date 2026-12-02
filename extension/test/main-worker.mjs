// Worker for main.test.mjs: runs ONE scenario in its own process and prints the chip texts as JSON.
// (The page script keeps timers and globals, so scenarios must not share a process.)
// The page script end to end (real reader, view, finder, ui and main) on small synthetic pages. linkedom has no layout.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { parseHTML } from "linkedom";

const require = createRequire(import.meta.url);
const META = { format: 2, data_date: "2026-11-13", coverage_pct: 99, h1b_full_fy: 2025, h1b_partial_fy: 2026 };
const recs = [{ e: "2019-04-02", z: "d", s: "NJ,NY" }];
const H = { 2023: [30, 1], 2024: [40, 2], 2025: [50, 3] };
const RESULT = { found: true, matchKind: "exact", key: "acme corp", entry: { n: "Acme Corp", r: recs, h: H }, records: recs, h1b: { n: "Acme Corp", r: [], h: H }, meta: META };
const TEXT = "We are hiring a support technician for our Brooklyn office and you will help our staff every day with laptops and printers. ";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function load(url, body) {
  const { document, window } = parseHTML("<html><head><title>Support Tech | Acme Corp | LinkedIn</title></head><body><div id=hdr><div class='job-details-jobs-unified-top-card__company-name'>Acme Corp</div><h1>Support Tech</h1></div>" + body + "</body></html>");
  Object.assign(globalThis, { document, window, location: url, MutationObserver: class { observe() {} } });
  window.innerWidth = 1200; window.innerHeight = 900;
  globalThis.chrome = { runtime: { lastError: null, sendMessage: (m, cb) => cb({ results: Object.fromEntries(m.names.map((n) => [n, RESULT])) }) } };
  for (const f of ["reader", "posting", "tracker", "view", "ui", "main"]) { const p = require.resolve("../content/" + f + ".js"); delete require.cache[p]; }
  delete globalThis.OptReader; delete globalThis.OptPosting; delete globalThis.OptTracker; delete globalThis.OptView; delete globalThis.OptUI;
  for (const f of ["reader", "posting", "tracker", "view", "ui"]) require("../content/" + f + ".js");
  require("../content/main.js");
  return document;
}
const chipsOf = (document) => [...document.querySelectorAll("[data-opt-host]")].flatMap((h) => h.shadowRoot ? [...h.shadowRoot.querySelectorAll("button.chip")].map((b) => b.textContent.trim()) : []);


const CARD = (t, loc) => "<div role='button'><img alt='Acme Corp logo'><a><span>" + t + "</span></a><p>Acme Corp</p><p>" + loc + "</p><p>1 benefit</p></div>";
const SC = {
  cite: ["/jobs/view/5001/", "<div><h2>About the job</h2><div><p>" + TEXT + "</p><p>U.S. citizenship is required for this position.</p></div></div>"],
  clean: ["/jobs/view/5002/", "<div><h2>About the job</h2><div><p>" + TEXT + "</p><p>Our corporate citizenship program gives two paid volunteer days.</p></div></div>"],
  cards: ["/jobs/search-results/", "<div id=list>" + CARD("Other Role", "Honolulu, HI (On-site)") + CARD("Support Tech", "Chantilly, VA (On-site)") + "</div><div><h2>About the job</h2><div><p>" + TEXT + "</p><p>U.S. citizenship is required for this position.</p></div></div>", "?currentJobId=8001"],
  dupes: ["/jobs/search-results/", "<div id=list>" + CARD("Support Tech", "Chantilly, VA (On-site)") + CARD("Support Tech", "Chantilly, VA (On-site)") + "</div><div id=desc><h2>About the job</h2><div><p>" + TEXT + "</p><p>U.S. citizenship is required for this position.</p></div></div>", "?currentJobId=8001"],
  none: ["/jobs/view/5003/", "<div>nothing here</div>"],
};
const [path, body, search] = SC[process.argv[2]];
const d = load({ pathname: path, search: search || "" }, body);
await sleep(900);
if (process.argv[2] === "dupes") {
  // nothing tells the two identical cards apart yet: no chip may be guessed
  console.log("BEFORE " + JSON.stringify(chipsOf(d)));
  const cards = d.querySelectorAll("#list > div");
  cards[1].querySelector("span").dispatchEvent(new window.Event("click", { bubbles: true }));   // the person clicks the SECOND card
  globalThis.location = { pathname: "/jobs/search-results/", search: "?currentJobId=8002" };         // LinkedIn opens the new job...
  d.querySelector("#desc p").textContent = TEXT + " Reposted listing.";                              // ...and redraws the description
  await sleep(900);
  const mark = [...d.querySelectorAll("#list > div")].map((c) => [...c.querySelectorAll("[data-opt-host]")].flatMap((h) => h.shadowRoot ? [...h.shadowRoot.querySelectorAll("button.chip")].map((b) => b.textContent.trim()) : []));
  console.log(JSON.stringify(mark));
  process.exit(0);
}
console.log(JSON.stringify(chipsOf(d)));
process.exit(0);
