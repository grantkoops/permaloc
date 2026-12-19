import type { BarItem } from "@/components/BarList";
import { href, type Filters } from "@/lib/filters";
import { CONCLUSION_LABELS, REQUEST_LABELS, TOPIC_LABELS, countryName, label, regionName } from "@/lib/labels";
import type { overview, Row } from "@/lib/queries";

export type Overview = Awaited<ReturnType<typeof overview>>;
export type Breakdown = { title: string; note?: string; total: number; items: BarItem[]; empty?: string };

const LINES = ["CleanLine XL", "CleanLine", "ProSlide LT", "ProSlide", "ProLine", "PermaStrip", "StructurEdge", "BrickBlock", "AsphaltEdge", "AthletEdge", "GeoEdge", "ResinStop"];
/** Product line named in a recommendation such as '3/16" x 1-5/8" StructurEdge'. */
const lineOf = (rec: string | null) => (rec ? LINES.find((l) => rec.toLowerCase().includes(l.toLowerCase())) : undefined);
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/**
 * Every breakdown on the dashboard, built once so the overview summary cards and the
 * drill-down pages show the same numbers. Clicking a row filters `path` by that value.
 */
export function breakdowns(o: Overview, f: Filters, path: string) {
  const t = o.totals;
  const go = (over: Partial<Filters>) => href(path, f, over);
  const items = (rows: Row[], name: (r: Row) => string, link?: (r: Row) => Partial<Filters> | undefined, active?: (r: Row) => boolean): BarItem[] =>
    rows.map((r) => {
      const l = link?.(r);
      return { label: name(r), value: r.n, href: l ? go(l) : undefined, active: active?.(r) };
    });

  return {
    countries: {
      title: "Countries",
      total: t.sessions,
      items: items(o.countries, (r) => countryName(r.key), (r) => (r.key ? { country: r.key, region: undefined } : undefined), (r) => r.key === f.country),
    },
    regions: {
      title: "States & provinces",
      total: t.sessions,
      items: o.regions.map((r) => ({
        label: regionName(r.key2 ?? null, r.key),
        sub: r.key2 && r.key2 !== "US" ? countryName(r.key2) : undefined,
        value: r.n,
        href: go({ country: r.key2 ?? undefined, region: r.key ?? undefined }),
        active: r.key === f.region,
      })),
    },
    cities: { title: "Cities", total: t.sessions, items: o.cities.map((r) => ({ label: r.key ?? "Unknown", sub: r.key2 ?? undefined, value: r.n })) },
    channels: {
      title: "Traffic channels",
      note: "What brought the visit where the chat started",
      total: t.sessions,
      items: items(o.channels, (r) => r.key ?? "Not recorded"),
    },
    campaigns: {
      title: "Campaigns",
      note: "From utm_campaign",
      total: t.sessions,
      empty: "No campaign-tagged visits in this range",
      items: o.campaigns.map((r) => ({ label: r.key ?? "", sub: r.key2 || undefined, value: r.n })),
    },
    pages: {
      title: "Pages where chats started",
      total: t.sessions,
      items: items(o.pages, (r) => (r.key ?? "").replace(/^https?:\/\/(www\.)?/, "")),
    },
    discussed: {
      title: "Products discussed",
      note: "Sessions mentioning each product line",
      total: t.sessions,
      items: items(o.productsDiscussed, (r) => r.key ?? "", (r) => (r.key ? { product: r.key } : undefined), (r) => r.key === f.product),
    },
    recommended: {
      title: "Products recommended",
      note: "Exact sizes from the decision tree",
      total: t.recommended,
      empty: "No recommendations in this range",
      items: items(o.productsRecommended, (r) => r.key ?? "", (r) => {
        const l = lineOf(r.key);
        return l ? { product: l } : undefined;
      }),
    },
    applications: { title: "Applications", note: "First answer in the product guide", total: t.sessions, items: items(o.applications, (r) => r.key ?? "") },
    conclusions: {
      title: "Session conclusions",
      note: "How each conversation ended",
      total: t.sessions,
      items: items(o.conclusions, (r) => label(CONCLUSION_LABELS, r.key), (r) => (r.key ? { conclusion: r.key } : undefined), (r) => r.key === f.conclusion),
    },
    sentiment: {
      title: "Visitor sentiment",
      total: t.sessions,
      items: items(o.sentiment, (r) => (r.key ? cap(r.key) : "Not classified"), (r) => (r.key ? { sentiment: r.key } : undefined), (r) => r.key === f.sentiment),
    },
    topics: {
      title: "Topics",
      total: t.sessions,
      items: items(o.topics, (r) => label(TOPIC_LABELS, r.key), (r) => (r.key ? { topic: r.key } : undefined), (r) => r.key === f.topic),
    },
    requests: {
      title: "Lead requests",
      total: t.leads,
      empty: "No leads in this range",
      items: items(o.requests, (r) => label(REQUEST_LABELS, r.key ?? "other")),
    },
  } satisfies Record<string, Breakdown>;
}
