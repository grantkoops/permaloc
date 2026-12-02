import DrillPage from "@/components/DrillPage";

export const dynamic = "force-dynamic";

export default function Conversations({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <DrillPage tab="conversations" path="/conversations" title="Conversations" intro="How conversations went and what they were about." searchParams={searchParams}
      pick={(d) => [d.conclusions, d.sentiment, d.topics, d.requests]} />
  );
}
