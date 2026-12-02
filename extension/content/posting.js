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
  // a clearance word may be followed by "level" or "w/SCI" ("Secret level clearance", "Top-Secret w/SCI clearance")
  var CLR = CLEAR + "(?:[- ]level)?(?:\\s*(?:w\\/|with )\\s*sci)?";
  var LEVEL = "(?:top[- ]secret|secret|ts\\/sci|confidential|public trust)";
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
    new RegExp("\\b(?:required|needed|must (?:have|hold|possess|obtain|maintain)|ability to (?:obtain|maintain|hold)|able to (?:obtain|maintain|hold)|eligible (?:for|to obtain)|active|current|interim)\\b[^\\n]{0,80}\\b" + CLR + " clearance", "i"),
    new RegExp("\\brequires?\\b[^\\n]{0,60}\\b" + CLR + " clearance", "i"),
    new RegExp("\\b(?:obtain|maintain|hold|possess)\\b[^\\n]{0,80}\\b" + CLR + " clearance", "i"),
    new RegExp("\\b(?:obtain|maintain|hold|possess)\\b[^\\n]{0,60}\\blevel of (?:security )?clearance", "i"),
    new RegExp("\\bsubmit (?:for|to)\\b[^\\n]{0,40}\\bclearance\\b", "i"),
    new RegExp("\\b(?:obtain|maintain|hold)\\b[^\\n]{0,40}\\b(?:ts\\/sci|sci)\\b", "i"),
    new RegExp("\\b" + LEVEL + "[- ]cleared\\b", "i"),
    new RegExp("\\bsubject to\\b[^\\n]{0,20}\\b" + US + " citizenship\\b", "i"),
    // fragments: "U.S. citizen with an active TS/SCI", "Clearance: SECRET", "Security clearance (Secret or higher)"
    new RegExp("\\b" + US + " citizen(?:s|ship)? with\\b[^\\n]{0,40}\\b(?:" + LEVEL + "|clearance)", "i"),
    new RegExp("\\b(?:security )?clearance(?: (?:level|type))?\\s*:\\s*(?:minimum of )?(?:an? )?(?:active |current )?(?:" + LEVEL + "|q\\b)", "i"),
    new RegExp("\\bclearance level must\\b[^\\n]{0,30}\\b" + LEVEL, "i"),
    new RegExp("\\bsecurity clearance \\(" + LEVEL, "i"),
    // "Must have a current/active TS/SCI w/ Poly" (no word "clearance")
    new RegExp("\\bmust (?:have|hold|possess|obtain|maintain)\\b[^\\n]{0,40}\\b(?:active|current|valid|existing)\\b[^\\n]{0,20}\\b(?:ts\\s*\\/\\s*sci|top[- ]secret|secret|public trust)\\b", "i"),
    // DHS "Entrance on Duty": a federal suitability check that needs U.S. citizenship (decided with Mark 2026-12-02)
    new RegExp("\\bentrance on duty\\b", "i"),
    // "Must be a U.S. person (able to receive export-controlled information)": F-1/OPT holders are not U.S. persons (decided with Mark 2026-12-02)
    new RegExp("\\bmust (?:be|qualify as) an? " + US + " person\\b", "i")
  ];
  // Short stand-alone lines from requirement lists: "Secret clearance", "Active Top Secret", "TS/SCI with Polygraph".
  var SHORT = [
    new RegExp("^\\W*(?:(?:an?|active|current|valid|dod|u\\.?s\\.?|minimum(?: of an?)?)\\s+)*" + LEVEL + "(?:\\s*\\/\\s*" + LEVEL + ")*(?: \\(ts\\))?\\s+(?:security\\s+)?clearance\\b", "i"),
    new RegExp("^\\W*(?:active|current)\\s+(?:top[- ]secret(?: \\(ts\\))?|secret|ts\\/sci)\\W*$", "i"),
    new RegExp("^\\W*(?:(?:existing|current|active)\\s+)?(?:top[- ]secret|secret|ts)\\s*\\/?\\s*sci\\b[^\\n]{0,30}\\b(?:polygraph|poly)\\b", "i"),
    // a requirements-list bullet that is just "US citizenship" / "U.S. citizen"
    new RegExp("^\\W*" + US + " citizen(?:s|ship)?\\W*$", "i")
  ];
  // Wishes, not requirements: "Top Secret clearance desired". Kept out unless the line also says required/must/ability to.
  var WISH = /\b(?:preferred|desired|a plus|nice to have|bonus)\b/i;
  var MUST = /\b(?:required|must|ability to|able to|eligible)\b/i;
  // "Clearance required: None" and similar say the opposite of a requirement.
  var NEGATED = /clearance[^\n]{0,40}:\s*(?:no|none|n\/a|not required)\W*$|clearance[^\n]{0,20}\b(?:required|needed)\W{0,3}(?:none|no|n\/a)\b|\bno (?:security )?clearance\b|clearance (?:is )?not (?:required|needed)/i;
  // Equal-opportunity and pay-factor boilerplate is never a requirement.
  var SKIP = /without regard|regardless of|discriminat|equal (employment )?opportunit|\bEEO\b|protected (class|veteran|status)|affirmative action|determined by|based on factors/i;

  function matches(s) {
    for (var i = 0; i < PHRASES.length; i++) if (PHRASES[i].test(s)) return true;
    if (s.length <= 70) for (var j = 0; j < SHORT.length; j++) if (SHORT[j].test(s)) return true;
    return false;
  }

  function findEvidence(text) {
    var parts = String(text || "").split(/\n+|(?<=[a-z0-9\)][.!?])\s+(?=[A-Z])/);
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var s = parts[i].trim();
      // very long comma lists are keyword spam, not a requirement sentence
      if (s.length > 8 && s.split(",").length < 9 && matches(s) && !SKIP.test(s) && !NEGATED.test(s) && !(WISH.test(s) && !MUST.test(s)) && out.indexOf(s) < 0) out.push(s);
    }
    return out;
  }

  var api = { findEvidence: findEvidence };
  root.OptPosting = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
