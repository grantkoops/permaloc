import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import postgres from "postgres";
import { channelOf, type Attribution } from "./attribution";
import { z } from "zod";

// Session analytics for the reporting dashboard (see dashboard/).
// Every chat turn upserts one row per conversation into chat_sessions. Nothing is
// recorded unless DATABASE_URL is set, and a database failure never breaks the chat.

export const PRODUCT_LINES = [
  "CleanLine XL",
  "CleanLine",
  "ProLine",
  "ProSlide",
  "PermaStrip",
  "StructurEdge",
  "BrickBlock",
  "AsphaltEdge",
  "AthletEdge",
  "GeoEdge",
  "GeoTerrace",
  "ResinStop",
  "StraightEdge",
  "BedFlex",
] as const;

export const CONCLUSIONS = [
  "lead_submitted",
  "product_recommended",
  "referred_to_specialist",
  "found_dealer_or_rep",
  "quantity_estimate",
  "question_answered",
  "unresolved",
  "abandoned",
  "off_topic",
] as const;

export const TOPICS = [
  "product_selection",
  "specs",
  "installation",
  "quantities",
  "pricing_quote",
  "where_to_buy",
  "samples",
  "company_info",
  "other",
] as const;

export const SCHEMA_SQL = `
create table if not exists chat_sessions (
  id                text primary key,
  visitor_id        text,
  started_at        timestamptz not null default now(),
  last_message_at   timestamptz not null default now(),
  user_messages     integer not null default 0,
  country           text,
  region            text,
  city              text,
  page_url          text,
  application       text,
  recommended_product text,
  products          text[] not null default '{}',
  tools_used        text[] not null default '{}',
  lead_submitted    boolean not null default false,
  lead_request_type text,
  lead_customer_type text,
  transferred_to_specialist boolean not null default false,
  rep_lookup_region text,
  outcome           text,
  conclusion        text,
  topics            text[] not null default '{}',
  customer_type     text,
  sentiment         text,
  summary           text,
  classified_at     timestamptz,
  transcript        jsonb
);
create index if not exists chat_sessions_started_at_idx on chat_sessions (started_at desc);
create index if not exists chat_sessions_visitor_idx on chat_sessions (visitor_id);
alter table chat_sessions add column if not exists lead_details jsonb;
alter table chat_sessions add column if not exists channel text;
alter table chat_sessions add column if not exists first_channel text;
alter table chat_sessions add column if not exists referrer text;
alter table chat_sessions add column if not exists landing_page text;
alter table chat_sessions add column if not exists utm_source text;
alter table chat_sessions add column if not exists utm_medium text;
alter table chat_sessions add column if not exists utm_campaign text;
alter table chat_sessions add column if not exists utm_term text;
alter table chat_sessions add column if not exists utm_content text;
alter table chat_sessions add column if not exists gclid text;
alter table chat_sessions add column if not exists fbclid text;
alter table chat_sessions add column if not exists ga_client_id text;
alter table chat_sessions add column if not exists attribution jsonb;
`;

// Trigram indexes so the dashboard's search box (summary / transcript "contains") stays fast as
// conversations pile up. Kept apart from SCHEMA_SQL: if the database refuses the extension,
// recording chats must keep working, and search just falls back to a scan.
const SEARCH_INDEX_SQL = [
  `create extension if not exists pg_trgm`,
  `create index if not exists chat_sessions_summary_trgm on chat_sessions using gin (summary gin_trgm_ops)`,
  `create index if not exists chat_sessions_transcript_trgm on chat_sessions using gin ((transcript::text) gin_trgm_ops)`,
];
let searchIndexReady: Promise<unknown> | null = null;

type Sql = ReturnType<typeof postgres>;
let sql: Sql | null = null;
let schemaReady: Promise<unknown> | null = null;

