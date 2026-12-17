import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { loadKnowledge } from "./knowledge";
import { applicationTypes, findExamplePath, walkDecisionTree } from "./decisionTree";
import type { DiagramSpec } from "./diagramTypes";
import { catalogLines, catalogPartCount, jointWaste, lookupCatalog } from "./catalog";
import { CUSTOMER_LABELS, CUSTOMER_TYPES, REQUEST_TYPES, type FormSpec } from "./leadForm";

type BetaTool = Anthropic.Beta.BetaToolUnion;

// ---------- Tool definitions (order is fixed so the prompt cache stays valid) ----------

export function buildTools(): BetaTool[] {
  const { materials } = loadKnowledge();
  const productIds = materials.map((m) => m.id);

  return [
    {
      name: "recommend_product",
      description:
        "Permaloc's official product decision tree. Use it for every product recommendation (which edging/restraint and size to use). " +
        "Pass the visitor's answers so far, in order. It returns either the next question with its valid options " +
        "(status need_answer), or the final recommendation (status recommendation), or transfer_to_specialist. " +
        "Start with answers: [] or with the application type if you already know it. " +
        `Application types: ${applicationTypes().join(", ")}. ` +
        "You may pass several answers at once when the visitor already gave them. Use the option wording returned by the tool.",
      input_schema: {
        type: "object",
        properties: {
          answers: {
            type: "array",
            items: { type: "string" },
            description: "Answers in question order, starting with the application type. Empty to get the first question.",
          },
        },
        required: ["answers"],
        additionalProperties: false,
      },
    },
    {
      name: "lookup_product_specs",
      description:
        `Permaloc's official product catalog (${catalogPartCount()} part numbers). ` + "Use it for any part number, exact size, thickness, finish, " +
        "piece length, weight, stakes included or maximum stakes, connection type, box quantity or box part number, availability " +
        "(stock vs. special order), material, alloy, recycled content or manufacturing location, and for each line's spec sheet, " +
        "install instructions and video links. Look up by part_number, or filter by product_line plus any of height, thickness, finish, length, " +
        "or free text. Set include_alternates only when the visitor asks for other options. " +
        `Product lines: ${catalogLines().join(", ")}.`,
      input_schema: {
        type: "object",
        properties: {
          part_number: { type: "string", description: "Exact part or box part number, e.g. 10300 or 10300-015." },
          product_line: { type: "string" },
          height: { type: "string", description: 'e.g. 4" or 5.5"' },
          thickness: { type: "string", description: 'e.g. 1/8" or 3/16"' },
          finish: { type: "string", description: "Mill, Black DuraFlex, Green DuraFlex, Bronze DuraFlex, Black Anodized…" },
          length: { type: "string", description: "Piece length, e.g. 8' or 16'" },
          text: { type: "string", description: "Words that must appear in the description, e.g. 'corner' or 'grade change'." },
          include_alternates: { type: "boolean", description: "True only when the visitor asks for alternatives (other lengths, finishes, lines, lower-cost options)." },
        },
        additionalProperties: false,
      },
    },
    {
      name: "calculate_materials",
      description:
        "Calculate how many Permaloc edging pieces and stakes a project needs. Always use this instead of doing the arithmetic yourself. " +
        "Call it once you know the product line and the total run length. " +
        (productIds.length ? `Known product ids: ${productIds.join(", ")}.` : "No product data is loaded; tell the user to contact Permaloc."),
      input_schema: {
        type: "object",
        properties: {
          product_id: { type: "string", description: "Product line id from the known list." },
          linear_feet: { type: "number", description: "Total length of edging needed, in feet. Convert meters (x 3.281) first." },
          piece_length_ft: { type: "number", description: "Preferred piece length in feet if the line comes in more than one length. Optional." },
          extra_allowance_percent: {
            type: "number",
            description:
              "Optional extra allowance on top of Permaloc's joint overlap, percent, e.g. for many corners or curves. Default 0. Only set it if the visitor asks for extra.",
          },
        },
        required: ["product_id", "linear_feet"],
        additionalProperties: false,
      },
    },
    {
      name: "find_sales_contact",
      description:
        "Look up the Permaloc sales representative or buying route for a US state or Canadian province. " +
        "Use when someone asks where to buy, who their rep is, or wants a dealer/distributor near them.",
      input_schema: {
        type: "object",
        properties: {
          region: { type: "string", description: "Two-letter US state or Canadian province code, e.g. 'MI' or 'ON'." },
          customer_type: {
            type: "string",
            enum: ["contractor", "landscape_architect", "distributor", "homeowner", "other"],
          },
        },
        required: ["region"],
        additionalProperties: false,
      },
    },
    {
      name: "show_contact_form",
      description:
        "Show a short contact form in the chat window so the visitor can send their details to the Permaloc sales team. " +
        "This is the default way to collect a lead: use it when the visitor wants a quote (including sample requests), pricing, a rep to contact them, " +
        "help from a product specialist, or to become a dealer, and they agree to share their details. " +
        "Pre-fill only what the visitor has actually told you. In project_details, write a 2-3 sentence summary of their project from the conversation " +
        "(application, product, size, finish, quantity, location, timeline), in plain language, without names or contact details. " +
        "Never invent contact details.",
      input_schema: {
        type: "object",
        properties: {
          request_type: { type: "string", enum: [...REQUEST_TYPES] },
          name: { type: "string" },
          email: { type: "string" },
          phone: { type: "string" },
          company: { type: "string" },
          customer_type: { type: "string", enum: [...CUSTOMER_TYPES] },
          location: { type: "string", description: "City/state or ZIP the visitor gave." },
          products_of_interest: { type: "string", description: "e.g. 'CleanLine 1/8\" x 4\" Black DuraFlex, 16 ft'" },
          project_details: { type: "string", description: "2-3 sentence summary of the project from the conversation: application, product, quantities, timeline." },
        },
        required: ["request_type"],
        additionalProperties: false,
      },
    },
    {
      name: "submit_lead",
      description:
        "Send a visitor's contact details and project request to the Permaloc sales team. " +
        "Prefer show_contact_form; use this only when the visitor would rather type their details in the chat. " +
        "Only call this after the visitor has given at least their name and email address AND agreed to be contacted. " +
        "Never invent or guess any field.",
      input_schema: {
        type: "object",
        properties: {
          name: { type: "string" },
          email: { type: "string" },
          phone: { type: "string" },
          company: { type: "string" },
          customer_type: { type: "string", enum: [...CUSTOMER_TYPES] },
          location: { type: "string", description: "City/state or ZIP of the project or business." },
          request_type: { type: "string", enum: [...REQUEST_TYPES] },
          products_of_interest: { type: "string" },
          project_details: { type: "string", description: "Quantities, timeline and anything else the visitor shared." },
        },
        required: ["name", "email", "request_type", "project_details"],
        additionalProperties: false,
      },
    },
    {
      name: "show_installation_diagram",
      description:
        "Show the visitor an illustrative cross-section of how a Permaloc product installs (layers, edging, stakes or spikes). " +
        "recommend_product already shows one with every recommendation, so use this only when someone asks to see how a product installs " +
        "outside a recommendation, e.g. 'show me how StructurEdge goes in on concrete'.",
      input_schema: {
        type: "object",
        properties: {
          product: {
            type: "string",
            enum: ["CleanLine", "CleanLine XL", "ProLine", "PermaStrip", "StructurEdge", "BrickBlock", "AsphaltEdge", "AthletEdge", "GeoEdge"],
          },
          application: { type: "string", description: `Optional. One of: ${applicationTypes().join(", ")}.` },
          height_in: { type: "number", description: "Optional product height in inches, to pick the closest size." },
        },
        required: ["product"],
        additionalProperties: false,
      },
    },
    // Lets the bot read a live permaloc.com page when the knowledge base doesn't cover a detail.
    {
      type: "web_fetch_20260209",
      name: "web_fetch",
      allowed_domains: ["permaloc.com"],
      max_uses: 3,
    },
  ];
}

