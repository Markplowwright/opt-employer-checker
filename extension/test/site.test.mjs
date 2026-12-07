// node --test extension/test/site.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const site = new URL("../../site/", import.meta.url);
const about = readFileSync(new URL("index.html", site), "utf8");

test("About page keeps the fixed wording", () => {
  for (const s of ["cannot guarantee", "I-983", "Ask your DSO", "not legal advice", "Not affiliated", "federal-contract",
                   "Company names never leave your browser", "first 3 characters of a hash", "up to four such requests", "This is a lead, not a confirmed match", "chip related", "chip warn", "Not found", "couldn’t check", "Questions to ask before you accept", "What's next", "no dates"]) {
    assert.ok(about.toLowerCase().includes(s.toLowerCase()), "missing: " + s);
  }
});

test("About page makes no third-party requests (links are fine, loads are not)", () => {
  assert.ok(!/<(script|link|img|iframe)[^>]+(src|href)=["']https?:/i.test(about.replace(/<a [^>]*>/gi, "")), "external resource found");
  assert.ok(!/@import|url\(https?:/i.test(about));
});

test("About page uses the icon files and the speed test moved off the home page", () => {
  assert.ok(about.includes('href="icon.svg"') && about.includes('href="favicon-32.png"'));
  assert.ok(existsSync(new URL("speedtest.html", site)));
  assert.ok(!about.includes("createShardClient"));
});

test("sitemap lists the About and search pages and the deploy copies it", () => {
  const sm = readFileSync(new URL("sitemap.xml", site), "utf8");
  assert.ok(sm.includes("<loc>https://markplowwright.github.io/opt-employer-checker/</loc>"));
  assert.ok(sm.includes("<loc>https://markplowwright.github.io/opt-employer-checker/search/</loc>"));
  const wf = readFileSync(new URL("../../.github/workflows/deploy-data-site.yml", import.meta.url), "utf8");
  assert.ok(wf.includes("site/sitemap.xml"));
  assert.equal(readFileSync(new URL("google6d49091001319062.html", site), "utf8"), "google-site-verification: google6d49091001319062.html");
  assert.ok(wf.includes("site/google6d49091001319062.html"));
});