function db(): Sql | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  if (!sql) {
    // prepare:false keeps it compatible with transaction-mode poolers (Neon, Supabase, PgBouncer).
    sql = postgres(url, { max: 1, prepare: false, idle_timeout: 20, onnotice: () => {} });
  }
  schemaReady ??= sql.unsafe(SCHEMA_SQL).catch((e) => {
    schemaReady = null;
    throw e;
  });
  const conn = sql;
  searchIndexReady ??= schemaReady
    .then(async () => {
      for (const stmt of SEARCH_INDEX_SQL) await conn.unsafe(stmt);
    })
    .catch((e) => console.error("[analytics] search index setup skipped", (e as Error).message));
  return sql;
}

/** The contact details a visitor sent to sales, kept so staff can follow up from the dashboard. */
export type LeadDetails = {
  name?: string;
  email?: string;
  phone?: string;
  company?: string;
  customer_type?: string;
  location?: string;
  request_type?: string;
  products_of_interest?: string;
  project_details?: string;
  via?: "form" | "chat";
  submitted_at?: string;
};

const LEAD_KEYS = ["name", "email", "phone", "company", "customer_type", "location", "request_type", "products_of_interest", "project_details"] as const;
export function leadDetails(input: Record<string, unknown>, via: "form" | "chat"): LeadDetails {
  const d: LeadDetails = { via, submitted_at: new Date().toISOString() };
  for (const k of LEAD_KEYS) {
    const v = input[k];
    if (typeof v === "string" && v.trim()) d[k] = v.trim().slice(0, 2000);
  }
  return d;
}

/** What the chat route learned during one turn. */
export type TurnSignals = {
  application?: string;
  recommendedProduct?: string;
  products: Set<string>;
  tools: Set<string>;
  lead?: { request_type?: string; customer_type?: string; details?: LeadDetails };
  transferred: boolean;
  repRegion?: string;
  assistantText: string;
};

export function newTurnSignals(): TurnSignals {
  return { products: new Set(), tools: new Set(), transferred: false, assistantText: "" };
}

/** Pull analytics signals out of one tool call and its result. */
export function noteToolCall(s: TurnSignals, name: string, input: unknown, resultJson: string, isError: boolean) {
  s.tools.add(name);
  if (isError) return;
  const inp = (input ?? {}) as Record<string, unknown>;
  let res: Record<string, unknown> = {};
  try {
    res = JSON.parse(resultJson);
  } catch {}
  if (name === "recommend_product") {
    const answers = Array.isArray(inp.answers) ? (inp.answers as string[]) : [];
    if (answers[0]) s.application = answers[0];
    if (res.status === "recommendation" && typeof res.recommendation === "string") {
      s.recommendedProduct = primaryLine(res.recommendation);
      productsIn(res.recommendation.split("\n").slice(0, 2).join(" ")).forEach((p) => s.products.add(p));
    }
    if (res.status === "transfer_to_specialist") s.transferred = true;
  } else if (name === "lookup_product_specs") {
    productsIn([inp.product_line, inp.text].filter((v) => typeof v === "string").join(" ")).forEach((p) => s.products.add(p));
    if (Array.isArray(res.parts)) (res.parts as { description?: string }[]).forEach((p) => productsIn(p.description ?? "").forEach((x) => s.products.add(x)));
  } else if (name === "show_installation_diagram" && typeof inp.product === "string") {
    s.products.add(inp.product);
  } else if (name === "calculate_materials" && typeof res.product === "string") {
    productsIn(res.product).forEach((p) => s.products.add(p));
  } else if (name === "find_sales_contact" && typeof inp.region === "string") {
    s.repRegion = inp.region.trim().toUpperCase().slice(0, 10);
  } else if (name === "submit_lead") {
    s.lead = { request_type: str(inp.request_type), customer_type: str(inp.customer_type), details: leadDetails(inp, "chat") };
    if (typeof inp.products_of_interest === "string") productsIn(inp.products_of_interest).forEach((p) => s.products.add(p));
  }
}

const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 60) : undefined);

function primaryLine(rec: string) {
  const line = rec
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l && !/^recommend(ed)?:?$/i.test(l));
  return (line ?? rec).slice(0, 120);
}

