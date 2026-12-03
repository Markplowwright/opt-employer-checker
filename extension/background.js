// Looks up employers for the content script. Runs in the service worker so the memory cache is shared by all tabs
// and the disk cache (Cache Storage) survives restarts. Only a short hash prefix leaves the browser, never the name.
// Also owns the optional Handshake permission: the page scripts for Handshake are registered only while the person
// has turned Handshake on, and removed when they turn it off.
import { createShardClient2 } from "./lib/shards2.js";

const BASE = "https://markplowwright.github.io/opt-employer-checker/";   // About page and privacy policy
const DATA = BASE + "v2/";                                               // format-2 data; the root tree is format 1, kept for older versions
const HS_ORIGIN = "https://app.joinhandshake.com/*";
const HS_SCRIPT = { id: "handshake", matches: [HS_ORIGIN], js: ["content/view.js", "content/ui.js", "content/handshake.js", "content/main.js"], runAt: "document_idle", persistAcrossSessions: true };
const STATE_KEY = "opt105";                                              // "what's new" state shared with the page script
let clientPromise = null;

function getClient() {
  if (!clientPromise) {
    caches.delete("opt-shards-v1").catch(() => {});   // format-1 shards from earlier versions; no longer used
    clientPromise = caches.open("opt-shards-v2").then((cache) => createShardClient2({ base: DATA, cache }));
  }
  return clientPromise;
}

// ---- Handshake (optional) ----
const touchesHandshake = (p) => !!(p && Array.isArray(p.origins) && p.origins.includes(HS_ORIGIN));

async function setState(patch) {
  try {
    const cur = (await chrome.storage.local.get(STATE_KEY))[STATE_KEY] || {};
    await chrome.storage.local.set({ [STATE_KEY]: { ...cur, ...patch } });
  } catch (e) { /* best effort */ }
}

// Make the registered scripts match the permission. Returns whether Handshake is on.
async function syncHandshake() {
  try {
    const on = await chrome.permissions.contains({ origins: [HS_ORIGIN] });
    const have = (await chrome.scripting.getRegisteredContentScripts({ ids: [HS_SCRIPT.id] })).length > 0;
    if (on && !have) await chrome.scripting.registerContentScripts([HS_SCRIPT]);
    if (!on && have) await chrome.scripting.unregisterContentScripts({ ids: [HS_SCRIPT.id] });
    return on;
  } catch (e) { return false; }
}

// Registered scripts only run on the next page load, so also start them in Handshake tabs that are already open.
async function injectOpenTabs() {
  try {
    const tabs = await chrome.tabs.query({ url: HS_ORIGIN });
    for (const t of tabs) chrome.scripting.executeScript({ target: { tabId: t.id }, files: HS_SCRIPT.js }).catch(() => {});
  } catch (e) { /* best effort */ }
}

const older = (v, than) => {
  const a = String(v || "0").split(".").map(Number), b = than.split(".").map(Number);
  for (let i = 0; i < 3; i++) { if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) < (b[i] || 0); }
  return false;
};

chrome.permissions.onAdded.addListener(async (p) => {
  if (!touchesHandshake(p)) return;
  await syncHandshake();
  await setState({ notice: "done" });
  await injectOpenTabs();
});
chrome.permissions.onRemoved.addListener((p) => { if (touchesHandshake(p)) syncHandshake(); });
chrome.runtime.onStartup.addListener(() => { syncHandshake(); });
chrome.runtime.onInstalled.addListener(async (d) => {
  const on = await syncHandshake();                 // an update clears registered scripts, so put them back
  // One-time blue line in the panel. People who had an older version see "New: Handshake support" with a pulse;
  // a fresh install sees "Handshake support" with no pulse (nothing has changed for someone who just arrived).
  if (!on && d && d.reason === "update" && older(d.previousVersion, "1.0.5")) await setState({ notice: "show", fresh: false });
  if (!on && d && d.reason === "install") await setState({ notice: "show", fresh: true });
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === "openWhatsNew") {         // the permission prompt must come from an extension page, not from LinkedIn
    chrome.tabs.create({ url: chrome.runtime.getURL("whatsnew.html") });
    return false;
  }
  if (!msg || msg.type !== "lookup" || !Array.isArray(msg.names)) return false;
  getClient()
    .then((c) => c.lookupMany(msg.names.slice(0, 60).map(String)))
    .then((map) => sendResponse({ results: Object.fromEntries(map) }))
    .catch(() => sendResponse({ results: null }));
  return true; // keep the channel open for the async answer
});

// The toolbar icon opens the data site's About page (what it does, data date and sources, privacy).
chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: BASE }));
