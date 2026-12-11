"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, Download, ExternalLink, FileText } from "lucide-react";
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
 * Unified obsidian executive briefing kit ("What can you take to your team?") hosting
 * v2.6 PDFs, Jim McKenney research whitepapers, Data Diode + PAM brief, and FAQ accordion.
 */
export function WhitepaperDownloadLibrary() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <section
      id="downloads"
      className="border-b border-white/[0.08] bg-[#07080A] py-24 text-[#F4F5F7]"
    >
      <div className="mx-auto max-w-7xl space-y-16 px-6">
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-[#F06418]">
            EXECUTIVE BRIEFING &amp; RESEARCH LIBRARY
          </p>
          <h2 className="mt-2 font-display text-3xl font-bold leading-tight tracking-[-0.025em] text-[#F4F5F7] sm:text-5xl">
            What can you take to your team?
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#A1A7B3]">
            Bring your CFO, CISO, and Controls Director the exact engineering sheets, v2.6 technical
            specification, and independent total-cost research.
          </p>

          <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {DOWNLOADABLE_LIBRARY_ITEMS.map((doc) => {
              const isInternalPage = !doc.external && !doc.href.endsWith(".pdf");
              const cardBody = (
                <>
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#F06418]">
                        {doc.category}
                      </span>
                      <FileText className="size-4 shrink-0 text-[#737A87] transition-colors group-hover:text-[#F06418]" />
                    </div>
                    <h3 className="mt-2.5 font-display text-base font-semibold leading-snug text-[#F4F5F7]">
                      {doc.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#A1A7B3]">{doc.subtitle}</p>
                  </div>
                  <div className="mt-4 flex items-center gap-1.5 border-t border-white/[0.08] pt-3 font-mono text-[11px] font-semibold text-[#F06418]">
                    {doc.external ? (
                      <ExternalLink className="size-3.5" />
                    ) : isInternalPage ? (
                      <ArrowRight className="size-3.5" />
                    ) : (
                      <Download className="size-3.5" />
                    )}
                    <span>{doc.actionLabel}</span>
                  </div>
                </>
              );

              const cardCls =
                "group flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#11141A] p-5 transition-colors duration-200 hover:border-[#F06418]/50 hover:bg-[#151922] cursor-pointer";

              return isInternalPage ? (
                <Link key={doc.id} href={doc.href} className={cardCls}>
                  {cardBody}
                </Link>
              ) : (
                <a
                  key={doc.id}
                  href={doc.href}
                  target="_blank"
                  rel="noreferrer"
                  className={cardCls}
                >
                  {cardBody}
                </a>
              );
            })}
          </div>
        </div>

        {/* Clean FAQ Accordion */}
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-[#F06418]">
            QUESTIONS BUYERS ASK
          </p>
          <h3 className="mt-2 font-display text-3xl font-bold tracking-[-0.02em] text-[#F4F5F7]">
            What else do you need to know?
          </h3>
          <div className="mt-6 divide-y divide-white/[0.08] rounded-2xl border border-white/[0.08] bg-[#11141A]">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left text-sm font-semibold text-[#F4F5F7] transition-colors duration-200 hover:text-[#F06418] cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`size-4 shrink-0 transition-transform ${
                        isOpen ? "rotate-180 text-[#F06418]" : "text-[#737A87]"
                      }`}
                    />
                  </button>
                  {isOpen ? (
                    <p className="px-6 pb-5 text-xs leading-relaxed text-[#A1A7B3]">{item.a}</p>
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