/** Product line names mentioned in free text ("CleanLine XL" wins over "CleanLine"). */
export function productsIn(text: string): string[] {
  const found: string[] = [];
  let rest = text;
  for (const p of PRODUCT_LINES) {
    const re = new RegExp(`\\b${p.replace(/ /g, "\\s+")}\\b`, "gi");
    if (re.test(rest)) {
      found.push(p);
      rest = rest.replace(re, " ");
    }
  }
  return found;
}

/** Simple rules-based outcome, always available even when the AI classifier is off. */
function ruleOutcome(row: { lead_submitted: boolean; transferred_to_specialist: boolean; recommended_product: string | null; rep_lookup_region: string | null; tools_used: string[]; user_messages: number }) {
  if (row.lead_submitted) return "lead_submitted";
  if (row.transferred_to_specialist) return "referred_to_specialist";
  if (row.recommended_product) return "product_recommended";
  if (row.rep_lookup_region) return "found_dealer_or_rep";
  if (row.tools_used.includes("calculate_materials")) return "quantity_estimate";
  if (row.user_messages <= 1) return "abandoned";
  return "question_answered";
}

export type RecordInput = {
  sessionId: string;
  visitorId?: string;
  pageUrl?: string;
  attribution?: Attribution | null;
  headers: Headers;
  messages: { role: string; content: string }[]; // the visitor's history, as sent
  signals: TurnSignals;
};

const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
export const validId = (v: unknown): v is string => typeof v === "string" && ID_RE.test(v);

/**
 * Save where the visitor came from, once per conversation: columns hold the latest source
 * (what brought this visit); the full first/latest record is kept in the attribution column.
 */
async function saveAttribution(sql: Sql, sessionId: string, a?: Attribution | null) {
  if (!a) return;
  const t = a.last ?? a.first ?? {};
  const n = (v?: string) => v ?? null;
  await sql`
    update chat_sessions set
      channel = coalesce(channel, ${channelOf(a.last ?? a.first)}),
      first_channel = coalesce(first_channel, ${channelOf(a.first ?? a.last)}),
      referrer = coalesce(referrer, ${n(t.referrer)}),
      landing_page = coalesce(landing_page, ${n(t.landing)}),
      utm_source = coalesce(utm_source, ${n(t.source)}),
      utm_medium = coalesce(utm_medium, ${n(t.medium)}),
      utm_campaign = coalesce(utm_campaign, ${n(t.campaign)}),
      utm_term = coalesce(utm_term, ${n(t.term)}),
      utm_content = coalesce(utm_content, ${n(t.content)}),
      gclid = coalesce(gclid, ${n(t.gclid ?? t.gbraid ?? t.wbraid)}),
      fbclid = coalesce(fbclid, ${n(t.fbclid)}),
      ga_client_id = coalesce(ga_client_id, ${n(a.gaClientId)}),
      attribution = coalesce(attribution, ${sql.json(a)})
    where id = ${sessionId}`;
}

