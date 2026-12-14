import { csvCell, levels, model, selectRows } from "./model.js";

const $ = selector => document.querySelector(selector);
const repo = "https://github.com/appalachios/gov311";
const record = j => `${repo}/blob/main/data/${j.id}/jurisdiction.yaml`;
const guideURL = g => `${repo}/blob/main/data/${g.id}.md`;
const num = n => n.toLocaleString("en-US");
const date = day => new Date(day + "T00:00:00Z").toLocaleDateString("en-US", {
  month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
});
const today = new Date().toISOString().slice(0, 10);
const views = { governments: "Governments", guides: "Guides", review: "Review queue", sources: "Sources" };
const names = { services: "Services", contacts: "Contacts", codes: "Codes", help: "Help" };
const draftCount = guides => guides.filter(g => g.trust === "draft").length;
const distinct = (rows, key) => new Set(rows.map(item => item[key])).size;
const perPage = 20;
let data, filters, columns, results, mode = "guides";

function el(tag, text, className) {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  if (className) element.className = className;
  return element;
}
function button(label, click, cls = "link") {
  const node = el("button", label, cls);
  node.onclick = click;
  return node;
}
function link(text, href) {
  const node = el("a", text);
  if (href.startsWith("https://")) node.href = href;
  return node;
}
function dialog(title, ...items) {
  $("#dialog-title").textContent = title;
  $("#detail").replaceChildren(...items);
  $("dialog").showModal();
  $("dialog").scrollTop = 0;
}
$("#close").onclick = () => $("dialog").close();
$("#how").onclick = () => dialog("How to read this",
  el("p", "Each guide belongs to one government. A county area includes that government and its linked cities and towns. A city can appear in several counties. The dashboard counts it once in the totals."),
  el("p", "A consolidated city-county counts as one government and fills both roles. The map omits disputed county links. Use the county menu to select the same areas by name."),
  el("p", "State and federal guides have their own rows and can also apply locally. Guide counts describe what is in this repository. Other services may still exist."),
  el("p", "Subjects are inferred from guide filenames, titles and keywords. Sources count distinct URLs cited by guides, including drafts. Each source lists the guides that cite it."),
  el("p", "Source-checked means a person or tool checked the listed sources. Independent confirmation has a separate verified label. A draft date marks research in progress. The recheck date is the first day a record is more than a year old."),
  link("Read about trust levels on GitHub ↗", repo + "#check-the-answer"));

async function getJSON(file) {
  const response = await fetch(file);
  if (!response.ok) throw new Error(`${file} returned ${response.status}`);
  return response.json();
}

function overview(map) {
  const { governments, guides, drafts, sources, subjects } = data;
  const dates = guides.filter(g => g.trust !== "draft").map(g => g.last_verified).sort();
  if (dates.length) $("#latest").append("Latest source check ", el("strong", date(dates.at(-1))));
  const checked = guides.filter(g => g.trust === "source-checked").length;
  const federal = governments.filter(j => j.level === "federal").length;
  const state = governments.filter(j => j.level === "state").length;
  const stats = [
    ["governments", "Governments", governments.length, `${num(governments.length - federal - state)} local · ${state} state · ${federal} federal`],
    ["guides", "Guides", guides.length, `${num(checked)} source-checked`],
    ["sources", "Source URLs", sources.length, `Across ${num(distinct(sources, "host"))} hosts`],
    ["review", "Drafts", drafts.length, "Awaiting review"],
  ];
  for (const [view, label, count, caption] of stats) {
    const tile = button("", () => go({ view }), `metric ${view}`);
    const arrow = el("span", "↘", "arrow");
    arrow.setAttribute("aria-hidden", "true");
    tile.append(el("span", label), arrow, el("strong", num(count)), el("small", caption));
    $("#totals").append(tile);
  }
  const bars = rows => rows.map(([subject, list]) => {
    const row = button("", () => go({ view: "guides", subject }), "bar");
    const bar = el("progress");
    bar.max = subjects[0][1].length;
    bar.value = list.length;
    bar.setAttribute("aria-hidden", "true");
    row.append(el("span", subject), el("strong", num(list.length)), bar);
    return row;
  });
  $("#chart").append(...bars(subjects.slice(0, 6)));
  $("#more").textContent = `All ${subjects.length} →`;
  $("#more").onclick = () => dialog("Guides by subject", el("p", "Each guide has one inferred subject."), ...bars(subjects));
  const tn = governments.filter(j => j.id.startsWith("us/tn/"));
  const municipalities = tn.filter(j => ["city", "town", "consolidated-city-county"].includes(j.level));
  $("#extent").textContent = `${map.counties.length} counties · ${municipalities.length} municipalities`;
  $("#census").textContent = `${map.vintage} Census boundaries`;
  $("#census").href = map.source;
  $("#map").setAttribute("viewBox", `-4 -4 ${map.width + 8} ${map.height + 8}`);
  for (const toggle of document.querySelectorAll("#modes button")) {
    toggle.onclick = () => { mode = toggle.dataset.mode; drawMap(); };
  }
  drawMap();
}

