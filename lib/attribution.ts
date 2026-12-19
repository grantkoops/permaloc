// Where a visitor came from. The bubble script (public/widget.js) collects this on the host page
// and passes it to the chat, which sends it along with each turn and lead.
// "first" = the first source ever seen for this browser (90-day cookie); "last" = the most recent one.

export type Touch = {
  source?: string;
  medium?: string;
  campaign?: string;
  term?: string;
  content?: string;
  gclid?: string;
  gbraid?: string;
  wbraid?: string;
  fbclid?: string;
  referrer?: string; // origin + path of the page that linked here (external sites only)
  landing?: string; // origin + path of the first page of that visit
  ts?: number;
};

export type Attribution = {
  first?: Touch;
  last?: Touch;
  gaClientId?: string;
};

const TOUCH_KEYS = ["source", "medium", "campaign", "term", "content", "gclid", "gbraid", "wbraid", "fbclid"] as const;

function text(v: unknown, max = 200) {
  if (typeof v !== "string") return undefined;
  // Printable characters only; no markup.
  const s = v.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, max);
  return s || undefined;
}

/** Origin + path only: query strings can carry personal data. */
export function cleanPageUrl(u: unknown): string | undefined {
  if (typeof u !== "string" || !u) return undefined;
  try {
    const url = new URL(u);
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    return (url.origin + url.pathname).slice(0, 300);
  } catch {
    return undefined;
  }
}

function cleanTouch(raw: unknown): Touch | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const t: Touch = {};
  for (const k of TOUCH_KEYS) {
    const v = text(r[k]);
    if (v) t[k] = v;
  }
  t.referrer = cleanPageUrl(r.referrer);
  t.landing = cleanPageUrl(r.landing);
  if (typeof r.ts === "number" && Number.isFinite(r.ts) && r.ts > 0) t.ts = Math.floor(r.ts);
  return Object.values(t).some((v) => v !== undefined) ? t : undefined;
}

/** Validate what the browser sent. Returns null when there is nothing usable. */
export function cleanAttribution(raw: unknown): Attribution | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const a: Attribution = {};
  const first = cleanTouch(r.first);
  const last = cleanTouch(r.last);
  if (first) a.first = first;
  if (last) a.last = last;
  const ga = text(r.gaClientId, 60);
  if (ga && /^\d+\.\d+$/.test(ga)) a.gaClientId = ga;
  return a.first || a.last || a.gaClientId ? a : null;
}

const SEARCH = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|brave|baidu|yandex|startpage)\./i;
const SOCIAL = /(^|\.)(facebook|instagram|linkedin|lnkd|twitter|x|t|pinterest|youtube|tiktok|reddit|houzz|nextdoor)\.(com|co|in|it)$/i;
const PAID = /^(cpc|ppc|paid|paidsearch|paid[-_ ]?search|sem|display|cpm|banner|paid[-_ ]?social|paidsocial|social[-_ ]?paid)$/i;
const SOCIAL_SOURCE = /facebook|instagram|meta|linkedin|tiktok|pinterest|twitter|youtube|reddit|^fb$|^ig$/i;

export const CHANNELS = ["Paid search", "Paid social", "Organic search", "Social", "Email", "Referral", "Other campaign", "Direct"] as const;
export type Channel = (typeof CHANNELS)[number];

/** A simple channel label, in the spirit of GA4's default channel groups. */
export function channelOf(t?: Touch): Channel {
  if (!t) return "Direct";
  const medium = t.medium ?? "";
  const source = t.source ?? "";
  let refHost = "";
  try {
    if (t.referrer) refHost = new URL(t.referrer).hostname;
  } catch {}
  const paid = PAID.test(medium);
  const socialSource = SOCIAL_SOURCE.test(source) || SOCIAL.test(refHost);

  if (t.gclid || t.gbraid || t.wbraid) return "Paid search";
  if (paid && (socialSource || /social/i.test(medium))) return "Paid social";
  if (paid) return "Paid search";
  if (/^e-?mail$/i.test(medium) || /newsletter/i.test(source)) return "Email";
  if (/^organic$/i.test(medium)) return "Organic search";
  if (/social/i.test(medium) || (source && socialSource) || t.fbclid) return "Social";
  if (source || medium || t.campaign) return "Other campaign";
  if (SEARCH.test(refHost)) return "Organic search";
  if (SOCIAL.test(refHost)) return "Social";
  if (refHost) return "Referral";
  return "Direct";
}

/** "Paid search · google / cpc · spring-edging" for emails and the dashboard. */
export function describeTouch(t?: Touch): string {
  const channel = channelOf(t);
  if (!t) return channel;
  let refHost = "";
  try {
    if (t.referrer) refHost = new URL(t.referrer).hostname.replace(/^www\./, "");
  } catch {}
  const sm = [t.source, t.medium].filter(Boolean).join(" / ");
  return [channel, sm || refHost, t.campaign && `campaign: ${t.campaign}`].filter(Boolean).join(" · ");
}