/** Upsert the session row after a turn, then (optionally) classify the conversation. */
export async function recordTurn(input: RecordInput) {
  const sql = db();
  if (!sql || !validId(input.sessionId)) return;
  try {
    await schemaReady;
    const h = input.headers;
    // Vercel adds these geolocation headers on every request; elsewhere they're absent.
    const country = h.get("x-vercel-ip-country") || null;
    const region = h.get("x-vercel-ip-country-region") || null;
    const city = decodeHeader(h.get("x-vercel-ip-city"));
    const s = input.signals;

    const userMessages = input.messages.filter((m) => m.role === "user").length;
    const transcript = storeTranscripts()
      ? [...input.messages.map((m) => ({ role: m.role, content: m.content })), ...(s.assistantText ? [{ role: "assistant", content: s.assistantText }] : [])]
      : null;
    const mentioned = productsIn(input.messages.map((m) => m.content).join("\n") + "\n" + s.assistantText);
    const products = [...new Set([...s.products, ...mentioned])];

    const [row] = await sql<
      { lead_submitted: boolean; transferred_to_specialist: boolean; recommended_product: string | null; rep_lookup_region: string | null; tools_used: string[]; user_messages: number }[]
    >`
      insert into chat_sessions (id, visitor_id, user_messages, country, region, city, page_url, application, recommended_product,
        products, tools_used, lead_submitted, lead_request_type, lead_customer_type, transferred_to_specialist, rep_lookup_region, transcript,
        lead_details)
      values (${input.sessionId}, ${validId(input.visitorId) ? input.visitorId : null}, ${userMessages}, ${country}, ${region}, ${city},
        ${cleanUrl(input.pageUrl)}, ${s.application ?? null}, ${s.recommendedProduct ?? null}, ${products}, ${[...s.tools]},
        ${!!s.lead}, ${s.lead?.request_type ?? null}, ${s.lead?.customer_type ?? null}, ${s.transferred}, ${s.repRegion ?? null},
        ${transcript ? sql.json(transcript) : null}, ${s.lead?.details ? sql.json(s.lead.details) : null})
      on conflict (id) do update set
        last_message_at = now(),
        user_messages = greatest(chat_sessions.user_messages, excluded.user_messages),
        country = coalesce(chat_sessions.country, excluded.country),
        region = coalesce(chat_sessions.region, excluded.region),
        city = coalesce(chat_sessions.city, excluded.city),
        page_url = coalesce(chat_sessions.page_url, excluded.page_url),
        visitor_id = coalesce(chat_sessions.visitor_id, excluded.visitor_id),
        application = coalesce(excluded.application, chat_sessions.application),
        recommended_product = coalesce(excluded.recommended_product, chat_sessions.recommended_product),
        products = array(select distinct unnest(chat_sessions.products || excluded.products)),
        tools_used = array(select distinct unnest(chat_sessions.tools_used || excluded.tools_used)),
        lead_submitted = chat_sessions.lead_submitted or excluded.lead_submitted,
        lead_request_type = coalesce(excluded.lead_request_type, chat_sessions.lead_request_type),
        lead_customer_type = coalesce(excluded.lead_customer_type, chat_sessions.lead_customer_type),
        transferred_to_specialist = chat_sessions.transferred_to_specialist or excluded.transferred_to_specialist,
        rep_lookup_region = coalesce(excluded.rep_lookup_region, chat_sessions.rep_lookup_region),
        transcript = coalesce(excluded.transcript, chat_sessions.transcript),
        lead_details = coalesce(excluded.lead_details, chat_sessions.lead_details)
      returning lead_submitted, transferred_to_specialist, recommended_product, rep_lookup_region, tools_used, user_messages`;

    await sql`update chat_sessions set outcome = ${ruleOutcome(row)} where id = ${input.sessionId}`;
    await saveAttribution(sql, input.sessionId, input.attribution);

    // The AI analysis (topics, conclusion, summary...) runs on a schedule, not per message: see analyzePending.
  } catch (e) {
    console.error("[analytics] record failed", (e as Error).message);
  }
}

/**
 * AI analysis for conversations that are new or have new messages since their last analysis.
 * Runs every 30 minutes (vercel.json schedule -> /api/analyze) and from the dashboard's
 * "Refresh analysis" button. Stops early when the time budget runs out; the rest wait for the next run.
 */
