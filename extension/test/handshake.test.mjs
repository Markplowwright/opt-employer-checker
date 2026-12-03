// node --test extension/test/handshake.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { parseHTML } from "linkedom";

const H = createRequire(import.meta.url)("../content/handshake.js");
const page = (title, body) => parseHTML("<html><head><title>" + title + "</title></head><body>" + body + "</body></html>").document;
const card = (id, emp, job) => "<div data-hook='job-result-card | " + id + "'><span>" + emp + "</span><div>" + job + "</div><div>$25-32/hr · Full-time</div><span>Remote</span><span>New</span></div><div data-hook='job-result-card-footer'><span>Save</span></div>";

test("applies only on job search and job pages; the job id comes from the address", () => {
  assert.ok(H.applies({ pathname: "/job-search/12108960" }));
  assert.ok(H.applies({ pathname: "/jobs/12108960" }));
  assert.ok(H.applies({ pathname: "/stu/jobs/12108960" }));
  assert.ok(H.applies({ pathname: "/stu/job-search" }));
  assert.ok(!H.applies({ pathname: "/home" }));
  assert.ok(!H.applies({ pathname: "/stu/events" }));
  assert.equal(H.jobIdFrom({ pathname: "/job-search/12108960" }), "12108960");
  assert.equal(H.jobIdFrom({ pathname: "/jobs/77" }), "77");
  assert.equal(H.jobIdFrom({ pathname: "/home" }), "");
});

test("cards: employer is the first line, id from the hook, footer hook ignored, logo letter and badges skipped", () => {
  const d = page("Jobs | Handshake", "<main>" + card(11, "Darien Public Schools", "IT Support Specialist") +
    "<div data-hook='job-result-card | 12'><span>C</span><span>Promoted</span><span>Chalk</span><div>Software Engineer</div></div>" + "</main>");
  const cs = H.readCards(d);
  assert.deepEqual(cs.map((c) => [c.jobId, c.name]), [["11", "Darien Public Schools"], ["12", "Chalk"]]);
  assert.equal(cs[0].anchor.textContent, "Darien Public Schools");
});

test("search page detail: the employer block above the title; the page's own 'Jobs' heading and pop-up headings are ignored", () => {
  const d = page("Jobs | Handshake", "<main><h1>Jobs</h1><div><div><div>Darien Public Schools</div><div>K-12 Education</div></div><a href='/jobs/1'><h1>IT Support Specialist</h1></a></div>" +
    "<div role='dialog'><h1>Share this job</h1></div></main>");
  const r = H.readDetail(d);
  assert.equal(r.name, "Darien Public Schools");
  assert.equal(r.anchor.textContent, "Darien Public Schools");
});

test("single job page: the name comes from the tab title when it belongs to this job", () => {
  const d = page("IT Support Specialist | Darien Public Schools | Handshake", "<main><div><div>Darien Public Schools</div></div><h1>IT Support Specialist</h1></main>");
  const r = H.readDetail(d);
  assert.equal(r.name, "Darien Public Schools");
  assert.equal(r.anchor.textContent, "Darien Public Schools");
});

test("a tab title left over from the previous job is not trusted", () => {
  const d = page("Old Job | Old Employer | Handshake", "<main><div><div>New Employer</div></div><div><h1>New Job</h1></div></main>");
  assert.equal(H.readDetail(d).name, "New Employer");
});

test("a page with no job heading or no employer reads nothing", () => {
  assert.equal(H.readDetail(page("Jobs | Handshake", "<main><h1>Jobs</h1></main>")), null);
  assert.equal(H.readDetail(page("Jobs | Handshake", "<main><h1>Some Job</h1></main>")), null);
  assert.deepEqual(H.readCards(page("x", "<main></main>")), []);
});

test("detail: the chips go inside the employer name element (same line), and the reader still finds the name after they are there", () => {
  const d = page("Jobs | Handshake", "<main><div><div><div>Darien Public Schools</div><div>K-12 Education</div></div><a href='/jobs/1'><h1>IT Support Specialist</h1></a></div></main>");
  const r = H.readDetail(d);
  assert.deepEqual([r.slot.mode, r.slot.ref === r.anchor], ["append", true]);
  const host = d.createElement("div"); host.setAttribute("data-opt-host", "1");
  r.anchor.appendChild(host);                                   // what the page script does
  const again = H.readDetail(d);
  assert.equal(again.name, "Darien Public Schools");
  assert.equal(again.anchor, r.anchor);                         // not "K-12 Education", not the chips
  const cards = H.readCards(page("x", "<main><div data-hook='job-result-card | 5'><span>FSI</span><div>Job</div></div></main>"));
  assert.equal(cards[0].name, "FSI");
});

test("cards: the employer name stops stretching so the chips sit right next to it", () => {
  const d = page("x", "<main><div data-hook='job-result-card | 5'><span>FSI</span><div>Job</div></div></main>");
  const c = H.readCards(d)[0];
  H.afterPlace({ kind: "card", anchor: c.anchor });
  assert.match(c.anchor.getAttribute("style") || "", /flex:\s*0 1 auto/);
  H.afterPlace({ kind: "detail", anchor: c.anchor });         // only cards are touched
});

test("detail: the name keeps one line so the chips stay beside it in the narrow column", () => {
  const d = page("x", "<main><div>Acme</div></main>");
  const a = d.querySelector("div");
  H.afterPlace({ kind: "detail", anchor: a, slot: { mode: "append", ref: a } });
  assert.match(a.getAttribute("style") || "", /white-space:\s*nowrap/);
});
