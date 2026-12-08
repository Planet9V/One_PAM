import type { Metadata } from "next";
import { SolutionMicrositeView } from "@/components/solutions/SolutionMicrositeView";
import type { SolutionDetailItem } from "@/lib/api";

export const dynamic = "force-dynamic";

const SEO_FALLBACKS: Record<string, { title: string; description: string }> = {
  "electric-coop": {
    title: "Eigenia Airlock Grid — Electric Cooperative & G&T Substation PAM",
    description:
      "Zero-inbound-port remote substation access, SEL/DNP3/IEC 61850 soft-exit & Layer-7 guard, NERC CIP evidence automation, and multi-co-op Fleet Ops.",
  },
  "critical-manufacturing": {
    title: "Eigenia Airlock Factory — Robotics, PLC & SCADA OT Access Control",
    description:
      "ISA/IEC 62443 & NIS2 compliant zero-standing-privilege PAM for Siemens, Rockwell/Allen-Bradley, Fanuc, and OPC-UA production lines.",
  },
  "water-utility": {
    title: "Eigenia Airlock Water — Municipal Water & Wastewater SCADA PAM",
    description:
      "AWIA §1433 and EPA CYB-4 aligned OT access control protecting chemical dosing HMIs, cellular lift-station RTUs, and LIMS databases.",
  },
};

async function fetchServerSolution(slug: string): Promise<SolutionDetailItem | null> {
  const baseUrl = (
    process.env.AIRLOCK_API_INTERNAL_URL || "http://127.0.0.1:8600"
  ).replace(/\/$/, "");
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`${baseUrl}/api/v1/solutions/${encodeURIComponent(slug)}`, {
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    return (await res.json()) as SolutionDetailItem;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const live = await fetchServerSolution(slug);
  const fallback = SEO_FALLBACKS[slug];
  const title = live
    ? `${live.brand_name} — ${live.vertical_title}`
    : fallback?.title ?? `Eigenia Airlock — ${slug}`;
  const description = live?.tagline ?? fallback?.description ?? "Eigenia Airlock OT/IT PAM";
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
    },
  };
}

export default async function SolutionDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const initialData = await fetchServerSolution(slug);
  return <SolutionMicrositeView slug={slug} initialData={initialData} />;
}
