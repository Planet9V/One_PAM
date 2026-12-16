import type { Metadata } from "next";
import { SolutionsHubView } from "@/components/solutions/SolutionsHubView";

export const metadata: Metadata = {
  title: "Eigenia Airlock v2.8 — Visual ITIL OT PAM, Bundled Vendor Airlock & Operations Glass",
  description:
    "100% Open-Source MPL-2.0 OT/IT Privileged Access Management with Draw.io ITIL Process Builder, Watch Live telemetry, single-PIN multi-asset vendor bundles, OT Soft-Freeze, and 5 Live Virtual OT Labs.",
  openGraph: {
    title: "Eigenia Airlock v2.8 + Eigenia OneWay — Operations Glass OT/IT PAM",
    description:
      "40/40 in our 7-platform UX benchmark vs. CyberArk, Delinea, BeyondTrust, Claroty, Teleport & JumpServer. Explore Airlock Grid, Factory, Water & Transit packs plus the 23-page Academic UX Whitepaper.",
    type: "website",
  },
};

export default function SolutionsPage() {
  return <SolutionsHubView />;
}
