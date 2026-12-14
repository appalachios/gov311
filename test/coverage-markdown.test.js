import assert from "node:assert/strict";
import test from "node:test";
import { renderCoverage } from "../scripts/coverage-markdown.js";

const jurisdictions = [
  { id: "us/_federal", level: "federal", name: "US", last_verified: "2024-02-28" },
  { id: "us/tn/_state", level: "state", name: "Tennessee" },
  { id: "us/tn/west", level: "county", name: "West County" },
  { id: "us/tn/metro", level: "consolidated-city-county", name: "Metro" },
  { id: "us/tn/dale", level: "town", name: "Town of Dale", parent: "us/tn/west" },
  { id: "us/ky/ridge", level: "town", name: "Town of Ridge" },
];

const guides = [
  {
    id: "us/_federal/help/pay", jurisdiction: "us/_federal", type: "help",
    subject: "Aid", trust: "source-checked", last_verified: "2024-02-29",
  },
  {
    id: "us/tn/metro/services/pay", jurisdiction: "us/tn/metro", type: "services",
    subject: "Aid", trust: "verified", last_verified: "2024-03-01",
  },
  {
    id: "us/tn/dale/contacts/office", jurisdiction: "us/tn/dale", type: "contacts",
    title: "Find [desk] | help", subject: "Offices", trust: "draft", last_verified: "2024-03-02",
    human_review: [
      { reason: "missing-evidence", description: "Check\nhours." },
      { reason: "conflicting-evidence", description: "Check <address>." },
    ],
  },
];
const data = { jurisdictions, guides, staleAfterDays: 365 };
const report = renderCoverage(data);

test("coverage counts each government once, retains zeros and keeps Tennessee separate", () => {
  assert.ok(report.includes("**2 counties** and **2 municipalities**"));
  assert.ok(report.includes("**3** distinct local governments"));
  assert.ok(report.includes("| **Total** | 6 | 3 | 0.5 | 1 | 1 | 0 | 1 | 1 |"));
  assert.ok(report.includes("| Towns | 2 | 1 | 0.5 | 0 | 1 | 0 | 0 | 1 |"));
  assert.ok(report.includes("| Aid | 2 | 1 | 0 | 0 | 1 | 0 | 0 |"));
  assert.ok(report.includes("| `verified` | 1 |"));
  assert.ok(report.includes("**3 of 6**"));
  assert.ok(report.includes("[Town of Ridge](data/us/ky/ridge/) | 0 | 0 |"));
  for (const { id } of jurisdictions) assert.equal(report.split(`(data/${id}/)`).length, 2, id);
});

test("review notes preserve every reason and keep Markdown cells intact", () => {
  assert.ok(report.includes("[Find \\[desk\\] \\| help](data/us/tn/dale/contacts/office.md)"));
  assert.ok(report.includes("1 with missing evidence · 1 with conflicting evidence"));
  assert.ok(report.includes("**missing evidence** · Check hours."));
  assert.ok(report.includes("**conflicting evidence** · Check &lt;address&gt;."));
});

test("the recheck schedule uses UTC day 366 and distinguishes draft research from source checks", () => {
  assert.ok(report.includes("Latest guide source check **2024-03-01** · Earliest recheck **2025-02-28**"));
  assert.ok(report.includes("| 2024-02-29 | 1 | 0 | 2025-03-01 |"));
  assert.ok(report.includes("| 2024-03-02 | 1 | 0 | 2025-03-03 |"));
  const shorter = renderCoverage({ ...data, staleAfterDays: 1 });
  assert.ok(shorter.includes("Earliest recheck **2024-03-01**"));
});

test("coverage is stable across input order and can report an empty catalogue", () => {
  assert.equal(report, renderCoverage({ ...data, jurisdictions: [...jurisdictions].reverse(), guides: [...guides].reverse() }));
  const empty = renderCoverage({ ...data, jurisdictions: [], guides: [] });
  assert.ok(empty.includes("No drafts await review."));
  assert.doesNotMatch(empty, /Tennessee|undefined|NaN|Invalid Date/);
});
