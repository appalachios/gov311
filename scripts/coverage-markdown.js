import { ENTRY_TYPES } from "./lib.js";

const levels = new Map([
  ["federal", "Federal"], ["state", "State"], ["county", "Counties"],
  ["consolidated-city-county", "City-counties"], ["city", "Cities"], ["town", "Towns"],
  ["special-district", "Special districts"], ["tribal", "Tribal"],
]);
const types = ENTRY_TYPES.map((type) => type[0].toUpperCase() + type.slice(1));
const number = (n) => n.toLocaleString("en-US");
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const count = (rows, predicate) => rows.filter(predicate).length;
const draft = (g) => g.trust === "draft";
const byType = (guides) => ENTRY_TYPES.map((type) => count(guides, (g) => g.type === type));

function group(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const name = key(row);
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(row);
  }
  return groups;
}

function cell(text) {
  return text.replace(/\s+/g, " ").trim().replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replace(/[\\|\[\]*_`]/g, "\\$&");
}

function link(label, id, suffix = "/") {
  const path = id.split("/").map(encodeURIComponent).join("/").replaceAll("(", "%28").replaceAll(")", "%29");
  return `[${cell(label)}](data/${path}${suffix})`;
}

function table(headings, rows) {
  return [headings, headings.map((_, i) => typeof rows[0][i] === "number" ? "---:" : "---"), ...rows]
    .map((row) => "| " + row.map((value) => typeof value === "number" ? number(value) : value).join(" | ") + " |")
    .join("\n");
}

function details(title, body) {
  return `<details>\n<summary>${cell(title)}</summary>\n\n${body}\n\n</details>`;
}

function median(values) {
  if (!values.length) return "—";
  values.sort((a, b) => a - b);
  const i = Math.floor(values.length / 2);
  return values.length % 2 ? values[i] : (values[i - 1] + values[i]) / 2;
}

function tennessee(jurisdictions) {
  const tn = jurisdictions.filter((j) => j.id.startsWith("us/tn/"));
  const combined = count(tn, (j) => j.level === "consolidated-city-county");
  const counties = count(tn, (j) => j.level === "county") + combined;
  const municipalities = count(tn, (j) => ["city", "town"].includes(j.level)) + combined;
  if (!counties && !municipalities) return "";
  return `Tennessee has **${counties} counties** and **${municipalities} municipalities** in the directory. ` +
    `The two groups share **${combined}** consolidated governments, giving **${counties + municipalities - combined}** distinct local governments.`;
}

function reviewQueue(drafts) {
  if (!drafts.length) return "No drafts await review.";
  const rows = [...drafts].sort((a, b) => compare(a.id, b.id)).map((g) => {
    const reasons = g.human_review?.map(({ reason, description }) =>
      `**${cell(reason.replaceAll("-", " "))}** · ${cell(description)}`);
    return [link(g.title, g.id, ".md"), reasons?.join("<br>") || "Source check pending"];
  });
  const missing = count(drafts, (g) => g.human_review?.some((r) => r.reason === "missing-evidence"));
  const conflicting = count(drafts, (g) => g.human_review?.some((r) => r.reason === "conflicting-evidence"));
  return details(`Review draft guides · ${missing} with missing evidence · ${conflicting} with conflicting evidence`,
    table(["Guide", "What needs checking"], rows));
}

function schedule({ jurisdictions, guides, staleAfterDays }) {
  // Keep the report stable between commits. Dates follow validate.js, including drafts.
  const checks = group([...jurisdictions, ...guides], (row) => row.last_verified);
  const dates = [...checks.keys()].filter(Boolean).sort();
  if (!dates.length) return "";
  const rows = dates.map((date) => {
    const records = checks.get(date);
    const due = new Date(`${date}T00:00:00Z`);
    due.setUTCDate(due.getUTCDate() + staleAfterDays + 1);
    const governments = count(records, (r) => r.level);
    return [date, records.length - governments, governments, due.toISOString().slice(0, 10)];
  });
  const latest = guides.filter((g) => !draft(g) && g.last_verified).map((g) => g.last_verified).sort().at(-1);
  return [
    `Latest guide source check **${latest ?? "none recorded"}** · Earliest recheck **${rows[0][3]}**`,
    details("Recheck schedule", `The validator flags records older than ${staleAfterDays} days. Draft dates record research in progress.\n\n` +
      table(["Last check or research", "Guides", "Government records", "Recheck from"], rows)),
  ].join("\n\n");
}

function directory(level, places, byPlace) {
  const placeName = (j) => j.name.replace(/^(City|Town) of /, "").toLowerCase();
  const sorted = [...places].sort((a, b) => compare(placeName(a), placeName(b)) || compare(a.id, b.id));
  const local = !["federal", "state"].includes(level);
  const groups = group(sorted, (j) => local ? j.id.split("/")[1]?.toUpperCase() ?? "" : "");
  const sections = [];
  for (const state of [...groups.keys()].sort()) {
    const members = groups.get(state);
    const ranges = members.length > 100 ? group(members, (j) => placeName(j) < "m" ? "A–L" : "M–Z") : new Map([["", members]]);
    for (const [range, list] of ranges) {
      const rows = list.map((j) => {
        const guides = byPlace.get(j.id) ?? [];
        return [link(j.name, j.id), guides.length, new Set(guides.map((g) => g.subject ?? "Other")).size, ...byType(guides), count(guides, draft)];
      });
      const caption = [state, levels.get(level), range].filter(Boolean).join(" · ");
      const body = table(["Government", "Guides", "Subjects", ...types, "Drafts"], rows);
      sections.push(local ? details(`${caption} (${list.length})`, body) : body);
    }
  }
  return sections.join("\n\n");
}

export function renderCoverage(data) {
  const { jurisdictions, guides } = data;
  const byPlace = group(guides, (g) => g.jurisdiction);
  const byLevel = group(jurisdictions, (j) => j.level);
  const included = [...levels.keys()].filter((level) => byLevel.has(level));
  const levelOf = new Map(jurisdictions.map((j) => [j.id, j.level]));
  const drafts = guides.filter(draft);
  const empty = count(jurisdictions, (j) => !byPlace.has(j.id));
  const subjects = group(guides, (g) => g.subject ?? "Other");
  const sources = new Set(guides.flatMap(g => g.sources ?? []));
  const trust = ["source-checked", "community", "verified", "official", "draft"];
  const summary = (label, places, entries) => [
    label, places.length, entries.length, median(places.map((j) => byPlace.get(j.id)?.length ?? 0)),
    ...byType(entries), count(entries, draft),
  ];
  const breakdown = included.map((level) => summary(levels.get(level), byLevel.get(level),
    guides.filter((g) => levelOf.get(g.jurisdiction) === level)));
  const topics = [...subjects].sort(([a, x], [b, y]) => y.length - x.length || compare(a, b)).map(([name, entries]) =>
    [cell(name), entries.length, ...included.map((level) => count(entries, (g) => levelOf.get(g.jurisdiction) === level)), count(entries, draft)]);

  return [
    "# Gov311 coverage",
    `**${number(guides.length)} guides** · **${number(jurisdictions.length)} governments** · **${number(subjects.size)} subjects** · **${number(drafts.length)} drafts**`,
    "[Explore the interactive dashboard](https://appalachios.github.io/gov311/) · [Subjects](#subjects) · [Review queue](#review-queue) · [Government directory](#government-directory)",
    tennessee(jurisdictions),
    "## Guides by government level",
    "Each guide counts once under its own government, including drafts. The median shows guides per government. A zero means there is no direct guide in that category. State and federal guides can still apply locally.",
    table(["Level", "Governments", "Guides", "Median", ...types, "Drafts"], [...breakdown, summary("**Total**", jurisdictions, guides)]),
    "## Subjects",
    "Each guide has one [inferred subject](scripts/coverage-subjects.js) based on its filename, title or keywords.",
    topics.length && table(["Subject", "Guides", ...included.map((level) => levels.get(level)), "Drafts"], topics),
    "## Review queue",
    `Guides cite **${number(sources.size)} distinct source URLs**. [Find the guides that cite a source](https://appalachios.github.io/gov311/?view=sources) or [open the draft queue](https://appalachios.github.io/gov311/?view=review).`,
    table(["[Trust level](README.md#check-the-answer)", "Guides"], trust.map((key) => [`\`${key}\``, count(guides, (g) => g.trust === key)])),
    reviewQueue(drafts),
    schedule(data),
    "## Government directory",
    "To find gaps, [select a subject in the directory](https://appalachios.github.io/gov311/?view=governments) and choose **Without this subject**.",
    `**${number(jurisdictions.length - empty)} of ${number(jurisdictions.length)}** governments have at least one direct guide. Open a government folder to see its guides, sources and jurisdiction record.`,
    ...included.map((level) => directory(level, byLevel.get(level), byPlace)),
  ].filter(Boolean).join("\n\n") + "\n";
}
