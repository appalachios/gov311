// Inferred navigation labels for the dashboard only. First match wins within
// each field, so property taxes precede property and council votes precede elections.
const subjects = [
  ["Disasters & flood maps", /\b(floods?|disasters?|fema|emergency alerts)\b/],
  ["Taxes & finances", /\b(tax(es|payer)?|irs|unclaimed property|retirement plan|financial institution|insurance complaint)\b/],
  ["Land & permits",
    /\b(property|parcels?|deeds?|easement|annexation|subdivision|rezon(e|ing)|zoning|permits?|construction|building|build)\b/,
    /\b(codes department|code violation|historic review|septic|environmental|wildlife|wetland|brownfield|soil and water|farm)\b/],
  ["Education & recreation",
    /\b(schools?|college|students?|education|head start|library|museum|vacation|campsite|fishing|arts)\b/],
  ["Laws & meetings",
    /\b(ordinances?|charter|amendment|legislat\w+|meetings?|agenda|council|commission|aldermen|board (item|packet))\b/,
    /\b(county (business|resolution|vote)|(federal|caption|track a) bill|rules?|public chapter|private acts|laws?|statutes?|budget|government audit)\b/],
  ["Elections", /\b(elections?|polling|votes?|voters?|voting|ballots?|campaign finance)\b/],
  ["Utilities & waste", /\b(utilit(y|ies)|water|sewer|energy|trash|garbage|waste|recycling|sanitation|convenience center)\b/],
  ["Transportation & mail", /\b(transit|paratransit|bus|roads?|street|drainage|vehicle|driver|mail)\b/],
  ["Housing", /\b(housing|rental|renter|eviction|home loans?|home repair|occupied home)\b/],
  ["Public records & ID", /\b(records?|foia|certificate|marriage license|passport|social security card)\b/],
  ["Health & benefits",
    /\b(health|addiction|medicare|medicaid|tenncare|wic|food|snap|211|assistance|benefits?|disability|social security)\b/,
    /\b(veterans?|military|child|childrens services|early intervention|families first|long term support|adult protective services)\b/],
  ["Business & jobs",
    /\b(business|licensing board|contractor|contracts?|sba|llc|employer|grants?|awards|charit(y|ies))\b/,
    /\b(jobs?|employment|unemployment|vocational|wages|work injury)\b/],
  ["Courts & safety",
    /\b(courts?|legal|immigration|parole|police|sheriff|911|prison|ticket|fraud|scam|identity theft)\b/,
    /\b(consumer complaint|discrimination|animal problem|background check)\b/],
  ["Government offices",
    /\b(offices?|311|city hall|town hall|city recorder|county clerk|district|directory)\b/,
    /\b(constituent services|federal case|city application|county for an address)\b/],
];

export function subjectFor({ id, meta }) {
  // Prefer the guide slug without its jurisdiction. An office directory may
  // mention deeds in its keywords without actually explaining how to get one.
  for (const field of [id.split("/").at(-1), meta.title, ...(meta.keywords ?? [])]) {
    const text = field.toLowerCase().replaceAll("-", " ");
    for (const [subject, ...patterns] of subjects) {
      if (patterns.some((pattern) => pattern.test(text))) return subject;
    }
  }
  return "Other";
}