export async function analyzePending({ limit = 200, budgetMs = 240_000, concurrency = 4 } = {}) {
  const sql = db();
  if (!sql || process.env.ANALYTICS_CLASSIFY === "off") return { analyzed: 0, failed: 0, remaining: 0, configured: false };
  const q: Sql = sql;
  const started = Date.now();
  await schemaReady;
  const pendingWhere = sql`transcript is not null and user_messages > 0 and (classified_at is null or classified_at < last_message_at)`;
  const rows = await sql<
    { id: string; transcript: { role: string; content: string }[]; last_message_at: string; lead_submitted: boolean; recommended_product: string | null; transferred_to_specialist: boolean; rep_lookup_region: string | null }[]
  >`
    select id, transcript, last_message_at::text as last_message_at, lead_submitted, recommended_product, transferred_to_specialist, rep_lookup_region
    from chat_sessions where ${pendingWhere}
    order by last_message_at desc limit ${limit}`;

  let analyzed = 0;
  let failed = 0;
  let next = 0;
  async function worker() {
    while (next < rows.length && Date.now() - started < budgetMs) {
      const r = rows[next++];
      const c = await classify(r.transcript, r);
      if (!c) {
        failed++;
        continue;
      }
      // Mark it analyzed only if no message arrived while it was being analyzed (else it's picked up next run).
      // Compared in SQL as text: a JS Date drops the microseconds and would leave the row looking out of date forever.
      await q`
        update chat_sessions set conclusion = ${c.conclusion}, topics = ${c.topics}, customer_type = ${c.customer_type},
          sentiment = ${c.sentiment}, summary = ${c.summary},
          products = array(select distinct unnest(products || ${c.products}::text[])),
          classified_at = case when last_message_at::text = ${r.last_message_at} then last_message_at else classified_at end
        where id = ${r.id}`;
      analyzed++;
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, rows.length) }, worker));
  const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from chat_sessions where ${pendingWhere}`;
  return { analyzed, failed, remaining: n, configured: true };
}

/** Record a lead sent from the chat window's contact form (no chat turn involved). */
export async function recordFormLead(input: {
  sessionId: string;
  visitorId?: string;
  pageUrl?: string;
  attribution?: Attribution | null;
  headers: Headers;
  details: LeadDetails;
}) {
  const sql = db();
  if (!sql || !validId(input.sessionId)) return;
  try {
    await schemaReady;
    const h = input.headers;
    const d = input.details;
    const products = productsIn([d.products_of_interest, d.project_details].filter(Boolean).join(" "));
    await sql`
      insert into chat_sessions (id, visitor_id, country, region, city, page_url, products, tools_used,
        lead_submitted, lead_request_type, lead_customer_type, lead_details, outcome)
      values (${input.sessionId}, ${validId(input.visitorId) ? input.visitorId : null}, ${h.get("x-vercel-ip-country") || null},
        ${h.get("x-vercel-ip-country-region") || null}, ${decodeHeader(h.get("x-vercel-ip-city"))}, ${cleanUrl(input.pageUrl)},
        ${products}, ${["contact_form"]}, true, ${d.request_type ?? null}, ${d.customer_type ?? null}, ${sql.json(d)}, 'lead_submitted')
      on conflict (id) do update set
        last_message_at = now(),
        products = array(select distinct unnest(chat_sessions.products || excluded.products)),
        tools_used = array(select distinct unnest(chat_sessions.tools_used || excluded.tools_used)),
        lead_submitted = true,
        lead_request_type = excluded.lead_request_type,
        lead_customer_type = coalesce(excluded.lead_customer_type, chat_sessions.lead_customer_type),
        lead_details = excluded.lead_details,
        outcome = 'lead_submitted',
        conclusion = case when chat_sessions.conclusion is null then null else 'lead_submitted' end`;
    await saveAttribution(sql, input.sessionId, input.attribution);
  } catch (e) {
    console.error("[analytics] lead record failed", (e as Error).message);
  }
}

const storeTranscripts = () => process.env.ANALYTICS_STORE_TRANSCRIPTS !== "off";

function decodeHeader(v: string | null) {
  if (!v) return null;
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

/** Keep only origin + path of the host page (query strings can carry personal data). */
function cleanUrl(u?: string) {
  if (!u) return null;
  try {
    const url = new URL(u);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return (url.origin + url.pathname).slice(0, 300);
  } catch {
    return null;
  }
}

// ---------- AI classification of the conversation ----------

const Classification = z.object({
  conclusion: z.enum(CONCLUSIONS),
  topics: z.array(z.enum(TOPICS)),
  products: z.array(z.enum(PRODUCT_LINES)),
  customer_type: z.enum(["contractor", "landscape_architect", "distributor", "homeowner", "other", "unknown"]),
  sentiment: z.enum(["positive", "neutral", "negative"]),
  summary: z.string(),
});

const CLASSIFIER_PROMPT = `You label website chat conversations between visitors and the Permaloc assistant (aluminum landscape edging) for an internal reporting dashboard.
Return:
- conclusion: how the conversation ended, the single best fit.
  lead_submitted = visitor's contact details were sent to sales; product_recommended = visitor got a specific product recommendation;
  referred_to_specialist = sent to a Permaloc product specialist; found_dealer_or_rep = got a rep, dealer or where-to-buy answer;
  quantity_estimate = got a materials/quantity calculation; question_answered = a product, spec or install question was answered;
  unresolved = the assistant could not help or the visitor seemed unsatisfied; abandoned = visitor left after little or no real exchange;
  off_topic = nothing to do with Permaloc.
  When several apply, prefer the earliest in that list.
