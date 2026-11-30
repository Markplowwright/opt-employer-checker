// Finds the sentences in a job posting that state a citizenship, security-clearance or US-person
// (export-control) requirement, so the panel can quote them. Pure function of text: no DOM, easy to test.
// It never labels or judges a sentence; it only returns the posting's own words. No match = nothing shown.
// Scope (decided with Mark): citizenship, clearance, US person / export control. Sponsorship, E-Verify,
// OPT and generic "authorized to work" wording are deliberately NOT included.
(function (root) {
  var TRIGGER = /(?<!private )(?<!corporate )citizen(?!s\b)|\b(u\.?s\.?|american) citizens\b|\bbe (a )?citizens\b|citizens of the (united states|u\.?s\.?)|(?<!medical |customs |environmental )clearance|\bsecret (security|level)|top secret|\bts\/sci|\bsci\/sap|polygraph(?! protection)|\bsci\b eligib|public trust|\bu\.?s\.? persons?\b|export[- ]control|\bITAR\b|access to (?<!un)classified|(?<!un)classified (information|material)|proof of[^.]{0,30}citizenship|\bu\.?s\.? residency|(subject to|government|federal|favorable) (a )?security investigations?|national security (position|clearance)/i;
  // Equal-opportunity and pay-factor boilerplate often mentions citizenship or clearance without requiring either.
  var SKIP = /without regard|regardless of|discriminat|equal (employment )?opportunit|\bEEO\b|protected (class|veteran|status)|affirmative action|determined by|based on factors/i;

  function findEvidence(text) {
    var parts = String(text || "").split(/\n+|(?<=[a-z0-9\)][.!?])\s+(?=[A-Z])/);
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var s = parts[i].trim();
      // very long comma lists are keyword spam, not a requirement sentence
      if (s.length > 12 && s.split(",").length < 9 && TRIGGER.test(s) && !SKIP.test(s) && out.indexOf(s) < 0) out.push(s);
    }
    return out;
  }

  var api = { findEvidence: findEvidence };
  root.OptPosting = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
