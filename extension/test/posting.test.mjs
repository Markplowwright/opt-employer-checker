import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { findEvidence } = require("../content/posting.js");

const hit = (s) => assert.equal(findEvidence(s).length, 1, "should quote: " + s);
const silent = (s) => assert.deepEqual(findEvidence(s), [], "should stay silent: " + s);

test("citizenship statements are quoted", () => {
  hit("Must be a U.S. Citizen.");
  hit("All candidates must be U.S. citizens.");
  hit("Applicants must be US citizens or hold a green card, per contract terms.");
  hit("U.S. Citizenship required for the purposes of obtaining a security clearance.");
  hit("Proof of citizenship will be verified before the start date.");
  hit("Primary U.S. residency for three of the last five years is required.");
});

test("clearance statements are quoted", () => {
  hit("Active Secret security clearance required.");
  hit("This position requires an active Top Secret/SCI clearance.");
  hit("Ability to obtain and maintain a DoD security clearance.");
  hit("Must be eligible for a High-Risk Public Trust determination.");
  hit("Selected applicants must meet eligibility requirements for access to classified information.");
  hit("A polygraph is required for this role.");
});

test("US person and export control statements are quoted", () => {
  hit("This role requires a U.S. Person as defined by export control regulations.");
  hit("The position is subject to ITAR restrictions on foreign nationals.");
  hit("To meet export control compliance requirements, a US Person is required.");
});

test("variants found in a second, larger sample", () => {
  hit("This position requires access to U.S. export-controlled information.");
  hit("Please note that this requirement applies only to citizens of the United States.");
  hit("Current SCI/SAP access is required.");
  hit("All applicants must be U.S. Persons as defined in ITAR 22 CFR 120.62.");
  silent("Our Associate degree in Arts/Sciences or a related field is required.");
  silent("Jacobs has a U.S. Personalized Paid Time Off policy for full-time employees.");
  silent("Demonstrate corporate citizenship by following company directives and standards.");
  silent("Experience with environmental clearance requirements for energy sites.");
  silent("Notice: Employee Polygraph Protection Act.");
  silent("Participate in security investigations and incident response activities.");
  silent("You must meet the PA residency requirement for state employment.");
});

test("wording that looks similar but is not a requirement stays silent", () => {
  silent("Embraces values and obligations beyond that of a private citizen including ethical duties.");
  silent("A portion of our profits is used to support Chickasaw citizens.");
  silent("Medical clearance and participation in the medical surveillance program.");
  silent("Coordinate shipping schedules, customs clearance, and import documentation.");
  silent("Staff may handle Controlled Unclassified Information as part of their work.");
  silent("You will manage secrets in a vault such as Secret Manager and rotate keys.");
});

test("equal-opportunity and pay boilerplate stays silent", () => {
  silent("We consider all applicants without regard to race, religion, citizenship status, or veteran status.");
  silent("We do not discriminate on the basis of citizenship, national origin, or protected status.");
  silent("Pay is determined by experience, education, location, and security clearance level.");
});

test("keyword spam lists stay silent", () => {
  silent("Help Desk, IT Support, Desktop Support, Secret Clearance, Cleared Jobs, Service Desk, Tier 1, Tier 2, Technician, Analyst");
});

test("plain text with nothing relevant returns nothing", () => {
  assert.deepEqual(findEvidence(""), []);
  assert.deepEqual(findEvidence(null), []);
  silent("We are looking for a friendly support specialist to join our team in Brooklyn.");
  // sponsorship and work-authorization wording is out of scope on purpose
  silent("We are unable to sponsor visas for this position.");
  silent("Candidates must be authorized to work in the United States.");
  silent("The company participates in E-Verify.");
});

test("each sentence is quoted once, in order, with the heading kept as its own line", () => {
  const text = "Security Clearance\nThis position requires an active Top Secret clearance. This position requires an active Top Secret clearance.\nMust be a U.S. Citizen.";
  assert.deepEqual(findEvidence(text), [
    "Security Clearance",
    "This position requires an active Top Secret clearance.",
    "Must be a U.S. Citizen.",
  ]);
});
