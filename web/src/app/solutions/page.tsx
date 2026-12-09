import type { Metadata } from "next";
import { SolutionsHubView } from "@/components/solutions/SolutionsHubView";

export const metadata: Metadata = {
  title: "Eigenia Airlock v2.6 — Sovereign OT & IT Privileged Access Management",
  description:
    "Apache-2.0 Zero-Standing-Privilege OT/IT Privileged Access Management for Electric Cooperatives (Grid), Critical Manufacturing (Factory), and Water & Wastewater Utilities (Water).",
  openGraph: {
    title: "Eigenia Airlock v2.6 — Sovereign OT/IT PAM Solutions",
    description:
      "Explore Airlock Grid, Airlock Factory, and Airlock Water vertical deployments, 5-year PAM escape savings, technical specifications, and live /graph sandbox.",
    type: "website",
  },
};

export default function SolutionsPage() {
  return <SolutionsHubView />;
}
