import assert from "node:assert/strict";
import test from "node:test";
import { subjectFor } from "../scripts/coverage-subjects.js";

function classify(slug, title = "", keywords = []) {
  return subjectFor({ id: `us/tn/loudon-county/services/${slug}`, meta: { title, keywords } });
}

test("dashboard subjects distinguish recurring guides and overlapping topics", () => {
  for (const [slug, expected] of [
    ["check-a-flood-map", "Disasters & flood maps"],
    ["follow-county-business", "Laws & meetings"],
    ["track-a-municipal-ordinance", "Laws & meetings"],
    ["follow-a-city-council-vote", "Laws & meetings"],
    ["find-your-polling-place", "Elections"],
    ["request-municipal-records", "Public records & ID"],
    ["find-property-records", "Land & permits"],
    ["get-a-deed", "Land & permits"],
    ["check-a-property-tax-bill", "Taxes & finances"],
    ["find-a-county-health-department", "Health & benefits"],
  ]) assert.equal(classify(slug), expected, slug);
});

test("subjects prefer the guide slug, then title, then individual keywords", () => {
  assert.equal(classify("choose-a-county-office", "Where to get deeds", ["deed"]), "Government offices");
  assert.equal(classify("start-here", "Register to VOTE", ["property"]), "Elections");
  assert.equal(classify("start-here", "Get started", ["help", "Medicaid"]), "Health & benefits");
  assert.equal(subjectFor({ id: "us/ny/farmington/services/start-here", meta: { title: "Get help" } }), "Other");
});
