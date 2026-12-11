import type { Metadata } from "next";
import { AirlockComparePageView } from "@/components/solutions/AirlockComparePageView";

export const metadata: Metadata = {
  title: "How Does Eigenia Airlock Compare? — 7-Platform PAM & OT Benchmark",
  description:
    "Same facility, same five years, every platform beside Eigenia Airlock: transports, resilience radar, scenario fit, CVE wall, and 5-year total cost.",
};

export default function ComparePage() {
  return <AirlockComparePageView />;
}
