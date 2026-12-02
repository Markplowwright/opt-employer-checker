import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { findEvidence } = require("../content/posting.js");

const hit = (s) => assert.equal(findEvidence(s).length, 1, "should quote: " + s);
const silent = (s) => assert.deepEqual(findEvidence(s), [], "should stay silent: " + s);

test("U.S. citizenship statements are quoted", () => {
  hit("Must be a U.S. Citizen.");
  hit("All candidates must be U.S. citizens.");
  hit("You must be a United States Citizen.");
  hit("U.S. citizenship is required for this position.");
  hit("US Citizenship Required: Yes");
  hit("U.S. citizens only.");
  hit("This position requires U.S. citizenship.");
  hit("U.S. Citizenship may be required for this position.");
  hit("Please note that this requirement applies only to citizens of the United States.");
  hit("Security clearances may only be granted to U.S. citizens.");
  hit("Applicant must be a (i) U.S. citizen or national, (ii) other listed category.");
});

test("citizenship and green card statements are quoted together", () => {
  hit("Must be a US Citizen or Permanent Resident.");
  hit("Candidate must be a U.S. citizen or green card holder.");
  hit("Open to U.S. citizens and permanent residents only.");
  hit("Green card holders only.");
});

test("security clearance statements are quoted", () => {
  hit("Active Secret security clearance required.");
  hit("Clearance Required: Active Top Secret");
  hit("This position requires an active U.S. Top Secret Security Clearance.");
  hit("This position will require a government security clearance.");
  hit("Ability to obtain and maintain a Secret U.S. Security Clearance.");
  hit("Must have an active TS/SCI clearance to start.");
  hit("Must be eligible for a DoD security clearance.");
  hit("Obtain and maintain a Department of Defense security clearance.");
});

test("long agency names between the verb and the clearance are still found", () => {
  hit("Ability to obtain and maintain a United States Government Department of Defense Security Clearance (active clearances preferred).");
  hit("Must be able to obtain a Department of Energy L or Q-level security clearance.");
  hit("Ability to obtain and maintain a U.S. Department of Homeland Security Top Secret clearance.");
  hit("Must hold an active U.S. Department of War Secret clearance at the start of employment.");
  hit("Applicants must be eligible to obtain a Department of State public trust clearance.");
});

test("look-alike wording stays silent", () => {
  silent("Embraces values and obligations beyond that of a private citizen including ethical duties.");
  silent("A portion of our profits is used to support Chickasaw citizens.");
  silent("Demonstrate corporate citizenship by following company directives and standards.");
  silent("Medical clearance and participation in the medical surveillance program.");
  silent("Coordinate shipping schedules, customs clearance, and import documentation.");
  silent("Experience with environmental clearance requirements for energy sites.");
  silent("Our Associate degree in Arts/Sciences or a related field is required.");
  silent("Jacobs has a U.S. Personalized Paid Time Off policy for full-time employees.");
  silent("Non-U.S. citizens are required to provide information for federal approval.");
  silent("You will manage secrets in a vault such as Secret Manager and rotate keys.");
});

test("negated clearance wording stays silent", () => {
  silent("Minimum Clearance Required None");
  silent("No security clearance required.");
  silent("A security clearance is not required for this role.");
});

test("topics outside the agreed scope stay silent", () => {
  silent("A U.S. Person as defined by export control regulations is required.");
  silent("This position requires access to U.S. export-controlled information.");
  silent("We are unable to sponsor visas for this position.");
  silent("Candidates must be authorized to work in the United States.");
  silent("The company participates in E-Verify.");
  silent("Applications from individuals on F-1 OPT are welcome.");
  silent("Notice: Employee Polygraph Protection Act.");
});

test("equal-opportunity, pay and keyword-spam text stays silent", () => {
  silent("We consider all applicants without regard to race, religion, citizenship status, or veteran status.");
  silent("We do not discriminate on the basis of citizenship, national origin, or protected status.");
  silent("Pay is determined by experience, education, location, and security clearance level.");
  silent("Help Desk, IT Support, Desktop Support, Secret Clearance, Cleared Jobs, Service Desk, Tier 1, Tier 2, Technician, Analyst");
});

test("empty or irrelevant text returns nothing", () => {
  assert.deepEqual(findEvidence(""), []);
  assert.deepEqual(findEvidence(null), []);
  silent("We are looking for a friendly support specialist to join our team in Brooklyn.");
});

test("each sentence is quoted once, in order", () => {
  const text = "Must be a U.S. Citizen.\nThis position requires an active Top Secret clearance. This position requires an active Top Secret clearance.\nThanks for reading.";
  assert.deepEqual(findEvidence(text), [
    "Must be a U.S. Citizen.",
    "This position requires an active Top Secret clearance.",
  ]);
});