function drawMap() {
  const draft = mode === "drafts";
  const ranges = draft ? [0, 1, 2] : [0, 15, 20, 30, 40];
  const palette = draft ? ["#dfe6e1", "#f4bd60", "#b75b15"] : ["#d6eca9", "#9ed9a0", "#55b597", "#178275", "#0d4643"];
  for (const b of document.querySelectorAll("#modes button")) b.setAttribute("aria-pressed", b.dataset.mode === mode);
  const svg = $("#map");
  svg.replaceChildren();
  const tip = $("#tooltip");
  for (const area of data.areas.values()) {
    const amount = draft ? draftCount(area.guides) : area.guides.length;
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", area.path);
    path.setAttribute("fill", palette[ranges.findLastIndex(min => amount >= min)]);
    path.dataset.id = area.id;
    path.onpointerenter = () => {
      tip.replaceChildren(el("strong", area.name), el("span", `${amount} ${draft ? (amount === 1 ? "draft" : "drafts") : "guides"} · ${area.governments.length} govt.`));
      tip.hidden = false;
      const box = svg.getBoundingClientRect();
      const rect = path.getBoundingClientRect();
      const x = rect.x - box.x + rect.width / 2 - tip.offsetWidth / 2;
      tip.style.left = Math.max(0, Math.min(box.width - tip.offsetWidth, x)) + "px";
      tip.style.top = rect.y - box.y - tip.offsetHeight - 6 + "px";
    };
    path.onpointerleave = () => { tip.hidden = true; };
    path.onclick = () => { tip.hidden = true; go({ view: draft ? "review" : "guides", county: area.id }); };
    svg.append(path);
  }
  $("#legend").replaceChildren(...ranges.map((min, i) => {
    const max = ranges[i + 1] - 1;
    const key = el("span", !Number.isFinite(max) ? min + "+" : max === min ? min : `${min}–${max}`);
    key.style.setProperty("--color", palette[i]);
    return key;
  }));
  $("#hint").textContent = draft ? "Select a county to review drafts" : "Select a county to explore its guides";
  highlight();
}

function highlight() {
  for (const path of document.querySelectorAll("#map path")) {
    path.classList.toggle("selected", path.dataset.id === filters?.county);
  }
}

function citations(row) {
  const list = el("ol");
  for (const url of row.sources) {
    const item = el("li");
    item.append(link(url, url));
    list.append(item);
  }
  return list;
}

function dates(row) {
  const action = row.trust === "draft" ? "Researched" : "Checked";
  return el("p", `${action} ${date(row.last_verified)} · Recheck from ${date(row.due)}`, "muted");
}

function placeDetail(j) {
  const area = j.areas.map(id => data.areas.get(id).name).join(", ");
  const items = [
    el("p", [levels[j.level], area].filter(Boolean).join(" · ")),
    button(`See ${num(j.guides.length)} direct guides →`, () => go({ view: "guides", place: j.id }), "primary"),
    dates(j), link("Government record ↗", record(j)),
  ];
  if (j.county_review) {
    const guide = data.guides.find(g => g.id === j.county_review.entry);
    if (guide) items.push(el("p", "One county link is disputed."), button("Read the open question", () => guideDetail(guide)));
  }
  const missing = data.subjects.filter(([subject]) => !j.guides.some(g => g.subject === subject));
  if (missing.length) items.push(el("h3", "Subjects without a direct guide"), el("p", missing.map(([s]) => s).join(" · ")),
    el("p", "Some services belong to other levels of government. A missing subject may be covered elsewhere.", "muted"));
  items.push(el("h3", "Government sources"), citations(j));
  dialog(j.name, ...items);
}

function guideDetail(g) {
  const place = data.places.get(g.jurisdiction);
  const items = [button(place.name, () => placeDetail(place)), el("p", g.summary),
    el("p", [g.subject, names[g.type], g.trust].join(" · ")), dates(g)];
  for (const note of g.human_review ?? []) {
    items.push(el("h3", note.reason.replaceAll("-", " ")), el("p", note.description, "note"));
  }
  items.push(link("Read the full guide on GitHub ↗", guideURL(g)), el("h3", "Guide sources"), citations(g));
  dialog(g.title, ...items);
}

function sourceDetail(row) {
  dialog(row.host, link(row.url, row.url), el("h3", `Cited by ${num(row.guides.length)} matching guides`),
    ...row.guides.map(g => button(g.title, () => guideDetail(g), "source-guide")));
}

