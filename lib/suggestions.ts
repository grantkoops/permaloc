import { popularTopics } from "./analytics";

// Picks the 1-2 suggested questions shown when the chat opens:
//  1. one about the page the visitor is on (a product or application page), if it tells us anything;
//  2. otherwise / then the topics people have asked about most in the last 30 days.
// Where-to-buy questions name the visitor's state or province (from Vercel's IP geolocation).

const MAX = 2;
const MIN_SESSIONS_FOR_TRENDS = 15; // below this, use the default order instead of noisy counts

const REGIONS: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
  DE: "Delaware", DC: "Washington, D.C.", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
  IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
  NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
  RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
  VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};
const PROVINCES: Record<string, string> = {
  AB: "Alberta", BC: "British Columbia", MB: "Manitoba", NB: "New Brunswick", NL: "Newfoundland and Labrador",
  NS: "Nova Scotia", ON: "Ontario", PE: "Prince Edward Island", QC: "Quebec", SK: "Saskatchewan",
};

export function placeName(country?: string | null, region?: string | null): string | null {
  const r = (region ?? "").toUpperCase();
  if (country === "US") return REGIONS[r] ?? null;
  if (country === "CA") return PROVINCES[r] ?? null;
  return null;
}

type Topic = "product_selection" | "quantities" | "where_to_buy" | "installation" | "specs" | "pricing_quote" | "samples";

function topicQuestion(topic: Topic, place: string | null): string {
  switch (topic) {
    case "product_selection":
      return "Help me choose the right edging";
    case "quantities":
      return "How much edging do I need?";
    case "where_to_buy":
      return place ? `Where can I buy Permaloc in ${place}?` : "Where can I buy Permaloc near me?";
    case "installation":
      return "How do I install Permaloc edging?";
    case "specs":
      return "What sizes and finishes are available?";
    case "pricing_quote":
      return "Can I get a quote?";
    case "samples":
      return "Can I get samples?";
  }
}

const DEFAULT_ORDER: Topic[] = ["product_selection", "where_to_buy", "quantities", "installation", "pricing_quote"];
const KNOWN = new Set<string>([...DEFAULT_ORDER, "specs", "samples"]);

// permaloc.com/edging/<slug>/ product pages
const PRODUCT_PAGES: Record<string, string> = {
  "cleanline-xl": "Which CleanLine XL height is right for my project?",
  cleanline: "Which CleanLine size is right for my project?",
  proline: "Is ProLine right for my project?",
  "proslide-lt": "Is ProSlide LT right for my project?",
  proslide: "Which ProSlide size is right for my project?",
  permastrip: "Which PermaStrip size is right for my project?",
  structuredge: "Which StructurEdge size fits my pavers?",
  brickblock: "Which BrickBlock size fits my pavers?",
  asphaltedge: "Which AsphaltEdge size fits my asphalt depth?",
  athletedge: "Which AthletEdge size do I need for my court or track?",
  geoedge: "Which GeoEdge height fits my green roof?",
  "green-roof": "Which GeoEdge height fits my green roof?",
  resinstop: "How does ResinStop install?",
};

// Application and other pages, matched on words in the path
const PAGE_KEYWORDS: [RegExp, string | Topic][] = [
  [/permeable/, "What edging works with permeable pavers?"],
  [/paver|brick/, "Which edging is best for my paver patio?"],
  [/asphalt/, "Which restraint fits my asphalt depth?"],
  [/sport|play|athlet|track/, "What edging works for a court or running track?"],
  [/walkway|aggregate|gravel/, "What edging holds an aggregate walkway?"],
  [/maintenance/, "What should I use for a maintenance strip?"],
  [/landscape-bed|\/beds?\b/, "Which edging is best for my landscape beds?"],
  [/resin/, "How does ResinStop install?"],
  [/install/, "installation"],
  [/dealer|where-to-buy|locator|distributor/, "where_to_buy"],
  [/rfq|quote/, "pricing_quote"],
  [/cad|spec|design-tools|technical/, "specs"],
];

function pageQuestion(pageUrl: string | null | undefined, place: string | null): { q: string; topic?: Topic } | null {
  if (!pageUrl) return null;
  let path: string;
  try {
    path = new URL(pageUrl).pathname.toLowerCase();
  } catch {
    return null;
  }
  const slug = path.match(/\/edging\/([a-z-]+)/)?.[1];
  if (slug && PRODUCT_PAGES[slug]) return { q: PRODUCT_PAGES[slug], topic: "product_selection" };
  for (const [re, out] of PAGE_KEYWORDS) {
    if (!re.test(path)) continue;
    if (KNOWN.has(out)) return { q: topicQuestion(out as Topic, place), topic: out as Topic };
    return { q: out, topic: "product_selection" };
  }
  return null;
}

export async function suggestQuestions(input: { pageUrl?: string | null; country?: string | null; region?: string | null }) {
  const place = placeName(input.country, input.region);
  const out: string[] = [];
  const usedTopics = new Set<string>();

  const fromPage = pageQuestion(input.pageUrl, place);
  if (fromPage) {
    out.push(fromPage.q);
    if (fromPage.topic) usedTopics.add(fromPage.topic);
  }

  const { topics, sessions } = await popularTopics();
  const trending =
    sessions >= MIN_SESSIONS_FOR_TRENDS ? topics.map((t) => t.topic).filter((t): t is Topic => KNOWN.has(t)) : [];
  const order = [...trending, ...DEFAULT_ORDER];

  // With no page signal, lead with what people ask most.
  if (out.length === 0) {
    const top = order.find((t) => t !== "where_to_buy");
    if (top) {
      out.push(topicQuestion(top, place));
      usedTopics.add(top);
    }
  }
  // When we know the visitor's state or province, keep one localized where-to-buy question.
  if (place && out.length < MAX && !usedTopics.has("where_to_buy")) {
    out.push(topicQuestion("where_to_buy", place));
    usedTopics.add("where_to_buy");
  }
  for (const t of order) {
    if (out.length >= MAX) break;
    if (usedTopics.has(t)) continue;
    usedTopics.add(t);
    const q = topicQuestion(t, place);
    if (!out.includes(q)) out.push(q);
  }
  return { suggestions: out.slice(0, MAX), basis: { page: !!fromPage, trending: trending.length > 0, place } };
}
