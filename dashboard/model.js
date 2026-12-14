// Shared by the browser and the offline coverage tests.
export const levels = {
  federal: "Federal", state: "State", county: "County", "consolidated-city-county": "City-county",
  city: "City", town: "Town", "special-district": "Special district", tribal: "Tribal",
};

export function dueDate(date, staleAfterDays) {
  const due = new Date(date + "T00:00:00Z");
  due.setUTCDate(due.getUTCDate() + staleAfterDays + 1);
  return due.toISOString().slice(0, 10);
}

export function group(rows, key) {
  const result = new Map();
  for (const row of rows) {
    const k = key(row);
    if (!result.has(k)) result.set(k, []);
    result.get(k).push(row);
  }
  return result;
}

export function sourceRows(guides) {
  const sources = new Map();
  for (const guide of guides) {
    for (const url of new Set(guide.sources)) {
      if (!sources.has(url)) sources.set(url, { url, host: new URL(url).hostname, guides: [] });
      sources.get(url).guides.push(guide);
    }
  }
  return [...sources.values()];
}

export function model(data, map) {
  const governments = data.jurisdictions;
  const guides = data.guides;
  const places = new Map(governments.map(j => [j.id, j]));
  const areas = new Map(map.counties.map(c => [c.id, { ...c, governments: [], guides: [] }]));
  const byGovernment = group(guides, g => g.jurisdiction);
  for (const row of [...guides, ...governments]) row.due = dueDate(row.last_verified, data.staleAfterDays);
  for (const j of governments) {
    j.guides = byGovernment.get(j.id) ?? [];
    j.sortName = j.name.replace(/^(City|Town) of /, "");
    j.search = [j.name, ...(j.aliases ?? []), levels[j.level], j.id].join(" ").toLowerCase();
    // Group locally for discovery only. An address is still needed to route a resident.
    j.areas = [j.id, j.parent, ...(j.county_options ?? [])]
      .filter(id => areas.has(id) && id !== j.county_review?.county);
    for (const id of new Set(j.areas)) {
      areas.get(id).governments.push(j);
      areas.get(id).guides.push(...j.guides);
    }
  }
  for (const g of guides) {
    g.search = [g.title, g.summary, g.subject, ...(g.keywords ?? []), ...g.audiences,
      places.get(g.jurisdiction).search, ...(g.human_review ?? []).map(r => r.description)].join(" ").toLowerCase();
  }
  const subjects = [...group(guides, g => g.subject)].sort((a, b) => b[1].length - a[1].length);
  return { governments, places, areas, guides, subjects, sources: sourceRows(guides),
    drafts: guides.filter(g => g.trust === "draft") };
}

export function selectRows(model, filters, today) {
  const { view, county, level, subject, type, trust, place, source, due, q } = filters;
  const matchPlace = j => (!county || j.areas.includes(county)) && (!level || level === j.level);
  const terms = (q ?? "").toLowerCase().trim().split(/\s+/);
  const match = text => terms.every(term => text.includes(term));
  if (view === "governments") {
    return model.governments.filter(j => matchPlace(j) && match(j.search) && (!due || j.due <= today)
      && (!subject || j.guides.some(g => g.subject === subject) !== Boolean(filters.missing)));
  }
  const guides = (view === "review" ? model.drafts : model.guides).filter(g =>
    matchPlace(model.places.get(g.jurisdiction)) && (!place || place === g.jurisdiction)
    && (!subject || subject === g.subject) && (!type || type === g.type)
    && (!trust || trust === g.trust) && (!source || g.sources.includes(source)) && (!due || g.due <= today));
  if (view === "sources") {
    const rows = guides.length === model.guides.length ? model.sources : sourceRows(guides);
    return rows.filter(row => match(row.url.toLowerCase()));
  }
  return guides.filter(g => match(g.search));
}

export function csvCell(value) {
  const s = String(value ?? "");
  return '"' + (/^\s*[=+\-@]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"';
}
