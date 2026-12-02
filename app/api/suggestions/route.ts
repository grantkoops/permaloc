import { suggestQuestions } from "@/lib/suggestions";

// Suggested opening questions for the chat window (1-2), based on the visitor's page,
// location and what people have been asking. See lib/suggestions.ts.
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const h = req.headers;
  const result = await suggestQuestions({
    pageUrl: url.searchParams.get("page"),
    country: h.get("x-vercel-ip-country"),
    region: h.get("x-vercel-ip-country-region"),
  });
  return Response.json(
    { suggestions: result.suggestions },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
