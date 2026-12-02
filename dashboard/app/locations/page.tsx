import DrillPage from "@/components/DrillPage";

export const dynamic = "force-dynamic";

export default function Locations({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DrillPage tab="locations" path="/locations" title="Location" intro="Where visitors chatted from." searchParams={searchParams}
      pick={(d) => [d.regions, d.countries, d.cities, d.pages]} />
  );
}
