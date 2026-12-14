import assert from "node:assert/strict";
import test from "node:test";
import { jurisdictionChain, loadData } from "../scripts/lib.js";

const { jurisdictions, entries } = loadData();
const state = "us/tn/_state";
const nation = "us/_federal";
const local = [...jurisdictions.values()].filter(
  (j) => j.id.startsWith("us/tn/") && ["county", "city", "town", "consolidated-city-county"].includes(j.meta.level),
);

test("Tennessee county and municipal searches reach statewide and federal guides", () => {
  const metros = local.filter((j) => j.meta.level === "consolidated-city-county");
  assert.equal(metros.length, 3);
  assert.equal(local.filter((j) => j.meta.level === "county").length + metros.length, 95);
  assert.equal(local.filter((j) => j.meta.level !== "county").length, 345);
  for (const j of local) {
    for (const county of [undefined, ...(j.meta.county_options ?? [])]) {
      const chain = jurisdictionChain(jurisdictions, j.id, county).map((p) => p.id);
      assert.deepEqual(chain.slice(-2), [state, nation], j.id);
      if (county) assert.equal(chain.includes(county), j.meta.county_review?.county !== county, j.id);
    }
  }
});

test("local flood guides keep community numbers distinct across municipal and county boundaries", () => {
  const owners = new Map();
  for (const j of local) {
    const guide = entries.get(j.id + "/services/check-a-flood-map");
    assert.ok(guide, j.id);
    for (const key of guide.meta.keywords.filter((k) => /^47\d{4}$/.test(k))) {
      assert.ok(guide.body.includes(key), j.id);
      assert.ok(!owners.has(key), key + " already assigned to " + owners.get(key));
      owners.set(key, j.id);
    }
  }
  assert.equal(owners.get("470093"), "us/tn/trousdale-county");
  assert.equal(owners.get("470192"), "us/tn/trousdale-county");
  assert.equal(owners.get("470411"), "us/tn/henry");
  assert.equal(owners.get("470228"), "us/tn/henry-county");
});

test("every Tennessee government has an appropriate local records or election route", () => {
  for (const { id, meta } of local) {
    const services = [...entries.values()].filter((entry) => entry.jurisdiction === id && entry.type === "services");
    if (meta.level !== "county") {
      assert.ok(services.some((entry) => /\/request-(municipal|city|town)-records$/.test(entry.id)), id);
    }
    if (["county", "consolidated-city-county"].includes(meta.level)) {
      const voting = services.find((entry) => entry.meta.keywords?.includes("polling place") && entry.meta.phone);
      assert.ok(voting?.meta.address, id);
      assert.ok(voting.body.includes("request-a-military-or-overseas-ballot.md"), id);
      assert.ok(services.some((entry) => entry.meta.phone && /\/(get-a-deed|find-a-deed|find-property-records|request-a-recorded-deed)$/.test(entry.id)), id);
    }
  }
});
