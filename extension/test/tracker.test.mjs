// The card/job tracker under awkward timing, with a fake clock: nothing here waits for real time.
// Rule under test: a card is NEVER shown the result of another job; once the page has settled the clicked card is right.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { create } = createRequire(import.meta.url)("../content/tracker.js");

const JOBS = {
  A: { id: "101", title: "Systems Engineer", text: "Job A text. U.S. citizenship is required.", flag: true },
  B: { id: "102", title: "Systems Engineer", text: "Job B text. Plain description with nothing special.", flag: false },   // same title as A (a repost)
  C: { id: "103", title: "Field Engineer", text: "Job C text. Active Secret clearance needed.", flag: true },
  D: { id: "104", title: "Help Desk", text: "Job D text. Another plain description for the desk.", flag: false },
};
const FLAGGED = new Set(Object.values(JOBS).filter((j) => j.flag).map((j) => j.text));
const find = (text) => (FLAGGED.has(text) ? ["flag:" + text] : null);
const hasTitle = (el, title) => el.title === title;

// One simulated page: the list (A, B, C, D in that order), the address, the tab title and the description pane.
function world(opts = {}) {
  let t = 0;
  const page = { id: "", title: "", text: "", cards: ["A", "B", "C", "D"].map((k) => ({ k, el: { k, title: JOBS[k].title, contains: (n) => n === this } , name: "Acme" })) };
  page.cards.forEach((c) => { c.el = { k: c.k, title: JOBS[c.k].title }; c.el.contains = (n) => n === c.el; });
  const tr = create({ now: () => t, cardHasTitle: hasTitle, find, log: opts.log });
  const timeline = [];                    // [{at, fn}]
  const wrong = [];
  const snapNow = () => ({ id: page.id, title: page.title, cards: page.cards, detail: page.id ? { name: "Acme" } : null, getText: () => page.text, paneHasTitle: (ti) => page.paneTitle === ti, paneSig: () => page.paneSig || "" });
  function check() {
    for (const c of page.cards) {
      const lines = tr.cardLines(c.el);
      if (lines && lines[0] !== "flag:" + JOBS[c.k].text) wrong.push({ t, card: c.k, shows: lines[0] });   // a card showing another job's result
    }
  }
  function run(until) {
    while (t <= until) {
      for (const e of timeline.filter((x) => x.at === t)) e.fn();
      const r = tr.update(snapNow());
      check();
      page.last = r;
      t += 50;
    }
  }
  // the person clicks card k; the page changes in pieces: order = e.g. "uts" (url, title, text) with delays in ms
  function open(k, order, delays, opts2 = {}) {
    const j = JOBS[k], card = page.cards.find((c) => c.k === k), base = t;
    timeline.push({ at: base, fn: () => tr.click(page.cards, card.el, page.id) });
    if (opts2.redraw) timeline.push({ at: base + 10, fn: () => { const n = { k, title: card.el.title }; n.contains = (x) => x === n; card.el = n; } });   // LinkedIn redraws the clicked card
    const apply = { u: () => (page.id = j.id), t: () => (page.title = j.title), s: () => { page.text = j.text; page.paneTitle = j.title; page.paneSig = "header of " + j.id; } };
    [...order].forEach((ch, i) => timeline.push({ at: base + 50 + delays[i], fn: apply[ch] }));
    return card;
  }
  return { page, tr, run, open, wrong, now: () => t };
}
const ORDERS = ["uts", "ust", "tus", "tsu", "sut", "stu"];
const DELAYS = [[0, 0, 0], [0, 300, 700], [0, 700, 1500], [300, 0, 900], [900, 100, 0], [0, 1500, 300]];

test("any order and delay of the address, tab title and description updates: never a wrong card, and the clicked card ends up right", () => {
  for (const order of ORDERS) for (const delays of DELAYS) for (const [from, to] of [["A", "C"], ["C", "A"], ["A", "B"], ["B", "A"], ["D", "A"], ["A", "D"]]) {
    const w = world();
    w.open(from, "uts", [0, 0, 0]); w.run(w.now() + 3000);
    const card = w.open(to, order, delays); w.run(w.now() + 5000);
    const label = `${from}->${to} order=${order} delays=${delays}`;
    assert.deepEqual(w.wrong, [], "wrong card result: " + label);
    const shown = w.tr.cardLines(card.el);
    if (JOBS[to].flag) assert.deepEqual(shown, ["flag:" + JOBS[to].text], "clicked flagged card should be orange: " + label);
    else assert.equal(shown, null, "clicked plain card must not be orange: " + label);
  }
});

test("two cards with the same title: only the clicked one gets the result, in either order", () => {
  for (const [first, second] of [["A", "B"], ["B", "A"]]) {
    const w = world();
    w.open(first, "uts", [0, 0, 0]); w.run(w.now() + 3000);
    w.open(second, "uts", [0, 200, 400]); w.run(w.now() + 4000);
    assert.deepEqual(w.wrong, []);
    const cardOf = (k) => w.page.cards.find((c) => c.k === k).el;
    assert.deepEqual(w.tr.cardLines(cardOf("A")), ["flag:" + JOBS.A.text]);
    assert.equal(w.tr.cardLines(cardOf("B")), null);
  }
});

