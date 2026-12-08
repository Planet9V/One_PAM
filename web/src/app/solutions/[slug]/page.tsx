import { SolutionMicrositeView } from "@/components/solutions/SolutionMicrositeView";

export function generateStaticParams() {
  return [
    { slug: "electric-coop" },
    { slug: "critical-manufacturing" },
    { slug: "water-utility" },
  ];
}

export default async function SolutionDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <SolutionMicrositeView slug={slug} />;
}
