// The service worker's Handshake logic, run against a fake chrome object.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const root = new URL("../", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", root), "utf8"));

function fakeChrome(granted) {
  const c = { registered: [], store: {}, listeners: {}, injected: [], tabsOpened: [], granted };
  const ev = (name) => ({ addListener: (f) => { c.listeners[name] = f; } });
  c.api = {
    permissions: { contains: async () => c.granted, onAdded: ev("added"), onRemoved: ev("removed") },
    scripting: {
      getRegisteredContentScripts: async () => c.registered,
      registerContentScripts: async (s) => { c.registered.push(...s); },
      unregisterContentScripts: async () => { c.registered.length = 0; },
      executeScript: async (o) => { c.injected.push(o); }
    },
    tabs: { query: async () => [{ id: 5 }], create: (o) => c.tabsOpened.push(o.url) },
    storage: { local: { get: async (k) => ({ [k]: c.store[k] }), set: async (o) => Object.assign(c.store, o) } },
    runtime: { onStartup: ev("startup"), onInstalled: ev("installed"), onMessage: ev("message"), getURL: (p) => "chrome-extension://x/" + p },
    action: { onClicked: ev("clicked") }
  };
  return c;
}
let n = 0;
async function boot(granted) {
  const c = fakeChrome(granted);
  globalThis.chrome = c.api;
  globalThis.caches = { delete: async () => true, open: async () => ({}) };
  await import("../background.js?" + (n++));
  return c;
}

test("an update from 1.0.4 with Handshake off sets the one-time notice and registers nothing", async () => {
  const c = await boot(false);
  await c.listeners.installed({ reason: "update", previousVersion: "1.0.4" });
  assert.equal(c.store.opt105.notice, "show");
  assert.equal(c.registered.length, 0);
});
test("an update from 1.0.5 or later sets no notice", async () => {
  const c = await boot(false);
  await c.listeners.installed({ reason: "update", previousVersion: "1.0.5" });
  assert.equal(c.store.opt105, undefined);
});
test("a fresh install gets the notice marked fresh (plain wording, no pulse); an update gets it marked not fresh", async () => {
  const c = await boot(false);
  await c.listeners.installed({ reason: "install" });
  assert.deepEqual(c.store.opt105, { notice: "show", fresh: true });
  await c.listeners.installed({ reason: "update", previousVersion: "1.0.4" });
  assert.deepEqual(c.store.opt105, { notice: "show", fresh: false });
});
test("a fresh install with Handshake already allowed sets no notice", async () => {
  const c = await boot(true);
  await c.listeners.installed({ reason: "install" });
  assert.equal(c.store.opt105, undefined);
});
test("turning Handshake on registers the page scripts, marks the notice done and starts them in open tabs", async () => {
  const c = await boot(true);
  await c.listeners.added({ origins: ["https://app.joinhandshake.com/*"] });
  assert.equal(c.registered.length, 1);
  assert.deepEqual(c.registered[0].js, ["content/view.js", "content/ui.js", "content/handshake.js", "content/main.js"]);
  assert.equal(c.store.opt105.notice, "done");
  assert.equal(c.injected.length, 1);
  assert.equal(c.injected[0].target.tabId, 5);
});
test("other permissions do nothing; turning Handshake off removes the scripts", async () => {
  const c = await boot(true);
  await c.listeners.added({ origins: ["https://example.com/*"] });
  assert.equal(c.registered.length, 0);
  await c.listeners.added({ origins: ["https://app.joinhandshake.com/*"] });
  c.granted = false;
  await c.listeners.removed({ origins: ["https://app.joinhandshake.com/*"] });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(c.registered.length, 0);
});
test("after an update with Handshake already on, the scripts are put back and no notice is set", async () => {
  const c = await boot(true);
  await c.listeners.installed({ reason: "update", previousVersion: "1.0.4" });
  assert.equal(c.registered.length, 1);
  assert.equal(c.store.opt105, undefined);
});
test("the page script's 'Turn on' message opens the What's new page", async () => {
  const c = await boot(false);
  const r = c.listeners.message({ type: "openWhatsNew" }, {}, () => {});
  assert.equal(r, false);
  assert.deepEqual(c.tabsOpened, ["chrome-extension://x/whatsnew.html"]);
});

test("manifest: Handshake is optional only, so an update cannot disable the extension for existing users", () => {
  assert.equal(manifest.version, "1.0.5");
  assert.deepEqual(manifest.optional_host_permissions, ["https://app.joinhandshake.com/*"]);
  assert.deepEqual(manifest.host_permissions, ["https://markplowwright.github.io/*"]);
  assert.deepEqual([...manifest.permissions].sort(), ["scripting", "storage"]);   // neither shows an install warning
  for (const cs of manifest.content_scripts) for (const m of cs.matches) assert.ok(!/joinhandshake/.test(m), "Handshake must not be a static content script");
  assert.ok(manifest.description.length <= 132);
  for (const f of ["whatsnew.html", "whatsnew.js", "content/handshake.js"]) assert.ok(existsSync(new URL(f, root)), f);
});
