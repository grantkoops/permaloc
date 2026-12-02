import Link from "next/link";
import { TZ } from "@/lib/db";
import { dateTime } from "@/lib/format";
import { CONCLUSION_LABELS, label } from "@/lib/labels";
import type { SessionRow } from "@/lib/queries";

/** Compact, fully clickable list of sessions; each row opens the session page. */
export default function SessionList({ rows }: { rows: SessionRow[] }) {
  if (!rows.length) return <p className="empty">No sessions match these filters.</p>;
  return (
    <ul className="session-list">
      {rows.map((r) => (
        <li key={r.id}>
          <Link href={`/sessions/${r.id}`}>
            <span className="sl-when">{dateTime(r.started_at, TZ)}</span>
            <span className="sl-where">{[r.city, r.region].filter(Boolean).join(", ") || r.country || "Unknown"}</span>
            <span className="sl-summary">{r.summary ?? (r.products.length ? r.products.join(", ") : `${r.user_messages} message${r.user_messages === 1 ? "" : "s"}`)}</span>
            <span className={`pill c-${r.conclusion ?? "none"}`}>{label(CONCLUSION_LABELS, r.conclusion)}</span>
            <span className="sl-go" aria-hidden>›</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
