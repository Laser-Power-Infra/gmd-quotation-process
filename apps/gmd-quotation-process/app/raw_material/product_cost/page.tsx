import ProductCostClient from "./ProductCostClient";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ run?: string }> }) {
  const { run } = await searchParams;
  return <ProductCostClient initialRunId={run ?? null} />;
}
