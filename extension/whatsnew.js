// The "What's new" page. The permission prompt has to be started from an extension page, so the button lives here.
const ORIGINS = ["https://app.joinhandshake.com/*"];
const $ = (id) => document.getElementById(id);

async function refresh() {
  let on = false;
  try { on = await chrome.permissions.contains({ origins: ORIGINS }); } catch (e) { /* treated as off */ }
  $("off").hidden = on;
  $("on").hidden = !on;
}

$("turnOn").addEventListener("click", async () => {
  $("msg").textContent = "";
  try {
    const ok = await chrome.permissions.request({ origins: ORIGINS });
    if (!ok) $("msg").textContent = "Handshake stays off. You can turn it on any time from this page.";
  } catch (e) { $("msg").textContent = "Chrome could not show the permission prompt. Please try again."; }
  refresh();
});
$("turnOff").addEventListener("click", async () => {
  $("msg").textContent = "";
  try { await chrome.permissions.remove({ origins: ORIGINS }); } catch (e) { $("msg").textContent = "Could not turn it off. Use chrome://extensions, Details, Site access."; }
  refresh();
});
chrome.permissions.onAdded.addListener(refresh);
chrome.permissions.onRemoved.addListener(refresh);
refresh();
