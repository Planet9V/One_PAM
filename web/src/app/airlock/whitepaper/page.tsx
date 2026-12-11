import type { Metadata } from "next";
import { AirlockWhitepaperView } from "@/components/solutions/AirlockWhitepaperView";

export const metadata: Metadata = {
  title: "The Architecture of Privileged Access — Interactive Airlock Whitepaper",
  description:
    "Full interactive whitepaper comparing CyberArk, BeyondTrust, Delinea, Claroty, Teleport, DIY bastions, and Eigenia Airlock on 5-year TCO, CVEs, protocols, and physical safety.",
};

export default function AirlockWhitepaperAliasPage() {
  return <AirlockWhitepaperView />;
}