// ---------- Tool implementations ----------

const CatalogInput = z.object({
  part_number: z.string().max(40).optional(),
  product_line: z.string().max(60).optional(),
  height: z.string().max(20).optional(),
  thickness: z.string().max(20).optional(),
  finish: z.string().max(40).optional(),
  length: z.string().max(20).optional(),
  text: z.string().max(100).optional(),
  include_alternates: z.boolean().optional(),
});
const RecommendInput = z.object({ answers: z.array(z.string().max(200)).max(10) });
const DiagramInput = z.object({ product: z.string().max(40), application: z.string().max(40).optional(), height_in: z.number().positive().max(20).optional() });

function showDiagram(raw: unknown) {
  const input = DiagramInput.parse(raw);
  const answers = findExamplePath(input.product, input.application, input.height_in) ?? findExamplePath(input.product, undefined, input.height_in);
  if (!answers) return { error: `No example install for ${input.product}${input.application ? ` in ${input.application}` : ""}.` };
  const r = walkDecisionTree(answers) as { status: string; diagram?: DiagramSpec; recommendation?: string };
  if (!r.diagram) return { error: "Couldn't draw that one." };
  return {
    status: "shown",
    example: answers.join(" > "),
    shown_product: r.diagram.title,
    note: input.application && answers[0] !== input.application ? `${input.product} isn't recommended for ${input.application} in Permaloc's guide; showed a typical install instead.` : undefined,
    diagram: r.diagram,
  };
}

