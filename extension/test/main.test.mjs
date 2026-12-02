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
test("two cards with the same title: neither is guessed, then only the card the person clicked turns orange", () => {
  const out = execFileSync(process.execPath, [new URL("./main-worker.mjs", import.meta.url).pathname, "dupes"], { encoding: "utf8" }).trim().split("\n");
  const before = JSON.parse(out.find((l) => l.startsWith("BEFORE ")).slice(7));
  assert.ok(!before.includes("Citizen / clearance"), "no card may be marked while the two cards cannot be told apart");
  const after = JSON.parse(out[out.length - 1]);   // per card, in page order
  assert.deepEqual(after[0], ["E-Verify", "H-1B 50"]);
  assert.deepEqual(after[1], ["Citizen / clearance"]);
});
