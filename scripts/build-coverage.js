#!/usr/bin/env node
// Render both views from the same snapshot. Only the Markdown is tracked.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadData, REPO_ROOT, STALE_AFTER_DAYS } from "./lib.js";
import { subjectFor } from "./coverage-subjects.js";
import { renderCoverage } from "./coverage-markdown.js";

const { jurisdictions, entries, errors } = loadData();
if (errors.length) throw new Error(JSON.stringify(errors));
const fields = (meta, keys) => Object.fromEntries(keys.map(key => [key, meta[key]]));
const checks = ["last_verified", "verified_by", "sources"];
const data = {
  staleAfterDays: STALE_AFTER_DAYS,
  jurisdictions: Array.from(jurisdictions.values(), ({ id, meta }) => ({
    id, ...fields(meta, ["name", "level", "parent", "aliases", "county_options", "county_review", "website", ...checks]),
  })),
  guides: Array.from(entries.values(), entry => ({
    id: entry.id, jurisdiction: entry.jurisdiction, type: entry.type, subject: subjectFor(entry),
    ...fields(entry.meta, ["title", "summary", "keywords", "audiences", "trust", "human_review", ...checks]),
  })),
};

const target = join(REPO_ROOT, "COVERAGE.md");
const summary = renderCoverage(data);
const checking = process.argv.includes("--check");
if (checking && (!existsSync(target) || readFileSync(target, "utf8") !== summary)) {
  throw new Error("COVERAGE.md is out of date. Run npm run build and commit the updated report.");
}
if (!checking) writeFileSync(target, summary);

const site = join(REPO_ROOT, "_site");
mkdirSync(site, { recursive: true });
for (const file of ["index.html", "app.js", "model.js", "style.css", "counties.json"]) {
  copyFileSync(join(REPO_ROOT, "dashboard", file), join(site, file));
}
for (const file of ["gov311-mark.svg", "gov311-wordmark.svg"]) {
  copyFileSync(join(REPO_ROOT, "assets", "brand", file), join(site, file));
}
writeFileSync(join(site, "coverage.json"), JSON.stringify(data));
console.log(`Coverage dashboard: ${jurisdictions.size} governments and ${entries.size} guides.`);
