// The page script end to end (real reader, view, finder, ui and main) on small synthetic pages.
// Each scenario runs in its own process (see main-worker.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const run = (name) => JSON.parse(execFileSync(process.execPath, [new URL("./main-worker.mjs", import.meta.url).pathname, name], { encoding: "utf8" }).trim().split("\n").pop());

test("a job whose description says citizenship is required shows ONE orange chip instead of the E-Verify and H-1B chips", () => {
  assert.deepEqual(run("cite"), ["U.S. citizen / clearance"]);
});
test("a job with nothing to flag keeps the normal E-Verify and H-1B chips", () => {
  const c = run("clean");
  assert.equal(c.length, 2); assert.match(c[0], /E-Verify/); assert.match(c[1], /H-1B/);
});
test("a page with no description keeps the normal chips (the reader fails quiet)", () => {
  assert.equal(run("none").length, 2);
});
test("with no job id on the cards, the card showing the open job's title turns orange and the other card keeps its chips", () => {
  const c = run("cards");   // page order: the open job's detail chip, then the Other Role card, then the Support Tech card
  assert.deepEqual(c, ["U.S. citizen / clearance", "E-Verify", "H-1B 50", "Citizen / clearance"]);
});
test("generic tab title ('Jobs | LinkedIn', newer search layout): the header gives the employer and title, so the open job still gets its chip and its card turns orange", () => {
  const c = run("generic");   // page order: the open job's header chip, then the Other Role card, then the Support Tech card
  assert.deepEqual(c, ["U.S. citizen / clearance", "E-Verify", "H-1B 50", "Citizen / clearance"]);
});
test("two cards with the same title: neither is guessed, then only the card the person clicked turns orange", () => {
  const out = execFileSync(process.execPath, [new URL("./main-worker.mjs", import.meta.url).pathname, "dupes"], { encoding: "utf8" }).trim().split("\n");
  const before = JSON.parse(out.find((l) => l.startsWith("BEFORE ")).slice(7));
  assert.ok(!before.includes("Citizen / clearance"), "no card may be marked while the two cards cannot be told apart");
  const after = JSON.parse(out[out.length - 1]);   // per card, in page order
  assert.deepEqual(after[0], ["E-Verify", "H-1B 50"]);
  assert.deepEqual(after[1], ["Citizen / clearance"]);
});

// ---- Handshake and the "what's new" marker ----
test("Handshake: the open job and the cards each get E-Verify and H-1B chips; the card footer is not a card", () => {
  const c = run("hs");   // page order: card 1, card 2, then the detail pane
  assert.equal(c.length, 3);
  for (const chips of c) { assert.match(chips[0], /E-Verify/); assert.match(chips[1], /H-1B/); }
});
test("after an update the detail chip pulses with a dot; opening the panel shows the Handshake line and stops the pulse", () => {
  const o = run("hsnew");
  assert.match(o.cls, /\bnw\b/); assert.match(o.cls, /\bpl\b/);
  assert.equal(o.stored.pulsed, true);
  assert.equal(o.notice, "New: Handshake support");
  assert.equal(o.afterOpen.seen, true);
  assert.deepEqual(o.sent, [{ type: "openWhatsNew" }]);          // "Turn on" asks the worker to open the What's new page
  assert.equal(o.afterDismiss.notice, "dismissed");
  assert.equal(o.noticeGone, true);
  assert.doesNotMatch(o.clsAfter, /\bnw\b/);                      // no dot once the panel was opened
});
test("once Handshake is on (or on a fresh install) there is no dot, no pulse and no line", () => {
  const o = run("hsold");
  assert.doesNotMatch(o.cls, /\bnw\b/);
  assert.equal(o.notice, null);
});
test("a fresh install pulses too, and shows the same blue line worded 'Handshake support'; opening the panel stops the pulse", () => {
  const o = run("hsfresh");
  assert.match(o.cls, /\bnw\b/); assert.match(o.cls, /\bpl\b/);
  assert.doesNotMatch(o.clsAfter, /\bnw\b/);
  assert.equal(o.notice, "Handshake support");
  assert.deepEqual(o.sent, [{ type: "openWhatsNew" }]);
  assert.equal(o.afterDismiss.notice, "dismissed");
});
