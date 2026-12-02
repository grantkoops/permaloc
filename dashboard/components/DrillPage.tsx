import Link from "next/link";
import BarList from "@/components/BarList";
import FilterBar from "@/components/FilterBar";
import Shell, { SetupNotice, type Tab } from "@/components/Shell";
import { breakdowns, type Breakdown } from "@/lib/breakdowns";
import { href, parseFilters, rangeLabel } from "@/lib/filters";
import { num } from "@/lib/format";
import { load } from "@/lib/load";
import { bounds, overview } from "@/lib/queries";

type SP = Promise<Record<string, string | string[] | undefined>>;
type Pick = (d: ReturnType<typeof breakdowns>) => Breakdown[];

/** A drill-down page: full-length breakdowns for one area, filtered like the overview. */
export default async function DrillPage({ tab, path, title, intro, searchParams, pick }: { tab: Tab; path: string; title: string; intro: string; searchParams: SP; pick: Pick }) {
  const f = parseFilters(await searchParams);
  const res = await load(async () => overview(f, await bounds(f), true));
  return (
    <Shell active={tab} filters={f} exportHref={href("/api/export", f)}>
      <FilterBar f={f} path={path} />
      {res.notice ? (
        <SetupNotice kind={res.notice} />
      ) : (
        <>
          <div className="page-head">
            <div>
              <h2 className="section-title">{title}</h2>
              <p className="page-intro">
                {intro} {rangeLabel(f)}: {num(res.data.totals.sessions)} sessions. Click a row to filter.
              </p>
            </div>
            <Link href={href("/sessions", f)} className="link">Sessions matching these filters →</Link>
          </div>
          <div className="grid two">
            {pick(breakdowns(res.data, f, path)).map((b) => (
              <BarList key={b.title} title={b.title} note={b.note} total={b.total} items={b.items} empty={b.empty} />
            ))}
          </div>
        </>
      )}
    </Shell>
  );
}
