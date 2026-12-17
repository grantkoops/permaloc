import { analyzePending } from "@/lib/analytics";

// Runs the AI analysis on conversations that are new or changed since their last analysis.
// Called every 30 minutes by the Vercel schedule in vercel.json, and on demand by the reports
// dashboard's "Refresh analysis" button. Both send "Authorization: Bearer <CRON_SECRET>".

export const runtime = "nodejs";
export const maxDuration = 300;

async function run(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await analyzePending();
    console.log("[analyze]", JSON.stringify(result));
    return Response.json(result);
  } catch (e) {
    console.error("[analyze] failed", (e as Error).message);
    return Response.json({ error: "Analysis failed" }, { status: 500 });
  }
}

export const POST = run;
export const GET = run;