- topics: every subject the visitor raised.
- products: Permaloc product lines that were discussed or recommended.
- customer_type: who the visitor appears to be, or unknown.
- sentiment: the visitor's apparent satisfaction.
- summary: one plain sentence (max 25 words) on what the visitor wanted and how it ended. Do not include names, emails or phone numbers.`;

let anthropic: Anthropic | null = null;

async function classify(convo: { role: string; content: string }[], facts: { lead_submitted: boolean; recommended_product: string | null; transferred_to_specialist: boolean; rep_lookup_region: string | null }) {
  anthropic ??= new Anthropic();
  const transcript = convo
    .slice(-30)
    .map((m) => `${m.role === "user" ? "VISITOR" : "ASSISTANT"}: ${m.content.slice(0, 2000)}`)
    .join("\n\n");
  const known = [
    facts.lead_submitted && "A lead was submitted to sales.",
    facts.recommended_product && `The decision tree recommended: ${facts.recommended_product}.`,
    facts.transferred_to_specialist && "The decision tree routed this to a specialist.",
    facts.rep_lookup_region && `A sales contact lookup ran for ${facts.rep_lookup_region}.`,
  ]
    .filter(Boolean)
    .join(" ");
  try {
    const res = await anthropic.beta.messages.parse({
      model: process.env.ANALYTICS_MODEL || "claude-opus-5-5",
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(Classification) },
      system: CLASSIFIER_PROMPT,
      messages: [{ role: "user", content: `<conversation>\n${transcript}\n</conversation>\n\nKnown facts from the system: ${known || "none"}` }],
    });
    if (res.stop_reason === "refusal") return null;
    return res.parsed_output ?? null;
  } catch (e) {
    console.error("[analytics] classify failed", (e as Error).message);
    return null;
  }
}

// ---- Popular topics, for the chat window's suggested questions ----
let topicCache: { at: number; topics: { topic: string; n: number }[]; sessions: number } | null = null;

/** Topic counts from the last 30 days of real conversations (demo data excluded). Cached for 10 minutes. */
export async function popularTopics(): Promise<{ topics: { topic: string; n: number }[]; sessions: number }> {
  if (topicCache && Date.now() - topicCache.at < 10 * 60_000) return topicCache;
  const sql = db();
  if (!sql) return { topics: [], sessions: 0 };
  try {
    await schemaReady;
    const rows = await sql<{ topic: string; n: number }[]>`
      select t as topic, count(*)::int as n
      from chat_sessions, unnest(topics) as t
      where started_at > now() - interval '30 days' and id not like 'demo-%'
      group by t order by n desc`;
    const [{ sessions }] = await sql<{ sessions: number }[]>`
      select count(*)::int as sessions from chat_sessions
      where started_at > now() - interval '30 days' and id not like 'demo-%'`;
    topicCache = { at: Date.now(), topics: rows.map((r) => ({ topic: r.topic, n: r.n })), sessions };
    return topicCache;
  } catch (e) {
    console.error("[analytics] popularTopics failed", e);
    return { topics: [], sessions: 0 };
  }
}
