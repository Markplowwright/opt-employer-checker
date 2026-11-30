// Finds sentences in a job posting that state a U.S. citizenship, green card or security clearance
// requirement, so the panel can quote them. Pure function of text: no DOM, easy to test.
// It works from a SHORT LIST OF EXACT PHRASES, not broad keywords: anything that does not match one
// of them (for example "corporate citizenship", "paid time off") is never looked at. It never labels or
// judges a sentence; it only returns the posting's own words. No match = nothing shown.
// Deliberately NOT included: "U.S. person", export control, sponsorship, E-Verify, OPT, generic
// "authorized to work". (Decided with Mark, 2026-11-30.)
(function (root) {
  var US = "(?:u\\.?\\s?s\\.?a?\\.?|united states)";
  var CLEAR = "(?:top[- ]secret|secret|(?<![a-z])ts\\/sci|security|confidential|public trust|dod)";
  var PHRASES = [
    // citizenship
    new RegExp("\\bmust (?:be|have|hold|possess)(?: an?)?(?: \\([ivx]+\\))?(?: valid)? " + US + " citizen(?:s|ship)?\\b", "i"),
    new RegExp("(?<!non-)(?<!non )\\b" + US + " citizen(?:s|ship)?(?: status)?(?:\\s*\\([^)]*\\))?\\s*(?:is |are |will be |may be )?(?:required|needed|mandatory|only)\\b", "i"),
    new RegExp("\\brequires?\\b[^\\n]{0,40}\\b" + US + " citizen(?:s|ship)\\b", "i"),
    new RegExp("\\bonly (?:be )?(?:granted )?(?:to )?(?:be )?(?:citizens of the " + US + "|" + US + " citizens)\\b", "i"),
    new RegExp("\\b(?:be|is|are) (?:a )?citizens? of the " + US + "\\b", "i"),
    // green card, in the same sentences as citizenship
    new RegExp("\\b" + US + " citizens?\\s*(?:or|and|\\/)\\s*(?:" + US + " )?(?:lawful )?(?:permanent residents?|green card)", "i"),
    new RegExp("\\b(?:green card|permanent resident)s?(?: holders?)?\\s*(?:is |are )?(?:required|only)\\b", "i"),
    // security clearance
    new RegExp("\\bclearance\\b[^\\n]{0,30}\\b(?:required|needed|mandatory)\\b", "i"),
    new RegExp("\\b(?:required|needed|must (?:have|hold|possess|obtain|maintain)|ability to (?:obtain|maintain|hold)|able to (?:obtain|maintain|hold)|eligible (?:for|to obtain)|active|current|interim)\\b[^\\n]{0,80}\\b" + CLEAR + " clearance", "i"),
    new RegExp("\\brequires?\\b[^\\n]{0,60}\\b" + CLEAR + " clearance", "i"),
    new RegExp("\\b(?:obtain|maintain|hold|possess)\\b[^\\n]{0,80}\\b" + CLEAR + " clearance", "i")
  ];
  // "Clearance required: None" and similar say the opposite of a requirement.
  var NEGATED = /clearance[^\\n]{0,20}\b(?:required|needed)\W{0,3}(?:none|no|n\/a)\b|\bno (?:security )?clearance\b|clearance (?:is )?not (?:required|needed)/i;
  // Equal-opportunity and pay-factor boilerplate is never a requirement.
  var SKIP = /without regard|regardless of|discriminat|equal (employment )?opportunit|\bEEO\b|protected (class|veteran|status)|affirmative action|determined by|based on factors/i;

  function matches(s) {
    for (var i = 0; i < PHRASES.length; i++) if (PHRASES[i].test(s)) return true;
    return false;
  }

  function findEvidence(text) {
    var parts = String(text || "").split(/\n+|(?<=[a-z0-9\)][.!?])\s+(?=[A-Z])/);
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var s = parts[i].trim();
      // very long comma lists are keyword spam, not a requirement sentence
      if (s.length > 12 && s.split(",").length < 9 && matches(s) && !SKIP.test(s) && !NEGATED.test(s) && out.indexOf(s) < 0) out.push(s);
    }
    return out;
  }

  var api = { findEvidence: findEvidence };
  root.OptPosting = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
