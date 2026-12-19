import { after } from "next/server";
import { leadDetails, recordFormLead } from "@/lib/analytics";
import { CUSTOMER_TYPES, REQUEST_TYPES } from "@/lib/leadForm";
import { LeadInput, submitLead } from "@/lib/tools";
import { cleanAttribution } from "@/lib/attribution";

// The chat window's contact form posts here. Same delivery as the assistant's submit_lead tool
// (server log, plus email and/or webhook when configured), and the lead is saved with the session
// so staff can follow up from the dashboard.

export const runtime = "nodejs";

const hits = new Map<string, number[]>();
function rateLimited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 5;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (rateLimited(ip)) return Response.json({ error: "Too many requests. Please try again later." }, { status: 429 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return Response.json({ error: "Invalid request" }, { status: 400 });
  // Hidden field real visitors never fill in.
  if (str(body.website, 200)) return Response.json({ ok: true });

  const name = str(body.name, 200);
  const email = str(body.email, 200);
  const phone = str(body.phone, 50);
  const errors: Record<string, string> = {};
  if (!name) errors.name = "Please enter your name.";
  if (!email) errors.email = "Please enter your email address.";
  else if (!EMAIL_RE.test(email)) errors.email = "That email doesn't look right.";
  if (phone && phone.replace(/\D/g, "").length < 7) errors.phone = "That phone number looks too short.";
  if (Object.keys(errors).length) return Response.json({ error: "Please check the form.", fields: errors }, { status: 400 });

  const requestType = (REQUEST_TYPES as readonly string[]).includes(str(body.request_type, 40)) ? str(body.request_type, 40) : "rep_contact";
  const customerType = (CUSTOMER_TYPES as readonly string[]).includes(str(body.customer_type, 40)) ? str(body.customer_type, 40) : undefined;
  const lead = LeadInput.parse({
    name,
    email,
    phone: phone || undefined,
    company: str(body.company, 200) || undefined,
    customer_type: customerType,
    location: str(body.location, 200) || undefined,
    request_type: requestType,
    products_of_interest: str(body.products_of_interest, 1000) || undefined,
    project_details: str(body.project_details, 4000),
  });

  const attribution = cleanAttribution(body.attribution);
  const result = await submitLead(lead, { sessionId: typeof body.sessionId === "string" ? body.sessionId : undefined, attribution });
  if ("error" in result) return Response.json({ error: result.error }, { status: 400 });
  if (!result.ok) return Response.json({ error: "We couldn't send that just now. Please try again, or contact Permaloc directly." }, { status: 502 });

  if (typeof body.sessionId === "string") {
    after(() =>
      recordFormLead({
        sessionId: body.sessionId as string,
        visitorId: typeof body.visitorId === "string" ? body.visitorId : undefined,
        pageUrl: typeof body.pageUrl === "string" ? body.pageUrl : undefined,
        attribution,
        headers: req.headers,
        details: leadDetails(lead as Record<string, unknown>, "form"),
      }),
    );
  }
  return Response.json({ ok: true });
}
