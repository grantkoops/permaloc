import Link from "next/link";
import DrillCard from "@/components/DrillCard";
import FilterBar from "@/components/FilterBar";
import SessionList from "@/components/SessionList";
import Shell, { SetupNotice } from "@/components/Shell";
import TrendChart from "@/components/TrendChart";
import { breakdowns } from "@/lib/breakdowns";
import { href, parseFilters, rangeLabel, type Filters } from "@/lib/filters";
import { compact, delta, num, pct } from "@/lib/format";
import { load } from "@/lib/load";
import { bounds, headline, overview, sessions, type Bounds, type Kpi } from "@/lib/queries";

export const dynamic = "force-dynamic";
const LATEST = 6;

export default async function Overview({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const f = parseFilters(await searchParams);
  const res = await load(async () => {
    const b = await bounds(f);
    const [kpis, o, recent] = await Promise.all([headline(f), overview(f, b), sessions(f, b, 1, LATEST)]);
    return { b, kpis, o, recent };
  });

  return (
    <Shell active="overview" filters={f} exportHref={href("/api/export", f)}>
      <FilterBar f={f} path="/" />
      {res.notice ? <SetupNotice kind={res.notice} /> : <Body f={f} {...res.data} />}
    </Shell>
  );
}

type Data = {
  f: Filters;
  b: Bounds;
  kpis: Kpi[];
  o: Awaited<ReturnType<typeof overview>>;
  recent: Awaited<ReturnType<typeof sessions>>;
};

function Body({ f, b, kpis, o, recent }: Data) {
  const t = o.totals;
  const d = breakdowns(o, f, "/");

  return (
    <>
      <section className="kpis" aria-label="Usage">
        {kpis.map((k) => {
          const dl = delta(k.visitors, k.prevVisitors);
          return (
            <div className="kpi" key={k.key}>
              <div className="kpi-label">{k.label}</div>
              <div className="kpi-value">{compact(k.visitors)} <span className="kpi-unit">{k.visitors === 1 ? "person" : "people"}</span></div>
              <div className="kpi-meta">
                <span>{num(k.sessions)} {k.sessions === 1 ? "session" : "sessions"}</span>
                <span className={`delta ${dl.dir}`} title={`${num(k.prevVisitors)} people in the ${k.prevLabel}`}>
                  {dl.dir === "up" ? "▲" : dl.dir === "down" ? "▼" : "•"} {dl.text} <span className="muted">vs {k.prevLabel}</span>
                </span>
              </div>
            </div>
          );
        })}
      </section>

      <h2 className="section-title">{rangeLabel(f)}</h2>
      <section className="stats" aria-label="Selected range summary">
        <Stat label="Sessions" value={num(t.sessions)} />
        <Stat label="People" value={num(t.visitors)} sub={`${num(t.returning)} returning`} />
        <Stat label="Engaged" value={pct(t.engaged, t.sessions)} sub="sent 2+ messages" />
        <Stat label="Got a recommendation" value={num(t.recommended)} sub={pct(t.recommended, t.sessions) + " of sessions"} />
        <Stat label="Leads sent to sales" value={num(t.leads)} sub={pct(t.leads, t.sessions) + " of sessions"} />
        <Stat label="Messages per session" value={String(t.avgMessages)} sub="from the visitor" />
      </section>

      <section className="card">
        <div className="card-head">
          <h3>Latest sessions</h3>
          <Link href={href("/sessions", f)} className="link">All {num(t.sessions)} sessions →</Link>
        </div>
        <SessionList rows={recent.rows} />
      </section>

      <TrendChart points={o.trend} unit={b.unit} />

      <div className="grid">
        <DrillCard title="Location" href={href("/locations", f)} parts={[d.regions, d.countries]} />
        <DrillCard title="Products" href={href("/products", f)} parts={[d.discussed, d.recommended]} />
        <DrillCard title="Conversations" href={href("/conversations", f)} parts={[d.conclusions, d.sentiment, d.topics]} top={3} />
        <DrillCard title="Traffic source" href={href("/sessions", f)} parts={[d.channels, d.campaigns, d.pages]} top={4} />
      </div>
    </>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}