function columnsFor(view) {
  const research = { label: view === "governments" ? "Checked" : "Research date", value: r => r.last_verified,
    show: r => date(r.last_verified) };
  const due = { label: "Recheck from", value: r => r.due, show: r => el("span", date(r.due), r.due <= today ? "late" : "") };
  const drafts = { label: "Drafts", value: r => draftCount(r.guides), show: r => {
    const count = draftCount(r.guides);
    return count ? el("span", count, "badge draft") : "0";
  } };
  const guides = { label: "Guides", value: r => r.guides.length };
  if (view === "governments") return [
    { label: "Government", value: j => j.name, sort: j => j.sortName, show: j => button(j.name, () => placeDetail(j)) },
    { label: "Level", value: j => levels[j.level] }, guides,
    { label: "Subjects", value: j => distinct(j.guides, "subject") }, drafts, research, due,
  ];
  if (view === "sources") return [
    { label: "Source", value: s => s.url, show: s => button(s.url, () => sourceDetail(s)) },
    { label: "Host", value: s => s.host }, guides,
    { label: "Governments", value: s => distinct(s.guides, "jurisdiction") }, drafts,
  ];
  return [
    { label: "Guide", value: g => g.title, show: g => button(g.title, () => guideDetail(g)) },
    { label: "Government", value: g => data.places.get(g.jurisdiction).name },
    { label: "Subject", value: g => g.subject },
    view === "review" ? { label: "Evidence", value: g => (g.human_review ?? []).map(r => r.reason.replaceAll("-", " ")).join(", ") || "Pending" }
      : { label: "Trust", value: g => g.trust, show: g => el("span", g.trust, "badge " + g.trust) },
    research, due,
  ];
}

