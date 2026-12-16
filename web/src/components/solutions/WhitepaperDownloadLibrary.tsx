"use client";

import React, { useState } from "react";
import { ArrowRight, ChevronDown, Download, ExternalLink, FileText } from "lucide-react";
import { EigeniaCardLink } from "@/components/airlock/EigeniaCard";
import { EYEBROW, H2, LEAD } from "@/components/airlock/sectionType";
import { DOWNLOADABLE_LIBRARY_ITEMS } from "@/components/solutions/commercialStoryConfig";

const FAQS: ReadonlyArray<{ q: string; a: string }> = [
  {
    q: "What does it cost—and why is the software license $0?",
    a: "Eigenia Airlock is 100% open-source MPL-2.0 software with zero hidden proprietary agents or annual license rent. We only sell commissioning, OT integration, and ongoing support—indicatively ~$6,000 for water (~10 staff, 5 vendors), ~$10,000 for an electric co-op (~20 staff, 10 vendors), and ~$12,000 for manufacturing (~30 staff, 10 vendors), plus support starting from $800/mo.",
  },
  {
    q: "Does it work inside air-gapped or WAN-down facilities?",
    a: "Yes. Airlock runs completely inside your local perimeter—whether on Docker, ~$1,000 rack-mounted redundant Raspberry Pi 5 blades, $7,000+ dual servers, your own cloud tenant, or dedicated single-tenant cloud—with Ed25519 + SLSA offline release bundles and optional local Ollama/vLLM inference.",
  },
  {
    q: "Do we install agents on protective relays, PLCs, or HMIs?",
    a: "Never. Airlock brokers standard SSH/SFTP, HTML5 RDP/VNC, RFC 2217 serial consoles, HTTP(S) web portals, and native PG/MSSQL queries cleanly from an intermediate zone (or outbound-only airlock-edge TLS/443 tunnel).",
  },
  {
    q: "How do Eigenia OneWay and Eigenia Cyber Digital Twin fit together?",
    a: "Eigenia OneWay provides an outbound-only telemetry diode so suppliers, SOCs, and your Eigenia Cyber Digital Twin receive 24/7 data with zero return channel, while Airlock serves as the single MFA-gated entrance whenever human intervention is approved.",
  },
  {
    q: "Can our security team audit the source code and dependencies?",
    a: "Every component ships publicly on GitHub under MPL-2.0 with published CycloneDX 1.6 SBOM manifests and proactive AI-assisted dependency patching.",
  },
];

/**
 * Unified Eigenia obsidian executive briefing kit hosting v2.6 PDFs, Jim McKenney
 * whitepapers, Data Diode + PAM brief, and FAQ accordion inside double-bezel cards.
 */
export function WhitepaperDownloadLibrary() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <section
      id="downloads"
      className="border-b border-hairline bg-canvas py-20 text-primary lg:py-24"
    >
      <div className="mx-auto max-w-7xl space-y-16 px-6">
        <div className="space-y-4">
          <p className={EYEBROW}>EXECUTIVE BRIEFING &amp; RESEARCH LIBRARY</p>
          <h2 className={H2}>What can you take to your team?</h2>
          <p className={LEAD}>
            Bring your CFO, CISO, and Controls Director the 23-page 7-Platform PAM UX Benchmark
            monograph (PDF/DOCX/HTML), v2.8 technical specification, and total-cost research.
          </p>

          <div className="mt-8 grid gap-4 pt-4 md:grid-cols-2 lg:grid-cols-3">
            {DOWNLOADABLE_LIBRARY_ITEMS.map((doc) => {
              const isStaticAsset =
                doc.href.endsWith(".pdf") ||
                doc.href.endsWith(".docx") ||
                doc.href.endsWith(".html");
              const isInternalPage = !doc.external && !isStaticAsset;
              const targetHref =
                isInternalPage && doc.href === "/whitepaper" ? "/airlock/whitepaper" : doc.href;

              return (
                <EigeniaCardLink
                  key={doc.id}
                  href={targetHref}
                  external={!isInternalPage}
                  spotlight
                  hoverEffect
                  accent={isInternalPage}
                  innerClassName="flex h-full flex-col justify-between p-5"
                >
                  <div className="relative z-10">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-dutchOrange">
                        {doc.category}
                      </span>
                      <FileText className="size-4 shrink-0 text-muted transition-colors group-hover/plate:text-dutchOrange" />
                    </div>
                    <h3 className="mt-2.5 font-sans text-base font-semibold leading-snug text-primary">
                      {doc.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-secondary">{doc.subtitle}</p>
                  </div>
                  <div className="relative z-10 mt-4 flex items-center gap-1.5 border-t border-hairline pt-3 font-mono text-[11px] font-semibold text-dutchOrange">
                    {doc.external ? (
                      <ExternalLink className="size-3.5" />
                    ) : isInternalPage ? (
                      <ArrowRight className="size-3.5" />
                    ) : (
                      <Download className="size-3.5" />
                    )}
                    <span>{doc.actionLabel}</span>
                  </div>
                </EigeniaCardLink>
              );
            })}
          </div>
        </div>

        {/* Clean FAQ Accordion */}
        <div>
          <p className={EYEBROW}>QUESTIONS BUYERS ASK</p>
          <h3 className={`mt-2 ${H2}`}>What else do you need to know?</h3>
          <div className="mt-6 divide-y divide-[var(--border-hairline)] rounded-[1.5rem] border border-hairline bg-surface shadow-plate">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full cursor-pointer items-center justify-between gap-4 px-6 py-4 text-left text-sm font-semibold text-primary transition-colors duration-200 hover:text-dutchOrange"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`size-4 shrink-0 transition-transform duration-300 ${
                        isOpen ? "rotate-180 text-dutchOrange" : "text-muted"
                      }`}
                    />
                  </button>
                  {isOpen ? (
                    <p className="tr-in px-6 pb-5 text-xs leading-relaxed text-secondary">
                      {item.a}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
