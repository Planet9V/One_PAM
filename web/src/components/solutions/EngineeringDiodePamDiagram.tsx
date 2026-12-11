"use client";

import React, { useState } from "react";
import { ArrowRight, Lock, Radio, ShieldCheck, X } from "lucide-react";

type DiagramTab = "diode_pam" | "one_door";

const COMPARISON_ROWS: ReadonlyArray<{
  criterion: string;
  diodeOnly: { met: boolean; label: string };
  pamOnly: { met: boolean; label: string };
  bothTogether: { met: boolean; label: string };
}> = [
  {
    criterion: "24/7 monitoring",
    diodeOnly: { met: true, label: "Yes. This is its job" },
    pamOnly: { met: false, label: "Fragile over sessions" },
    bothTogether: { met: true, label: "Data out, no door open" },
  },
  {
    criterion: "Hands-on access",
    diodeOnly: { met: false, label: "Impossible by design" },
    pamOnly: { met: true, label: "The sanctioned way" },
    bothTogether: { met: true, label: "By request, per session" },
  },
  {
    criterion: "Named user, multi-factor sign-in",
    diodeOnly: { met: false, label: "No inbound identity" },
    pamOnly: { met: true, label: "Every session" },
    bothTogether: { met: true, label: "Every session" },
  },
  {
    criterion: "Approval, time limit",
    diodeOnly: { met: false, label: "Not applicable" },
    pamOnly: { met: true, label: "Approve, then expire" },
    bothTogether: { met: true, label: "Approve, then expire" },
  },
  {
    criterion: "Proof of the work",
    diodeOnly: { met: false, label: "Not applicable" },
    pamOnly: { met: true, label: "Recording and log" },
    bothTogether: { met: true, label: "Records exit via diode" },
  },
  {
    criterion: "Way back in",
    diodeOnly: { met: true, label: "None on this link" },
    pamOnly: { met: true, label: "One guarded door" },
    bothTogether: { met: true, label: "One route to defend" },
  },
  {
    criterion: "Supplier breached",
    diodeOnly: { met: true, label: "Link can't reverse" },
    pamOnly: { met: true, label: "Still needs approval" },
    bothTogether: { met: true, label: "No standing route in" },
  },
];

const FIVE_STEPS: ReadonlyArray<{ step: string; detail: string }> = [
  { step: "Request", detail: "Named engineer signs in with passkey/TOTP MFA." },
  { step: "Grant", detail: "Owner approves one target & protocol for a set window." },
  { step: "Connect", detail: "Airlock opens the session from inside, in a browser." },
  { step: "Supervise", detail: "Shift lead watches live or pauses safely (Soft-Freeze)." },
  { step: "Close", detail: "Access expires & secrets rotate; sealed record stays." },
];

/**
 * Unified obsidian architectural diagram section faithful to Eigenia's engineering sheets
 * ("Data leaves by physics. People enter by appointment." and "One door in.").
 */
