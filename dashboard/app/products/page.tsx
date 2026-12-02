import DrillPage from "@/components/DrillPage";

export const dynamic = "force-dynamic";

export default function Products({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DrillPage tab="products" path="/products" title="Products" intro="Product lines discussed and exact products recommended." searchParams={searchParams}
      pick={(d) => [d.discussed, d.recommended, d.applications]} />
  );
}