const CalcInput = z.object({
  product_id: z.string(),
  linear_feet: z.number().positive().max(1_000_000),
  piece_length_ft: z.number().positive().optional(),
  extra_allowance_percent: z.number().min(0).max(50).optional(),
});

const RepInput = z.object({
  region: z.string().min(2).max(40),
  customer_type: z.string().optional(),
});

const FormInput = z.object({
  request_type: z.enum(REQUEST_TYPES),
  name: z.string().max(200).optional(),
  email: z.string().max(200).optional(),
  phone: z.string().max(50).optional(),
  company: z.string().max(200).optional(),
  customer_type: z.enum(CUSTOMER_TYPES).optional(),
  location: z.string().max(200).optional(),
  products_of_interest: z.string().max(1000).optional(),
  project_details: z.string().max(4000).optional(),
});

export const LeadInput = z.object({
  name: z.string().min(1).max(200),
  email: z.string().max(200).optional(),
  phone: z.string().max(50).optional(),
  company: z.string().max(200).optional(),
  customer_type: z.string().optional(),
  location: z.string().max(200).optional(),
  request_type: z.string(),
  products_of_interest: z.string().max(1000).optional(),
  project_details: z.string().max(4000),
});

function calculateMaterials(raw: unknown) {
  const input = CalcInput.parse(raw);
  const { materials } = loadKnowledge();
  const product = materials.find((m) => m.id === input.product_id);
  if (!product) {
    return { error: `Unknown product_id '${input.product_id}'. Known: ${materials.map((m) => m.id).join(", ") || "none"}` };
  }
  const lengths = product.piece_length_ft ?? [];
  const pieceLen = input.piece_length_ft && lengths.includes(input.piece_length_ft) ? input.piece_length_ft : lengths[0];
  if (!pieceLen) {
    return { error: `Piece length for ${product.name} isn't in our data. Suggest the visitor contact Permaloc for a takeoff.` };
  }
  // Permaloc's "Calculated waste": the share of each piece used up by the overlap at the joint
  // (about 8 in for CleanLine/ProLine, 4 in for ProSlide, none for butt-jointed lines).
  const overlap = jointWaste(product.name, pieceLen);
  const extra = input.extra_allowance_percent ?? (overlap === null ? 5 : 0);
  const coverageFt = pieceLen * (1 - (overlap ?? 0));
  const neededFt = input.linear_feet * (1 + extra / 100);
  const exact = neededFt / coverageFt;
  const pieces = Math.max(1, Math.ceil(exact - 1e-9));

  const ftIn = (ft: number) => {
    let f = Math.floor(ft);
    let i = Math.round((ft - f) * 12);
    if (i === 12) (f += 1), (i = 0);
    return i ? `${f} ft ${i} in` : `${f} ft`;
  };
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const overlapIn = overlap ? Math.round(overlap * pieceLen * 12) : 0;
  const pct = (n: number) => `${r2(n * 100)}%`;
  const result = r2(exact) === pieces ? `${pieces}` : `${r2(exact)}, rounded up to ${pieces}`;
  const howCounted =
    overlap === null
      ? `No overlap figure from Permaloc for ${product.name}; used a general ${extra}% allowance: ${r2(neededFt)} ft / ${pieceLen} ft pieces = ${result} pieces.`
      : (overlap > 0
          ? `Each ${pieceLen} ft ${product.name} piece overlaps the next by about ${overlapIn} in (${pct(overlap)} of the piece), so it covers about ${ftIn(coverageFt)}. `
          : `${product.name} pieces butt together with a connector, so each ${pieceLen} ft piece covers its full length. `) +
        `${extra ? `${r2(neededFt)} ft (run plus ${extra}% extra)` : `${r2(input.linear_feet)} ft`} / ${r2(coverageFt)} ft per piece = ${result} pieces.`;

  let stakes: number | null = null;
  let stakeBasis = "Stake/spike count for this size isn't published in our data - confirm with Permaloc or a distributor.";
  const perPiece = product.stakes_per_piece?.[String(pieceLen)];
  if (perPiece) {
    stakes = pieces * perPiece;
    stakeBasis = `${perPiece} stakes per ${pieceLen} ft piece${product.stake_length_in ? ` (${product.stake_length_in} in stakes)` : ""}`;
  } else if (product.stake_spacing_in) {
    stakes = Math.ceil((neededFt * 12) / product.stake_spacing_in) + 1;
    stakeBasis = `one spike every ${product.stake_spacing_in} in (typical)`;
  }

  return {
    product: product.name,
    run_length_ft: input.linear_feet,
    piece_length_ft: pieceLen,
    joint_overlap_percent: overlap === null ? null : r2(overlap * 100),
    joint_overlap_in: overlap === null ? null : overlapIn,
    coverage_per_piece_ft: r2(coverageFt),
    extra_allowance_percent: extra,
    pieces_needed: pieces,
    how_counted: howCounted,
    other_piece_lengths_ft: lengths.filter((l) => l !== pieceLen),
    stakes_needed: stakes,
    stake_basis: stakeBasis,
    data_note: product.note,
    note: "Estimate only. Corners, curves and site conditions can change the count; Permaloc or a distributor can confirm a final takeoff.",
    source_url: product.source_url,
  };
}

