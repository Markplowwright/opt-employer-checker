// TEST BUILDS ONLY. Never part of the Store zip (store/build-zip.sh does not include it, and manifest.json does not load it).
// Prints one "[OPT] ..." line per decision the page script makes, to the page's DevTools console. No job text, nothing is sent anywhere.
(function (root) {
  root.OptDebug = { log: function (m) { try { console.log("[OPT] " + m); } catch (e) { /* ignore */ } } };
  try { console.log("[OPT] debug build loaded"); } catch (e) { /* ignore */ }
})(typeof globalThis !== "undefined" ? globalThis : this);