export function EngineeringDiodePamDiagram() {
  const [activeTab, setActiveTab] = useState<DiagramTab>("diode_pam");

  return (
    <section
      id="architecture"
      className="border-b border-white/[0.08] bg-[#0C0E12] py-24 text-[#F4F5F7]"
    >
      <div className="mx-auto max-w-7xl px-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-[#F06418]">
              DATA DIODE + PRIVILEGED ACCESS MANAGEMENT
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold leading-[1.08] tracking-[-0.025em] text-[#F4F5F7] sm:text-5xl">
              Data leaves by physics. People enter{" "}
              <span className="not-italic text-[#F06418]">by appointment.</span>
            </h2>
            <p className="mt-4 text-base leading-relaxed text-[#A1A7B3]">
              An <strong className="font-semibold text-[#F4F5F7]">Eigenia OneWay</strong> data diode
              sends plant telemetry out over a unidirectional link that cannot carry anything back. An{" "}
              <strong className="font-semibold text-[#F4F5F7]">Eigenia Airlock</strong> gateway is
              the single door in—shut by default until a named engineer is approved for a set window.
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-white/[0.08] bg-[#07080A] p-1">
            <button
              type="button"
              onClick={() => setActiveTab("diode_pam")}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors duration-200 cursor-pointer ${
                activeTab === "diode_pam"
                  ? "bg-[#181C24] text-[#F4F5F7] ring-1 ring-white/[0.12]"
                  : "text-[#A1A7B3] hover:text-white"
              }`}
            >
              Two Paths That Never Meet
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("one_door")}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors duration-200 cursor-pointer ${
                activeTab === "one_door"
                  ? "bg-[#181C24] text-[#F4F5F7] ring-1 ring-white/[0.12]"
                  : "text-[#A1A7B3] hover:text-white"
              }`}
            >
              One Door In (Before vs. After)
            </button>
          </div>
        </div>

        {/* Diagram Frame */}
        <div className="mt-10 rounded-2xl border border-white/[0.08] bg-[#11141A] p-6 shadow-[0_24px_70px_-20px_rgba(0,0,0,0.65)] sm:p-10">
          {activeTab === "diode_pam" ? (
            <div className="space-y-8">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/[0.08] pb-4">
                <div>
                  <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-[#F06418]">
                    ARCHITECTURE · TWO APPLIANCES · NO SHARED PATH
                  </p>
                  <h3 className="mt-1 font-display text-2xl font-semibold tracking-[-0.02em] text-[#F4F5F7]">
                    Two paths that never meet.
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-[#A1A7B3]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-4 bg-emerald-400" /> Data out, always on
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-4 bg-[#F06418]" /> Session in, on request
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-4 border-t border-dashed border-[#A1A7B3]" /> Audit
                    records out
                  </span>
                </div>
              </div>

              {/* Row 01: Outside */}
              <div className="grid items-center gap-4 lg:grid-cols-12">
                <div className="lg:col-span-2">
                  <span className="font-mono text-xs font-bold text-[#F06418]">01</span>
                  <p className="text-sm font-semibold text-[#F4F5F7]">Outside</p>
                  <p className="text-xs text-[#737A87]">Supplier and your SOC</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-3 lg:col-span-10">
                  <div className="rounded-xl border border-white/[0.08] bg-[#0A0C10] p-3.5">
                    <p className="text-xs font-semibold text-[#F4F5F7]">Supplier analysts</p>
                    <p className="mt-0.5 text-[11px] text-[#A1A7B3]">Read-only data, all day</p>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] bg-[#0A0C10] p-3.5">
                    <p className="text-xs font-semibold text-[#F4F5F7]">Your SOC &amp; CDT Twin</p>
                    <p className="mt-0.5 text-[11px] text-[#A1A7B3]">Logs, replays &amp; audit</p>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] bg-[#0A0C10] p-3.5">
                    <p className="text-xs font-semibold text-[#F4F5F7]">Supplier engineer</p>
                    <p className="mt-0.5 text-[11px] font-medium text-[#F06418]">
                      By approved window only
                    </p>
                  </div>
                </div>
              </div>

              {/* Firewall Line */}
              <div className="flex items-center gap-3">
                <span className="font-mono text-[10px] font-semibold tracking-[0.22em] text-[#737A87]">
                  FIREWALL
                </span>
                <div className="h-0.5 flex-1 border-t-2 border-dashed border-white/20" />
                <span className="font-mono text-[10px] font-semibold text-emerald-400">
                  ONE-WAY ↑
                </span>
                <span className="font-mono text-[10px] font-semibold text-[#F06418]">
                  TLS / 443 ↓
                </span>
              </div>

              {/* Row 02: Industrial Buffer Zone */}
              <div className="grid items-center gap-4 lg:grid-cols-12">
                <div className="lg:col-span-2">
                  <span className="font-mono text-xs font-bold text-[#F06418]">02</span>
                  <p className="text-sm font-semibold text-[#F4F5F7]">Industrial buffer zone</p>
                  <p className="text-xs text-[#737A87]">Two appliances, no shared creds</p>
                </div>
                <div className="grid items-center gap-4 rounded-2xl border border-white/[0.08] bg-[#08090C] p-5 sm:grid-cols-11 lg:col-span-10">
                  <div className="rounded-xl border border-emerald-500/35 bg-[#0B1512] p-4 sm:col-span-5">
                    <div className="flex items-center gap-2 font-mono text-[11px] font-semibold text-emerald-400">
                      <Radio className="size-4" />
                      EIGENIA ONEWAY DIODE
                    </div>
                    <p className="mt-1.5 text-xs text-[#D1D5DB]">
                      One-way optical/hardware link between proxies. No return path, by physics.
                    </p>
                  </div>
                  <div className="flex flex-col items-center justify-center text-center sm:col-span-1">
                    <span className="font-mono text-[10px] font-semibold text-[#A1A7B3]">
                      ← audit out
                    </span>
                  </div>
                  <div className="rounded-xl border border-[#F06418]/45 bg-[#1B100A] p-4 sm:col-span-5">
                    <div className="flex items-center gap-2 font-mono text-[11px] font-semibold text-[#F06418]">
                      <Lock className="size-4" />
                      EIGENIA AIRLOCK GATEWAY
                    </div>
                    <p className="mt-1.5 text-xs text-[#E5E7EB]">
                      Closed by default · FIDO2 MFA · 4-eyes approval · Soft-Freeze · Replay
                    </p>
                  </div>
                </div>
              </div>

              {/* Firewall Line */}
              <div className="flex items-center gap-3">
                <span className="font-mono text-[10px] font-semibold tracking-[0.22em] text-[#737A87]">
                  FIREWALL
                </span>
                <div className="h-0.5 flex-1 border-t-2 border-dashed border-white/20" />
                <span className="font-mono text-[10px] font-semibold text-emerald-400">
                  TELEMETRY &amp; ALARMS ↑
                </span>
                <span className="font-mono text-[10px] font-semibold text-[#F06418]">
                  BROKERED SESSION ↓
                </span>
              </div>

              {/* Row 03: Protected Zones */}
              <div className="grid items-center gap-4 lg:grid-cols-12">
                <div className="lg:col-span-2">
                  <span className="font-mono text-xs font-bold text-[#F06418]">03</span>
                  <p className="text-sm font-semibold text-[#F4F5F7]">Protected zones</p>
                  <p className="text-xs text-[#737A87]">Production OT systems</p>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 lg:col-span-10">
                  {[
                    ["Historian", "Process data (R/O)"],
                    ["Controllers", "PLCs, RTACs & Relays"],
                    ["Network", "Switches & Logs"],
                    ["Engineering EWS", "HMI / Studio / SEL"],
                    ["Databases", "Masked SQL"],
                  ].map(([title, sub]) => (
                    <div
                      key={title}
                      className="rounded-xl border border-white/[0.08] bg-[#0A0C10] p-3 text-center"
                    >
                      <p className="text-xs font-semibold text-[#F4F5F7]">{title}</p>
                      <p className="mt-0.5 text-[11px] text-[#737A87]">{sub}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* 3 Path Summary Strip */}
              <div className="grid gap-6 border-t border-white/[0.08] pt-6 text-xs sm:grid-cols-3">
                <div>
                  <p className="font-semibold text-[#F4F5F7]">Path 1 · Data out, always</p>
                  <p className="mt-1 leading-relaxed text-[#A1A7B3]">
                    Plant telemetry hands off to Eigenia OneWay and rebuilds outside. Nothing sent
                    back can cross the link.
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-[#F4F5F7]">Path 2 · People in, on request</p>
                  <p className="mt-1 leading-relaxed text-[#A1A7B3]">
                    A named engineer passes MFA, two owners approve a window, and Airlock brokers
                    the session cleanly.
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-[#F4F5F7]">Path 3 · Audit out</p>
                  <p className="mt-1 leading-relaxed text-[#A1A7B3]">
                    Session recordings and Cyber Digital Twin proofs exit via the diode so audit
                    closes with zero return path.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-8">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/[0.08] pb-4">
                <div>
                  <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-[#F06418]">
                    ARCHITECTURE · PRIVILEGED ACCESS GATEWAY
                  </p>
                  <h3 className="mt-1 font-display text-2xl font-semibold tracking-[-0.02em] text-[#F4F5F7]">
                    One door in. Every session brokered.
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-[#A1A7B3]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-4 bg-[#F06418]" /> Brokered, recorded session
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-4 border-t border-dashed border-[#737A87]" /> Legacy
                    modem / VPN retired
                  </span>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-12">
                {/* Active Airlock Gateway Path */}
                <div className="space-y-4 rounded-2xl border border-[#F06418]/35 bg-[#0A0C10] p-5 lg:col-span-8">
                  <div className="grid grid-cols-2 gap-3 text-center">
                    <div className="rounded-lg border border-white/[0.08] bg-[#11141A] p-3">
                      <p className="text-xs font-semibold text-[#F4F5F7]">Supplier engineer</p>
                      <p className="text-[11px] text-[#A1A7B3]">Browser only · MFA pass</p>
                    </div>
                    <div className="rounded-lg border border-white/[0.08] bg-[#11141A] p-3">
                      <p className="text-xs font-semibold text-[#F4F5F7]">Your admins</p>
                      <p className="text-[11px] text-[#A1A7B3]">Same 4-eyes rules apply</p>
                    </div>
                  </div>
                  <div className="text-center font-mono text-[11px] font-semibold text-[#F06418]">
                    ↓ SECURE WEB · TLS / 443 ↓
                  </div>
                  <div className="grid items-center gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-[#F06418]/50 bg-[#1B100A] p-4 sm:col-span-2">
                      <div className="flex items-center gap-2 font-mono text-[11px] font-semibold text-[#F06418]">
                        <ShieldCheck className="size-4" />
                        EIGENIA AIRLOCK GATEWAY
                      </div>
                      <p className="mt-1 text-xs text-[#E5E7EB]">
                        Portal · Protocol Proxy · Vault · Policy · MFA · Step-Up Soft-Freeze
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/[0.08] bg-[#11141A] p-3.5 text-center">
                      <p className="text-xs font-semibold text-[#F4F5F7]">Sealed Recordings</p>
                      <p className="text-[11px] text-[#A1A7B3]">SHA-256 chain + replay</p>
                    </div>
                  </div>
                  <div className="text-center font-mono text-[11px] font-semibold text-[#F06418]">
                    ↓ GATEWAY OPENS EVERY SESSION FROM INSIDE ↓
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-center text-xs sm:grid-cols-4">
                    {["Servers (SSH)", "HMIs & EWS (RDP)", "Databases (SQL)", "Web Portals"].map(
                      (t) => (
                        <div
                          key={t}
                          className="rounded-lg border border-white/[0.08] bg-[#11141A] p-2.5 font-semibold text-[#F4F5F7]"
                        >
                          {t}
                        </div>
                      )
                    )}
                  </div>
                </div>

                {/* Retired Path */}
                <div className="flex flex-col justify-between rounded-2xl border border-dashed border-red-500/30 bg-[#140B0D] p-5 text-center lg:col-span-4">
                  <div className="rounded-lg border border-dashed border-red-500/25 bg-[#0A0C10]/80 p-3">
                    <p className="text-xs font-semibold text-[#E5E7EB]">Modem or Vendor VPN</p>
                    <p className="text-[11px] text-[#737A87]">Always-on tunnel</p>
                  </div>
                  <div className="my-4 flex flex-col items-center gap-2">
                    <span className="flex size-8 items-center justify-center rounded-full border border-red-500/40 bg-red-500/15 text-red-400">
                      <X className="size-4" />
                    </span>
                    <p className="text-xs font-bold text-red-400">Path Retired</p>
                    <p className="text-[11px] text-[#A1A7B3]">
                      No named user, no 4-eyes approval, no replay record. Replaced completely by
                      Airlock.
                    </p>
                  </div>
                  <div className="rounded-lg border border-dashed border-red-500/25 bg-[#0A0C10]/80 p-3">
                    <p className="text-xs font-semibold text-[#E5E7EB]">Any OT Asset</p>
                    <p className="text-[11px] text-[#737A87]">Direct network reach cut off</p>
                  </div>
                </div>
              </div>

              {/* 5-step operational strip */}
              <div className="grid gap-3 rounded-xl border border-white/[0.08] bg-[#0A0C10] p-4 sm:grid-cols-5">
                {FIVE_STEPS.map((item, idx) => (
                  <div key={item.step} className="text-xs">
                    <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-[#F06418]">
                      <span>0{idx + 1}</span>
                      {idx < 4 && <ArrowRight className="size-3 text-[#737A87]" />}
                    </div>
                    <p className="mt-1 font-semibold text-[#F4F5F7]">{item.step}</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-[#A1A7B3]">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Dot Matrix Comparison */}
          <div className="mt-8 overflow-x-auto border-t border-white/[0.08] pt-6">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.12] text-[11px] uppercase tracking-wider text-[#A1A7B3]">
                  <th className="py-2.5 pr-4 font-semibold">Requirement</th>
                  <th className="px-4 py-2.5 font-semibold">Data diode alone</th>
                  <th className="px-4 py-2.5 font-semibold">PAM gateway alone</th>
                  <th className="rounded-t-lg bg-[#E05A10] px-4 py-2.5 font-semibold text-white">
                    Both together (Airlock + OneWay)
                  </th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.criterion} className="border-b border-white/[0.08]">
                    <td className="py-2.5 pr-4 font-semibold text-[#F4F5F7]">{row.criterion}</td>
                    <td className="px-4 py-2.5 text-[#A1A7B3]">
                      <span
                        className={`mr-2 inline-block size-2 rounded-full ${
                          row.diodeOnly.met ? "bg-[#F06418]" : "border border-white/25"
                        }`}
                      />
                      {row.diodeOnly.label}
                    </td>
                    <td className="px-4 py-2.5 text-[#A1A7B3]">
                      <span
                        className={`mr-2 inline-block size-2 rounded-full ${
                          row.pamOnly.met ? "bg-[#F06418]" : "border border-white/25"
                        }`}
                      />
                      {row.pamOnly.label}
                    </td>
                    <td className="bg-[#E05A10]/[0.08] px-4 py-2.5 font-semibold text-[#F4F5F7]">
                      <span className="mr-2 inline-block size-2 rounded-full bg-[#F06418]" />
                      {row.bothTogether.label}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
