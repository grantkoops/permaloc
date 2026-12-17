import Anthropic from "@anthropic-ai/sdk";

// Writes the contact form's "Project details" from the chat so far: a short 2-3 sentence
// summary the visitor can edit before sending.

export const runtime = "nodejs";

const MODEL = process.env.CHAT_MODEL || "claude-opus-5-5";
const MAX_MESSAGES = 30;
const MAX_CHARS = 2000;

const client = new Anthropic();

const hits = new Map<string, number[]>();
function rateLimited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 10;
}

const SYSTEM = `You write the "Project details" box of a contact form for Permaloc, a maker of aluminum landscape edging.
From the chat between a website visitor and Permaloc's assistant, write 2-3 short sentences describing the visitor's project and what they want from the sales team, written as the visitor's own note (first person, e.g. "I'm edging about 200 ft of lawn border...").
Include what is known: application, product line, size, finish, quantity or length, location, timeline. Leave out anything not said. Don't invent details.
Do not include names, email addresses or phone numbers. Plain text only, no lists or markdown.
If the chat says nothing about a project, reply with an empty string.`;

type ClientMessage = { role: "user" | "assistant"; content: string };

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (rateLimited(ip)) return Response.json({ summary: "" }, { status: 429 });

  const body = (await req.json().catch(() => null)) as { messages?: unknown } | null;
  const messages = (Array.isArray(body?.messages) ? body.messages : [])
    .filter((m): m is ClientMessage => {
      const r = m as ClientMessage;
      return (r?.role === "user" || r?.role === "assistant") && typeof r.content === "string" && r.content.trim() !== "";
    })
    .slice(-MAX_MESSAGES);
  if (!messages.some((m) => m.role === "user")) return Response.json({ summary: "" });

  const transcript = messages
    .map((m) => `${m.role === "user" ? "VISITOR" : "ASSISTANT"}: ${m.content.slice(0, MAX_CHARS)}`)
    .join("\n\n");

  try {
    const res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: SYSTEM,
      messages: [{ role: "user", content: `<chat>\n${transcript}\n</chat>\n\nWrite the project details.` }],
    });
    if (res.stop_reason === "refusal") return Response.json({ summary: "" });
    const text = res.content
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("")
      .trim()
      .replace(/^"|"$/g, "");
    return Response.json({ summary: text.slice(0, 1000) });
  } catch (e) {
    console.error("[summary] failed", (e as Error).message);
    return Response.json({ summary: "" });
  }
}
