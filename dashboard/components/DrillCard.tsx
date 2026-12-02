import Link from "next/link";
import { Bars } from "@/components/BarList";
import type { Breakdown } from "@/lib/breakdowns";

/** Overview summary card: the top few rows of a few breakdowns, with a link to the full drill-down page. */
export default function DrillCard({ title, href, parts, top = 4 }: { title: string; href: string; parts: Breakdown[]; top?: number }) {
  return (
    <section className="card drill">
      <div className="card-head">
        <h3>{title}</h3>
        <Link href={href} className="link">Details →</Link>
      </div>
      {parts.map((p) => (
        <div className="drill-part" key={p.title}>
          <div className="drill-label">{p.title}</div>
          {p.items.length ? <Bars items={p.items.slice(0, top)} total={p.total} /> : <p className="empty">{p.empty ?? "No data in this range"}</p>}
        </div>
      ))}
    </section>
  );
}
