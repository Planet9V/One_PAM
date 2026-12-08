import type { Metadata } from "next";
import { SolutionsHubView } from "@/components/solutions/SolutionsHubView";

export const metadata: Metadata = {
  title: "Eigenia Airlock v2.5 — Critical Infrastructure Business Sites & Launch Kits",
  description:
    "Sovereign Zero-Standing-Privilege OT/IT Privileged Access Management for Electric Cooperatives (Grid), Critical Manufacturing (Factory), and Water & Wastewater Utilities (Water).",
  openGraph: {
    title: "Eigenia Airlock v2.5 — Vertical OT/IT PAM Solutions",
    description:
      "Explore Airlock Grid, Airlock Factory, and Airlock Water vertical deployments, pitch decks, market analyses, and interactive sandbox.",
    type: "website",
  },
};

export default function SolutionsPage() {
  return <SolutionsHubView />;
}