test("LinkedIn redraws the clicked card right after the click: still tied to the right card", () => {
  for (const order of ORDERS) {
    const w = world();
    w.open("D", "uts", [0, 0, 0]); w.run(w.now() + 3000);
    const card = w.open("A", order, [0, 400, 900], { redraw: true }); w.run(w.now() + 5000);
    assert.deepEqual(w.wrong, [], order);
    assert.deepEqual(w.tr.cardLines(card.el), ["flag:" + JOBS.A.text], order);
  }
});

test("rapid double click: the first job's late description is not given to the second job", () => {
  const w = world();
  w.open("D", "uts", [0, 0, 0]); w.run(w.now() + 3000);
  w.open("C", "uts", [0, 0, 2500]);            // C's description is slow
  w.run(w.now() + 200);
  w.open("B", "uts", [0, 0, 100]);             // the person clicks B before C's text has arrived
  w.run(w.now() + 6000);
  assert.deepEqual(w.wrong, []);
});

test("an identical repost (same text as the previous job) is accepted after a short wait, not forever", () => {
  const w = world();
  JOBS.B.text = JOBS.A.text;                   // B is a word-for-word repost of A
  FLAGGED.add(JOBS.A.text);
  try {
    w.open("A", "uts", [0, 0, 0]); w.run(w.now() + 3000);
    const card = w.open("B", "uts", [0, 0, 0]); w.run(w.now() + 4000);
    assert.deepEqual(w.tr.cardLines(card.el), ["flag:" + JOBS.A.text]);
  } finally { JOBS.B.text = "Job B text. Plain description with nothing special."; }
});

test("no click (page opened on a job): a card is used only when it is the single card with that title", () => {
  const w = world();
  w.page.id = JOBS.C.id; w.page.title = JOBS.C.title; w.page.text = JOBS.C.text; w.page.paneTitle = JOBS.C.title; w.page.paneSig = "header of " + JOBS.C.id;
  w.run(2000);
  assert.deepEqual(w.tr.cardLines(w.page.cards.find((c) => c.k === "C").el), ["flag:" + JOBS.C.text]);
  const w2 = world();                          // A and B share a title: nothing may be guessed
  w2.page.id = JOBS.A.id; w2.page.title = JOBS.A.title; w2.page.text = JOBS.A.text; w2.page.paneTitle = JOBS.A.title; w2.page.paneSig = "header of " + JOBS.A.id;
  w2.run(2000);
  for (const k of ["A", "B"]) assert.equal(w2.tr.cardLines(w2.page.cards.find((c) => c.k === k).el), null);
  assert.deepEqual(w2.page.last.lines, ["flag:" + JOBS.A.text], "the detail pane still gets its result");
});

test("the tracker asks for re-checks only while it is waiting, and gives up after a while", () => {
  const w = world();
  w.open("A", "uts", [0, 0, 20000]);           // the description never arrives in time
  w.run(w.now() + 3000);
  assert.equal(w.page.last.wait, true);
  w.run(w.now() + 10000);
  assert.equal(w.page.last.wait, false);
});

test("a redraw that briefly hides the card's title never moves the result to another card with the same title (seen on real LinkedIn)", () => {
  const w = world();
  const cardA = w.open("A", "uts", [0, 0, 0]); w.run(w.now() + 3000);
  const cardB = w.page.cards.find((c) => c.k === "B");
  assert.deepEqual(w.tr.cardLines(cardA.el), ["flag:" + JOBS.A.text]);
  const realTitle = cardA.el.title;
  cardA.el.title = "";                         // the selected card is mid-redraw: no title for a moment
  w.run(w.now() + 4000);                       // long enough for the click to be old news
  cardA.el.title = realTitle;                  // redraw finished
  w.run(w.now() + 3000);
  assert.deepEqual(w.wrong, []);
  assert.equal(w.tr.cardLines(cardB.el), null, "the same-title card must not take it");
  assert.deepEqual(w.tr.cardLines(cardA.el), ["flag:" + JOBS.A.text], "the card is orange again once it shows its title");
});

test("clicking the job that is already open puts the result on the clicked card, after a short wait", () => {
  const w = world();
  w.page.cards = w.page.cards.filter((c) => c.k !== "A");      // only the duplicate B is in the list when the page is opened on job A
  w.page.id = JOBS.A.id; w.page.title = JOBS.A.title; w.page.text = JOBS.A.text; w.page.paneTitle = JOBS.A.title; w.page.paneSig = "header of " + JOBS.A.id;
  w.run(2000);
  const cardB = w.page.cards.find((c) => c.k === "B");
  assert.deepEqual(w.tr.cardLines(cardB.el), ["flag:" + JOBS.A.text], "(guessed while it was the only one: unavoidable)");
  const cardA = { k: "A", title: JOBS.A.title }; cardA.contains = (n) => n === cardA;
  w.page.cards.unshift({ k: "A", el: cardA, name: "Acme" });   // the real card for the open job appears in the list
  w.tr.click(w.page.cards, cardA, w.page.id);                  // and the person clicks it
  w.run(w.now() + 400);
  assert.equal(w.page.last.wait, true, "asks to be checked again");
  w.run(w.now() + 3000);
  assert.deepEqual(w.tr.cardLines(cardA), ["flag:" + JOBS.A.text]);
  assert.equal(w.tr.cardLines(cardB.el), null);
});
