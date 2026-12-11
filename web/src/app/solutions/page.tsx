import type { Metadata } from "next";
import { SolutionsHubView } from "@/components/solutions/SolutionsHubView";

export const metadata: Metadata = {
  title: "Eigenia Airlock v2.6 — Sovereign OT & IT Privileged Access Management",
  description:
    "100% Open-Source MPL-2.0 OT/IT Privileged Access Management + Eigenia OneWay data diode bundle for Utilities (Grid), Manufacturing (Factory), Water & Transit packs.",
  openGraph: {
    title: "Eigenia Airlock v2.6 + Eigenia OneWay — Sovereign OT/IT PAM",
    description:
      "Explore Airlock Grid, Factory, Water & Transit industry packs, 24/7 Eigenia OneWay outbound telemetry without 24/7 inbound access, 5 deployment topologies, and open-source service benchmarks.",
    type: "website",
  },
};

export default function SolutionsPage() {
  return <SolutionsHubView />;
}