test("plain sentences with 'submit for', 'level' and 'w/SCI' are quoted", () => {
  hit("You must be able and willing to submit for a U.S. security clearance.");
  hit("Ability and willingness to submit for a U.S. security clearance");
  hit("Must be able to obtain at least a Secret level clearance.");
  hit("Employee must be able to obtain and maintain a Top-Secret w/SCI clearance.");
  hit("Failure to obtain and maintain the required level of clearance may result in withdrawal of the offer.");
  hit("Ability to obtain SCI and successfully pass a polygraph.");
  hit("We are looking for a Secret Cleared Test Engineer.");
  hit("This role is subject to U.S. citizenship and security clearance requirements.");
});

test("fragments from requirement lists are quoted", () => {
  hit("U.S. Citizen with an active TS/SCI with Polygraph");
  hit("US Citizen with a minimum DoD Secret clearance and the ability to retain it");
  hit("Clearance: SECRET");
  hit("Security Clearance: TS/SCI with polygraph");
  hit("Clearance Level: Top Secret");
  hit("DoD Clearance: Secret");
  hit("Clearance Level Must Be Able to Obtain TS/SCI");
  hit("Security clearance (Secret or higher)");
  hit("Active Secret clearance");
  hit("TS/SCI clearance");
  hit("DoD Top Secret clearance");
  hit("Active Top Secret (TS)");
  hit("TS/SCI with Polygraph");
});

test("bare headings and lone words stay silent", () => {
  silent("Clearance:");
  silent("Security Clearance Type:");
  silent("Clearance Level Must Currently Possess:");
  silent("Security Clearance Status:");
  // (a lone "US Citizen" / "U.S. Citizenship" line is now quoted: decided with Mark 2026-12-02, see the Northrop test below)
  silent("Top Secret");
  silent("Clearance Requirements");
  silent("Learn more about the background check process for Security Clearances.");
  silent("The agency handles and adjudicates the security clearance process.");
});

test("wishes (preferred, desired) are not requirements", () => {
  silent("An active Secret clearance is preferred.");
  silent("Active Security Clearance and DHS Suitability are preferred.");
  silent("Security Clearance: Top Secret Clearance desired");
  silent("Secret clearance is a plus.");
  hit("Ability to obtain and maintain a Secret clearance (active clearances preferred).");
});

test("Northrop-style template: 'CLEARANCE REQUIRED FOR START: No' is not evidence; the plain 'US citizenship' bullet is", () => {
  const text = [
    "RELOCATION ASSISTANCE: No relocation assistance available",
    "CLEARANCE REQUIRED FOR START: No",
    "CLEARANCE TYPE: None",
    "Northrop Grumman Mission Systems is seeking an Electronics Technician to join our team in Buffalo, New York.",
    "Basic Qualifications",
    "High School diploma or equivalent",
    "Ability to work in a team environment",
    "US citizenship",
    "Preferred Qualifications",
    "Hands-on use of the drawings, wire lists, source control drawings, or test procedures.",
  ].join("\n");
  assert.deepEqual(findEvidence(text), ["US citizenship"]);
  assert.deepEqual(findEvidence("CLEARANCE REQUIRED FOR START: Yes\nCLEARANCE TYPE: Secret"), ["CLEARANCE REQUIRED FOR START: Yes", "CLEARANCE TYPE: Secret"]);
  assert.deepEqual(findEvidence("Requirements\nU.S. Citizen\nStrong communication skills and teamwork."), ["U.S. Citizen"]);
  assert.deepEqual(findEvidence("We value corporate citizenship\nUS citizenship tests are not needed for our team here"), []);
});

test("real misses from the 2026-12-02 batch: TS/SCI without the word clearance, slash lists, DHS Entrance on Duty, 'must be a U.S. person'", () => {
  hit("Must have a current/active TS/SCI w/ Poly");
  hit("Must have a current/active TS/SCI with Polygraph.");
  hit("U.S. Top Secret/Secret clearance..");
  hit("Ability to obtain and maintain a DHS Entrance on Duty (EOD).");
  hit("Must be a U.S. person able to receive export-controlled information.");
  silent("Must have secret sauce for our team and a great attitude to learn.");
  silent("Our export controlled products ship worldwide to many customers every day.");
  // Leidos 10 CFR Part 810: eligibility "may include" citizen, green card or other categories, so it is not a clear citizenship requirement
  silent("To be eligible for the required access, candidates must meet client’s Part 810 requirements, which may include being a U.S. citizen or national, a non-conditional U.S. lawful permanent resident (Green Card holder), a qualifying Protected Individual.");
});
