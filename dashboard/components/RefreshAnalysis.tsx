"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

// Runs the AI analysis (topics, conclusions, summaries) right away, then reloads the page's numbers.
export default function RefreshAnalysis() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  async function run() {
    setBusy(true);
    setNote("");
    try {
      const res = await fetch("/api/refresh-analysis", { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Refresh failed");
      setNote(
        d.analyzed === 0 && !d.remaining
          ? "Already up to date"
          : `Updated ${d.analyzed} conversation${d.analyzed === 1 ? "" : "s"}` +
              (d.failed ? `, ${d.failed} couldn't be analyzed (try again)` : d.remaining ? `, ${d.remaining} still waiting` : ""),
      );
      router.refresh();
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="refresh-analysis">
      {note && <span className="refresh-note" role="status">{note}</span>}
      <button className="btn ghost" type="button" onClick={run} disabled={busy} title="Analysis runs every 30 minutes. Run it now for the latest conversations.">
        {busy ? "Analyzing…" : "Refresh analysis"}
      </button>
    </span>
  );
}