function findSalesContact(raw: unknown) {
  const input = RepInput.parse(raw);
  const { reps } = loadKnowledge();
  const code = input.region.trim().toUpperCase();
  const matches = reps.filter((r) => r.states.map((s) => s.toUpperCase()).includes(code));
  if (matches.length) return { region: code, reps: matches };
  return {
    region: code,
    reps: [],
    note:
      "No territory-specific rep is in our data for this region. Use the general where-to-buy / contact information from the knowledge base, " +
      "and offer to pass the visitor's details to the sales team (show_contact_form, request_type rep_contact) so the right rep can follow up.",
  };
}

const LEAD_FIELD_LABELS: [string, string][] = [
  ["name", "Name"],
  ["email", "Email"],
  ["phone", "Phone"],
  ["company", "Company"],
  ["customer_type", "Visitor type"],
  ["location", "Location"],
  ["request_type", "Request"],
  ["products_of_interest", "Products"],
  ["project_details", "Project details"],
  ["submitted_at", "Submitted"],
];

// How each request type reads in the lead email's subject and body.
const REQUEST_EMAIL_LABELS: Record<string, string> = {
  quote: "Quote request",
  samples: "Sample request",
  rep_contact: "Sales rep contact",
  spec_help: "Spec or design help",
  where_to_buy: "Where to buy",
  dealer_inquiry: "Dealer inquiry",
  other: "General inquiry",
};
const requestLabel = (v: unknown) => REQUEST_EMAIL_LABELS[String(v)] ?? String(v).replace(/_/g, " ");

const fieldText = (k: string, v: unknown) =>
  k === "submitted_at"
    ? new Date(String(v)).toLocaleString("en-US", { timeZone: "America/Detroit", dateStyle: "medium", timeStyle: "short" }) + " ET"
    : k === "request_type"
      ? requestLabel(v)
      : k === "customer_type"
        ? ((CUSTOMER_LABELS as Record<string, string>)[String(v)] ?? String(v).replace(/_/g, " "))
        : String(v);

/** Lead email body: the visitor's details, plus a link to the full conversation in the dashboard. */
function leadEmailHtml(record: Record<string, unknown>, sessionUrl: string | null) {
  const rows = LEAD_FIELD_LABELS.filter(([k]) => record[k])
    .map(([k, label]) => {
      let v = escapeHtml(fieldText(k, record[k])).replace(/\n/g, "<br>");
      if (k === "email") v = `<a href="mailto:${v}">${v}</a>`;
      if (k === "phone") v = `<a href="tel:${escapeHtml(String(record[k]).replace(/[^\d+]/g, ""))}">${v}</a>`;
      return `<tr><td style="padding:6px 16px 6px 0;color:#66706a;vertical-align:top;white-space:nowrap">${label}</td><td style="padding:6px 0">${v}</td></tr>`;
    })
    .join("");
  const link = sessionUrl
    ? `<p style="margin:20px 0 0"><a href="${escapeHtml(sessionUrl)}" style="background:#1f5130;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:600">View the full conversation</a></p>`
    : "";
  return `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1d2320;font-size:15px;line-height:1.5;max-width:560px">
<h2 style="color:#1f5130;margin:0 0 4px">New lead from the website assistant</h2>
<p style="margin:0 0 16px;color:#66706a">Reply to this email to answer the visitor directly.</p>
<table style="border-collapse:collapse">${rows}</table>${link}</div>`;
}

