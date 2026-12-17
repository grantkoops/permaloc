// "Refresh analysis" button: asks the chatbot to run the AI analysis now instead of waiting
// for its 30-minute schedule. Behind the dashboard login (middleware.ts).

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST() {
  const base = process.env.CHATBOT_URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) {
    return Response.json({ error: "Set CHATBOT_URL and CRON_SECRET on the dashboard project." }, { status: 500 });
  }
  try {
    const res = await fetch(new URL("/api/analyze", base), {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
      cache: "no-store",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return Response.json({ error: data.error || `Analysis failed (${res.status})` }, { status: 502 });
    return Response.json(data);
  } catch (e) {
    console.error("[refresh-analysis]", (e as Error).message);
    return Response.json({ error: "Couldn't reach the chatbot." }, { status: 502 });
  }
}