function exportCSV() {
  const extra = filters.view === "governments" ? [["Record", record], ["County areas", j => j.areas.map(id => data.areas.get(id).name).join(", ")]]
    : filters.view === "sources" ? [["Citing guides", s => s.guides.map(guideURL).join(" ")]]
      : [["Guide URL", guideURL], ["Type", g => g.type], ["Review notes", g => (g.human_review ?? []).map(r => r.description).join(" ")],
        ["Sources", g => g.sources.join(" ")]];
  const fields = columns.concat(extra.map(([label, value]) => ({ label, value })));
  const rows = [fields.map(c => c.label), ...results.map(row => fields.map(c => c.value(row)))];
  const csv = rows.map(row => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = el("a");
  a.href = url;
  a.download = `gov311-${filters.view}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function setupFilters() {
  function options(id, label, choices) {
    const select = $("#" + id);
    select.add(new Option(label, ""));
    for (const [value, text] of choices) select.add(new Option(text, value));
    select.onchange = () => change({ [id]: select.value });
  }
  options("level", "All levels", Object.entries(levels).filter(([l]) => data.governments.some(j => j.level === l)));
  options("county", "All county areas", Array.from(data.areas, ([id, c]) => [id, c.name]));
  options("subject", "All subjects", data.subjects.map(([s]) => [s, s]));
  options("type", "All types", Object.entries(names));
  options("trust", "All trust levels", [...new Set(data.guides.map(g => g.trust))].sort().map(t => [t, t]));
  for (const [view, title] of Object.entries(views)) {
    const tab = button(title, () => {
      const { county, level, subject } = filters;
      go({ view, county, level, subject });
    }, "tab");
    tab.dataset.view = view;
    $("#views").append(tab);
  }
  $("#q").oninput = () => change({ q: $("#q").value }, true);
  $("#missing").onchange = () => change({ missing: $("#missing").checked });
  $("#order").onchange = () => {
    const [sort, desc] = $("#order").value.split("-");
    change({ sort, desc });
  };
  $("#due").onchange = () => change({ due: $("#due").checked ? "1" : "" });
  $("#reset").onclick = () => go({ view: filters.view });
  $("#csv").onclick = exportCSV;
  $("#prev").onclick = () => change({ page: filters.page - 1 });
  $("#next").onclick = () => change({ page: filters.page + 1 });
}

function change(updates, replace = false) {
  go({ ...filters, page: 1, ...updates }, replace, !replace);
}

function go(state, replace = false, scroll = true) {
  if ($("dialog").open) $("dialog").close();
  const params = new URLSearchParams();
  for (const [key, val] of Object.entries(state)) {
    if (val && !(key === "page" && val === 1)) params.set(key, val === true ? "1" : val);
  }
  history[replace ? "replaceState" : "pushState"](null, "", "?" + params);
  render(scroll);
}

function render(scroll) {
  const params = new URLSearchParams(location.search);
  const view = Object.hasOwn(views, params.get("view")) ? params.get("view") : "governments";
  filters = { view, q: params.get("q") ?? "", page: Math.max(1, parseInt(params.get("page"), 10) || 1) };
  const guideView = view === "guides" || view === "review";
  if (guideView && data.places.has(params.get("place"))) filters.place = params.get("place");
  for (const key of ["county", "level", "subject", "type", "trust"]) {
    const select = $("#" + key);
    select.hidden = (key === "type" && !guideView) || (key === "trust" && view !== "guides");
    select.value = select.hidden ? "" : params.get(key) ?? "";
    if (!select.value) select.value = "";
    if (select.value) filters[key] = select.value;
  }
  $(".gap").hidden = view !== "governments" || !filters.subject;
  filters.missing = !$(".gap").hidden && params.get("missing") === "1";
  $("#missing").checked = filters.missing;
  $(".due").hidden = view === "sources";
  filters.due = !$(".due").hidden && params.get("due") === "1";
  $("#due").checked = filters.due;
  if ($("#q").value !== filters.q) $("#q").value = filters.q;
  $("#q").placeholder = guideView ? "Search guides, places or keywords" : view === "sources" ? "Search source URLs" : "Search governments or aliases";
  for (const b of document.querySelectorAll(".tab")) b.setAttribute("aria-pressed", view === b.dataset.view);
  highlight();

  columns = columnsFor(view);
  results = selectRows(data, filters, today);
  const sort = Number(params.get("sort"));
  const index = params.has("sort") && Number.isInteger(sort) && columns[sort] ? sort : view === "sources" ? 2 : 0;
  const desc = params.has("sort") ? params.get("desc") === "1" : view === "sources";
  if (params.has("sort")) Object.assign(filters, { sort: String(index), desc: desc ? "1" : "" });
  const key = columns[index].sort ?? columns[index].value;
  const collator = new Intl.Collator("en-US", { numeric: true, sensitivity: "base" });
  results.sort((a, b) => (desc ? -1 : 1) * collator.compare(key(a), key(b)));
  const order = $("#order");
  order.replaceChildren();
  const head = el("tr");
  columns.forEach((column, i) => {
    order.add(new Option(column.label + " ↑", i + "-0"));
    order.add(new Option(column.label + " ↓", i + "-1"));
    const th = el("th");
    const active = i === index;
    const arrow = active ? (desc ? " ↓" : " ↑") : "";
    if (active) th.setAttribute("aria-sort", desc ? "descending" : "ascending");
    th.append(button(column.label + arrow, () => change({ sort: String(i), desc: active && !desc ? "1" : "" }), "sort"));
    head.append(th);
  });
  order.value = index + "-" + Number(desc);
  $(".mobile-sort").hidden = !results.length;
  $("thead").replaceChildren(head);
  const pages = Math.ceil(results.length / perPage);
  filters.page = Math.min(filters.page, pages || 1);
  const start = (filters.page - 1) * perPage;
  const rows = results.slice(start, start + perPage);
  $("tbody").replaceChildren(...rows.map(row => {
    const tr = el("tr");
    for (const col of columns) {
      const td = el("td");
      td.dataset.label = col.label;
      td.append(col.show ? col.show(row) : String(col.value(row)));
      tr.append(td);
    }
    return tr;
  }));
  const label = { governments: "governments", sources: "source URLs", review: "drafts", guides: "guides" }[view];
  let info = filters.place ? data.places.get(filters.place).name : "";
  if (view === "governments") {
    info = filters.missing ? "No direct guide for this subject" : "Direct guides per government";
  }
  $("#count").textContent = [`${num(results.length)} ${results.length === 1 ? label.slice(0, -1) : label}`, info].filter(Boolean).join(" · ");
  $("#reset").hidden = !["place", "county", "subject", "q", "level", "type", "trust", "due"].some(k => filters[k]);
  $("#csv").disabled = !results.length;
  $(".table").hidden = !results.length;
  $("#empty").hidden = !!results.length;
  $("#pages").hidden = pages <= 1;
  $("#prev").disabled = filters.page <= 1;
  $("#next").disabled = filters.page >= pages;
  $("#page").textContent = `Page ${filters.page} of ${pages}`;
  if (scroll) {
    $("#explore").focus({ preventScroll: true });
    $("#explore").scrollIntoView({ block: "start" });
  }
}

try {
  const [snapshot, map] = await Promise.all([getJSON("coverage.json"), getJSON("counties.json")]);
  data = model(snapshot, map);
  overview(map);
  setupFilters();
  $("#dashboard").hidden = false;
  $("#loading").hidden = true;
  render(location.search.length > 1 || location.hash === "#explore");
  window.onpopstate = () => {
    $("dialog").close();
    render(false);
  };
} catch (error) {
  console.error(error);
  $("#dashboard").hidden = true;
  $("#loading").hidden = false;
  $("#loading").replaceChildren("Coverage could not load. ", link("Read the report on GitHub", repo + "/blob/main/COVERAGE.md"));
}
