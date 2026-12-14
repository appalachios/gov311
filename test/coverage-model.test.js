import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { csvCell, dueDate, model, selectRows } from "../dashboard/model.js";
import { subjectFor } from "../scripts/coverage-subjects.js";
import { jurisdictionChain, loadData, STALE_AFTER_DAYS } from "../scripts/lib.js";

const map = JSON.parse(readFileSync(new URL("../dashboard/counties.json", import.meta.url)));
const { jurisdictions, entries } = loadData();
const dashboard = model({
  staleAfterDays: STALE_AFTER_DAYS,
  jurisdictions: Array.from(jurisdictions.values(), ({ id, meta }) => ({ id, ...meta })),
  guides: Array.from(entries.values(), (g) => ({
    id: g.id, jurisdiction: g.jurisdiction, type: g.type, subject: subjectFor(g), ...g.meta,
  })),
}, map);
const ids = (rows) => rows.map((row) => row.id).sort();

test("the map has one distinct geometry for every Tennessee county, including consolidated governments", () => {
  const counties = dashboard.governments.filter((j) =>
    j.id.startsWith("us/tn/") && ["county", "consolidated-city-county"].includes(j.level));
  assert.deepEqual(ids(map.counties), ids(counties));
  assert.equal(dashboard.areas.get("us/tn/nashville").name, "Davidson County");
  for (const { id, path, x, y } of map.counties) {
    assert.match(path, /^M[0-9.,LMZ]+Z$/, id);
    assert.ok(x > 0 && x < map.width && y > 0 && y < map.height, id);
  }
});

test("local groups match confirmed routing, without counting statewide or federal guides locally", () => {
  const expected = new Map(map.counties.map(({ id }) => [id, new Set()]));
  for (const j of dashboard.governments) {
    if (!j.id.startsWith("us/tn/") || !["county", "consolidated-city-county", "city", "town"].includes(j.level)) continue;
    const counties = new Set();
    for (const option of j.county_options ?? [undefined]) {
      for (const { id } of jurisdictionChain(jurisdictions, j.id, option)) {
        if (expected.has(id)) counties.add(id);
      }
    }
    assert.ok(counties.size, j.id);
    assert.deepEqual([...j.areas].sort(), [...counties].sort(), j.id);
    for (const id of counties) expected.get(id).add(j.id);
  }
  for (const [county, members] of expected) {
    const area = dashboard.areas.get(county);
    const local = dashboard.guides.filter((g) => members.has(g.jurisdiction));
    assert.deepEqual(ids(area.governments), [...members].sort(), county);
    assert.deepEqual(ids(area.guides), ids(local), county);
    assert.deepEqual(ids(selectRows(dashboard, { view: "guides", county })), ids(local), county);
  }
  assert.equal(dashboard.guides.length, entries.size);
  assert.deepEqual(ids(dashboard.governments.flatMap((j) => j.guides)), [...entries.keys()].sort());
});

const shared = "https://office.gov/info";
const other = "https://office.gov/form";
const sample = model({
  staleAfterDays: 365,
  jurisdictions: [
    { id: "a", name: "Town of A", aliases: ["River Bend"], level: "town", last_verified: "2024-02-29" },
    { id: "b", name: "City of B", level: "city", last_verified: "2024-03-02" },
  ],
  guides: [
    {
      id: "a/help/pay", title: "Get help paying", jurisdiction: "a", type: "help", subject: "Utilities",
      keywords: ["plumbing"], audiences: ["renters"], sources: [shared, shared, other],
      trust: "source-checked", last_verified: "2024-02-29",
    },
    {
      id: "b/services/apply", title: "Apply for a permit", jurisdiction: "b", type: "services", subject: "Land",
      audiences: ["everyone"], sources: [shared], trust: "draft", last_verified: "2024-03-01",
      human_review: [{ reason: "missing-evidence", description: "Confirm the deadline." }],
    },
  ],
}, { counties: [] });

test("search combines terms across aliases, keywords, audiences and review notes", () => {
  assert.deepEqual(ids(selectRows(sample, { view: "governments", q: "  BEND  river " })), ["a"]);
  assert.deepEqual(ids(selectRows(sample, { view: "guides", q: "bend RENTERS plumbing" })), ["a/help/pay"]);
  assert.deepEqual(selectRows(sample, { view: "guides", q: "bend deadline" }), []);
  assert.deepEqual(ids(selectRows(sample, { view: "review" })), ["b/services/apply"]);
  assert.deepEqual(ids(selectRows(sample, { view: "review", q: "deadline permit" })), ["b/services/apply"]);
  assert.deepEqual(selectRows(sample, { view: "review", level: "town" }), []);
  assert.deepEqual(selectRows(sample, { view: "guides", type: "help", trust: "draft" }), []);
});

test("governments without a direct guide for a subject are the complement of those with it", () => {
  const filters = { view: "governments", subject: "Land" };
  assert.deepEqual(ids(selectRows(sample, filters)), ["b"]);
  assert.deepEqual(ids(selectRows(sample, { ...filters, missing: true })), ["a"]);
});

test("rechecks start on day 366 UTC for guides, draft research and government records", () => {
  assert.equal(dueDate("2024-02-29", 365), "2025-03-01");
  for (const view of ["governments", "guides", "review"]) {
    const filter = { view, due: true };
    assert.deepEqual(selectRows(sample, filter, "2025-02-28"), []);
    assert.equal(selectRows(sample, filter, "2025-03-01").length, view === "review" ? 0 : 1);
  }
  assert.deepEqual(ids(selectRows(sample, { view: "review", due: true }, "2025-03-02")), ["b/services/apply"]);
});

test("sources count each guide once per URL and reflect the selected subject", () => {
  const sources = selectRows(sample, { view: "sources" });
  assert.equal(sources.length, 2);
  assert.deepEqual(ids(sources.find((s) => s.url === shared).guides), ["a/help/pay", "b/services/apply"]);
  const early = selectRows(sample, { view: "sources", due: true }, "2025-03-01");
  assert.deepEqual(ids(early.find(s => s.url === shared).guides), ["a/help/pay"]);
  const filtered = selectRows(sample, { view: "sources", subject: "Land", q: "OFFICE.gov" });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].url, shared);
  assert.deepEqual(ids(filtered[0].guides), ["b/services/apply"]);
  assert.deepEqual(ids(selectRows(sample, { view: "guides", source: other })), ["a/help/pay"]);
});

test("CSV exports quote multiline data and neutralize formula prefixes after whitespace", () => {
  assert.equal(csvCell(null), '""');
  assert.equal(csvCell('One, "two"\nthree'), '"One, ""two""\nthree"');
  for (const value of ["=1+2", "+1", "-1", "@cmd", "  =1", "\t+1", "\r\n-1"]) {
    assert.equal(csvCell(value), `"'${value}"`);
  }
});