function leadEmailText(record: Record<string, unknown>, sessionUrl: string | null) {
  const lines = LEAD_FIELD_LABELS.filter(([k]) => record[k]).map(([k, label]) => `${label}: ${fieldText(k, record[k])}`);
  return ["New lead from the website assistant", "", ...lines, ...(sessionUrl ? ["", `Full conversation: ${sessionUrl}`] : [])].join("\n");
}

export async function submitLead(raw: unknown, ctx: { sessionId?: string } = {}) {
  const lead = LeadInput.parse(raw);
  if (!lead.email) {
    return { error: "Need the visitor's email address before submitting. Ask them for it." };
  }
  const record = { ...lead, submitted_at: new Date().toISOString(), source: "website-chatbot" };
  // Always visible in Vercel logs, so no lead is lost even with no delivery channel set up.
  console.log("[lead]", JSON.stringify(record));

  const deliveries: string[] = [];
  const failures: string[] = [];

  if (process.env.LEAD_WEBHOOK_URL) {
    try {
      const res = await fetch(process.env.LEAD_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(record),
      });
      (res.ok ? deliveries : failures).push(`webhook ${res.status}`);
    } catch (e) {
      failures.push(`webhook ${(e as Error).message}`);
    }
  }

  if (process.env.RESEND_API_KEY && process.env.LEAD_TO_EMAIL) {
    const base = process.env.DASHBOARD_URL?.replace(/\/+$/, "");
    const sessionUrl = base && ctx.sessionId && /^[A-Za-z0-9_-]{8,64}$/.test(ctx.sessionId) ? `${base}/sessions/${ctx.sessionId}` : null;
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: process.env.LEAD_FROM_EMAIL || "Permaloc Chatbot <onboarding@resend.dev>",
          to: process.env.LEAD_TO_EMAIL.split(",").map((s) => s.trim()),
          reply_to: lead.email || undefined,
          subject: `New website lead: ${lead.name}${lead.company ? ` (${lead.company})` : ""} - ${requestLabel(lead.request_type)}`,
          html: leadEmailHtml(record, sessionUrl),
          text: leadEmailText(record, sessionUrl),
        }),
      });
      (res.ok ? deliveries : failures).push(`email ${res.status}`);
    } catch (e) {
      failures.push(`email ${(e as Error).message}`);
    }
  }

  if (failures.length && !deliveries.length) {
    console.error("[lead] delivery failed", failures);
    return { ok: false, message: "Saving the request failed. Give the visitor Permaloc's phone/email from the knowledge base instead." };
  }
  return { ok: true, message: deliveries.length ? "The sales team has the request and will follow up." : "Request recorded for the sales team." };
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export async function runTool(
  name: string,
  input: unknown,
  ctx: { sessionId?: string } = {},
): Promise<{ content: string; isError: boolean; diagram?: DiagramSpec; form?: FormSpec }> {
  try {
    let result: unknown;
    if (name === "show_contact_form") {
      const form = FormInput.parse(input);
      return {
        content: JSON.stringify({
          form_shown:
            "A contact form is now shown under your reply, pre-filled with what you passed. In one short sentence, invite the visitor to check it and press Send. " +
            "Don't ask for their contact details in the chat as well. If they'd rather not use the form, collect the details in chat and call submit_lead.",
        }),
        isError: false,
        form,
      };
    }
    if (name === "recommend_product") result = walkDecisionTree(RecommendInput.parse(input).answers);
    else if (name === "show_installation_diagram") result = showDiagram(input);
    else if (name === "lookup_product_specs") result = lookupCatalog(CatalogInput.parse(input));
    else if (name === "calculate_materials") result = calculateMaterials(input);
    else if (name === "find_sales_contact") result = findSalesContact(input);
    else if (name === "submit_lead") result = await submitLead(input, ctx);
    else return { content: `Unknown tool ${name}`, isError: true };
    const isError = typeof result === "object" && result !== null && "error" in result;
    // The drawing goes to the chat window; the model only learns that it was shown.
    let diagram: DiagramSpec | undefined;
    if (result && typeof result === "object" && "diagram" in result && (result as { diagram?: DiagramSpec }).diagram) {
      const { diagram: d, ...rest } = result as { diagram: DiagramSpec };
      diagram = d;
      result = { ...rest, diagram_shown: `A cross-section of ${d.title} (${d.subtitle}) is shown to the visitor below your reply.` };
    }
    return { content: JSON.stringify(result), isError, diagram };
  } catch (e) {
    if (e instanceof z.ZodError) {
      return { content: `Invalid input: ${e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`, isError: true };
    }
    console.error(`[tool ${name}]`, e);
    return { content: "Tool failed unexpectedly.", isError: true };
  }
}
