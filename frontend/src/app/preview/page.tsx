import { PreviewClient } from "@/components/game/preview-client";
export default async function PreviewPage({ searchParams }: { searchParams: Promise<{ scenario?: string }> }) {
  const { scenario } = await searchParams;
  return <PreviewClient initialScenario={scenario ?? "four"}/>;
}
