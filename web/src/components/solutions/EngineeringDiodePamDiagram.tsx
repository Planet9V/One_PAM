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
 * Warm gallery paper architectural section faithful to Eigenia's Swiss engineering
 * diagrams ("Data leaves by physics. People enter by appointment." & "One door in.").
 */
export function EngineeringDiodePamDiagram() {
  const [activeTab, setActiveTab] = useState<DiagramTab>("diode_pam");

  return (
    <section
      id="architecture"
      className="border-b border-[#e4ddd2] bg-[#faf8f5] py-20 text-[#181614]"
    >
      <div className="mx-auto max-w-6xl px-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#c64405]">
              DATA DIODE + PRIVILEGED ACCESS MANAGEMENT
            </p>
            <h2 className="mt-2 font-serif text-4xl font-normal leading-[1.05] tracking-tight text-[#141210] sm:text-5xl">
              Data leaves by physics. People enter{" "}
              <span className="not-italic text-[#c64405]">by appointment.</span>
            </h2>
            <p className="mt-4 text-base leading-relaxed text-[#524d47]">
              An <strong className="font-semibold text-[#141210]">Eigenia OneWay</strong> data diode
              sends plant telemetry out over a unidirectional link that cannot carry anything back. An{" "}
              <strong className="font-semibold text-[#141210]">Eigenia Airlock</strong> gateway is
              the single door in—shut by default until a named engineer is approved for a set window.
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-[#e4ddd2] bg-[#f2ede4] p-1">
            <button
              type="button"
              onClick={() => setActiveTab("diode_pam")}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
                activeTab === "diode_pam"
                  ? "bg-white text-[#141210] shadow-sm ring-1 ring-[#e4ddd2]"
                  : "text-[#524d47] hover:text-[#141210]"
              }`}
            >
              Two Paths That Never Meet
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("one_door")}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
                activeTab === "one_door"
                  ? "bg-white text-[#141210] shadow-sm ring-1 ring-[#e4ddd2]"
                  : "text-[#524d47] hover:text-[#141210]"
              }`}
            >
              One Door In (Before vs. After)
            </button>
          </div>
        </div>

        {/* Diagram Frame */}
        <div className="mt-10 rounded-2xl border border-[#e4ddd2] bg-white p-6 shadow-[0_12px_40px_-12px_rgba(24,24,27,0.08)] sm:p-10">
          {activeTab === "diode_pam" ? (
            <div className="space-y-8">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#ece7de] pb-4">
                <div>
                  <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-[#c64405]">
                    ARCHITECTURE · TWO APPLIANCES · NO SHARED PATH
                  </p>
                  <h3 className="mt-1 font-serif text-2xl text-[#141210]">
                    Two paths that never meet.
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-[#524d47]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-4 bg-[#141210]" /> Data out, always on
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-4 bg-[#c64405]" /> Session in, on request
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-4 border-t border-dashed border-[#524d47]" /> Audit
                    records out
                  </span>
                </div>
              </div>

              {/* Row 01: Outside */}
              <div className="grid items-center gap-4 lg:grid-cols-12">
                <div className="lg:col-span-2">
                  <span className="font-mono text-xs font-bold text-[#c64405]">01</span>
                  <p className="text-sm font-bold text-[#141210]">Outside</p>
                  <p className="text-xs text-[#78726a]">Supplier and your SOC</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-3 lg:col-span-10">
                  <div className="rounded-xl border border-[#d8d1c6] bg-[#faf8f5] p-3.5">
                    <p className="text-xs font-bold text-[#141210]">Supplier analysts</p>
                    <p className="mt-0.5 text-[11px] text-[#524d47]">Read-only data, all day</p>
                  </div>
                  <div className="rounded-xl border border-[#d8d1c6] bg-[#faf8f5] p-3.5">
                    <p className="text-xs font-bold text-[#141210]">Your SOC &amp; CDT Twin</p>
                    <p className="mt-0.5 text-[11px] text-[#524d47]">Logs, replays &amp; audit</p>
                  </div>
                  <div className="rounded-xl border border-[#d8d1c6] bg-[#faf8f5] p-3.5">
                    <p className="text-xs font-bold text-[#141210]">Supplier engineer</p>
                    <p className="mt-0.5 text-[11px] text-[#c64405] font-medium">
                      By approved window only
                    </p>
                  </div>
                </div>
              </div>

              {/* Firewall Line */}
              <div className="flex items-center gap-3">
                <span className="font-mono text-[10px] font-semibold tracking-[0.22em] text-[#78726a]">
                  FIREWALL
                </span>
                <div className="h-0.5 flex-1 border-t-2 border-dashed border-[#181614]/35" />
                <span className="font-mono text-[10px] text-[#141210]">ONE-WAY ↑</span>
                <span className="font-mono text-[10px] font-semibold text-[#c64405]">
                  TLS / 443 ↓
                </span>
              </div>

              {/* Row 02: Industrial Buffer Zone */}
              <div className="grid items-center gap-4 lg:grid-cols-12">
                <div className="lg:col-span-2">
                  <span className="font-mono text-xs font-bold text-[#c64405]">02</span>
                  <p className="text-sm font-bold text-[#141210]">Industrial buffer zone</p>
                  <p className="text-xs text-[#78726a]">Two appliances, no shared creds</p>
                </div>
                <div className="grid items-center gap-4 rounded-2xl border border-[#e4ddd2] bg-[#f3efe8] p-5 sm:grid-cols-11 lg:col-span-10">
                  <div className="rounded-xl bg-[#141210] p-4 text-white sm:col-span-5">
                    <div className="flex items-center gap-2 font-mono text-[11px] text-[#e5a952]">
                      <Radio className="size-4" />
                      EIGENIA ONEWAY DIODE
                    </div>
                    <p className="mt-1.5 text-xs text-zinc-200">
                      One-way optical/hardware link between proxies. No return path, by physics.
                    </p>
                  </div>
                  <div className="flex flex-col items-center justify-center text-center sm:col-span-1">
                    <span className="font-mono text-[10px] font-semibold text-[#524d47]">
                      ← audit out
                    </span>
                  </div>
                  <div className="rounded-xl bg-[#c64405] p-4 text-white sm:col-span-5">
                    <div className="flex items-center gap-2 font-mono text-[11px] text-[#ffdfc9]">
                      <Lock className="size-4" />
                      EIGENIA AIRLOCK GATEWAY
                    </div>
                    <p className="mt-1.5 text-xs text-orange-50">
                      Closed by default · FIDO2 MFA · 4-eyes approval · Soft-Freeze · Replay
                    </p>
                  </div>
                </div>
              </div>

              {/* Firewall Line */}
              <div className="flex items-center gap-3">
                <span className="font-mono text-[10px] font-semibold tracking-[0.22em] text-[#78726a]">
                  FIREWALL
                </span>
                <div className="h-0.5 flex-1 border-t-2 border-dashed border-[#181614]/35" />
                <span className="font-mono text-[10px] text-[#141210]">TELEMETRY &amp; ALARMS ↑</span>
                <span className="font-mono text-[10px] font-semibold text-[#c64405]">
                  BROKERED SESSION ↓
                </span>
              </div>

              {/* Row 03: Protected Zones */}
              <div className="grid items-center gap-4 lg:grid-cols-12">
                <div className="lg:col-span-2">
                  <span className="font-mono text-xs font-bold text-[#c64405]">03</span>
                  <p className="text-sm font-bold text-[#141210]">Protected zones</p>
                  <p className="text-xs text-[#78726a]">Production OT systems</p>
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
                      className="rounded-xl border border-[#d8d1c6] bg-[#faf8f5] p-3 text-center"
                    >
                      <p className="text-xs font-bold text-[#141210]">{title}</p>
                      <p className="mt-0.5 text-[11px] text-[#78726a]">{sub}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* 3 Path Summary Strip */}
              <div className="grid gap-6 border-t border-[#ece7de] pt-6 sm:grid-cols-3 text-xs">
                <div>
                  <p className="font-bold text-[#141210]">Path 1 · Data out, always</p>
                  <p className="mt-1 leading-relaxed text-[#524d47]">
                    Plant telemetry hands off to Eigenia OneWay and rebuilds outside. Nothing sent
                    back can cross the link.
                  </p>
                </div>
                <div>
                  <p className="font-bold text-[#141210]">Path 2 · People in, on request</p>
                  <p className="mt-1 leading-relaxed text-[#524d47]">
                    A named engineer passes MFA, two owners approve a window, and Airlock brokers
                    the session cleanly.
                  </p>
                </div>
                <div>
                  <p className="font-bold text-[#141210]">Path 3 · Audit out</p>
                  <p className="mt-1 leading-relaxed text-[#524d47]">
                    Session recordings and Cyber Digital Twin proofs exit via the diode so audit
                    closes with zero return path.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-8">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#ece7de] pb-4">
                <div>
                  <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-[#c64405]">
                    ARCHITECTURE · PRIVILEGED ACCESS GATEWAY
                  </p>
                  <h3 className="mt-1 font-serif text-2xl text-[#141210]">
                    One door in. Every session brokered.
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-[#524d47]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-4 bg-[#c64405]" /> Brokered, recorded session
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-4 border-t border-dashed border-[#78726a]" /> Legacy
                    modem / VPN retired
                  </span>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-12">
                {/* Active Airlock Gateway Path */}
                <div className="space-y-4 rounded-2xl border border-[#c64405]/40 bg-[#fffdfb] p-5 lg:col-span-8">
                  <div className="grid grid-cols-2 gap-3 text-center">
                    <div className="rounded-lg border border-[#d8d1c6] bg-[#faf8f5] p-3">
                      <p className="text-xs font-bold text-[#141210]">Supplier engineer</p>
                      <p className="text-[11px] text-[#524d47]">Browser only · MFA pass</p>
                    </div>
                    <div className="rounded-lg border border-[#d8d1c6] bg-[#faf8f5] p-3">
                      <p className="text-xs font-bold text-[#141210]">Your admins</p>
                      <p className="text-[11px] text-[#524d47]">Same 4-eyes rules apply</p>
                    </div>
                  </div>
                  <div className="text-center font-mono text-[11px] font-semibold text-[#c64405]">
                    ↓ SECURE WEB · TLS / 443 ↓
                  </div>
                  <div className="grid items-center gap-3 sm:grid-cols-3">
                    <div className="rounded-xl bg-[#141210] p-4 text-white sm:col-span-2">
                      <div className="flex items-center gap-2 font-mono text-[11px] text-[#e5a952]">
                        <ShieldCheck className="size-4" />
                        EIGENIA AIRLOCK GATEWAY
                      </div>
                      <p className="mt-1 text-xs text-zinc-200">
                        Portal · Protocol Proxy · Vault · Policy · MFA · Step-Up Soft-Freeze
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#d8d1c6] bg-[#f3efe8] p-3.5 text-center">
                      <p className="text-xs font-bold text-[#141210]">Sealed Recordings</p>
                      <p className="text-[11px] text-[#524d47]">SHA-256 chain + replay</p>
                    </div>
                  </div>
                  <div className="text-center font-mono text-[11px] font-semibold text-[#c64405]">
                    ↓ GATEWAY OPENS EVERY SESSION FROM INSIDE ↓
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-center text-xs">
                    {["Servers (SSH)", "HMIs & EWS (RDP)", "Databases (SQL)", "Web Portals"].map(
                      (t) => (
                        <div
                          key={t}
                          className="rounded-lg border border-[#d8d1c6] bg-[#faf8f5] p-2.5 font-semibold text-[#141210]"
                        >
                          {t}
                        </div>
                      )
                    )}
                  </div>
                </div>

                {/* Retired Path */}
                <div className="flex flex-col justify-between rounded-2xl border border-dashed border-[#b8b0a4] bg-[#f7f4ee] p-5 text-center lg:col-span-4">
                  <div className="rounded-lg border border-dashed border-[#b8b0a4] bg-white/70 p-3">
                    <p className="text-xs font-bold text-[#524d47]">Modem or Vendor VPN</p>
                    <p className="text-[11px] text-[#78726a]">Always-on tunnel</p>
                  </div>
                  <div className="my-4 flex flex-col items-center gap-2">
                    <span className="flex size-8 items-center justify-center rounded-full border border-[#b42318]/40 bg-[#fef3f2] text-[#b42318]">
                      <X className="size-4" />
                    </span>
                    <p className="text-xs font-bold text-[#b42318]">Path Retired</p>
                    <p className="text-[11px] text-[#524d47]">
                      No named user, no 4-eyes approval, no replay record. Replaced completely by
                      Airlock.
                    </p>
                  </div>
                  <div className="rounded-lg border border-dashed border-[#b8b0a4] bg-white/70 p-3">
                    <p className="text-xs font-bold text-[#524d47]">Any OT Asset</p>
                    <p className="text-[11px] text-[#78726a]">Direct network reach cut off</p>
                  </div>
                </div>
              </div>

              {/* 5-step operational strip */}
              <div className="grid gap-3 rounded-xl border border-[#ece7de] bg-[#faf8f5] p-4 sm:grid-cols-5">
                {FIVE_STEPS.map((item, idx) => (
                  <div key={item.step} className="text-xs">
                    <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-[#c64405]">
                      <span>0{idx + 1}</span>
                      {idx < 4 && <ArrowRight className="size-3 text-[#b8b0a4]" />}
                    </div>
                    <p className="mt-1 font-bold text-[#141210]">{item.step}</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-[#524d47]">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Dot Matrix Comparison */}
          <div className="mt-8 overflow-x-auto border-t border-[#ece7de] pt-6">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#181614]/20 text-[11px] uppercase tracking-wider text-[#524d47]">
                  <th className="py-2.5 pr-4 font-semibold">Requirement</th>
                  <th className="px-4 py-2.5 font-semibold">Data diode alone</th>
                  <th className="px-4 py-2.5 font-semibold">PAM gateway alone</th>
                  <th className="rounded-t-lg bg-[#c64405] px-4 py-2.5 font-semibold text-white">
                    Both together (Airlock + OneWay)
                  </th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.criterion} className="border-b border-[#ece7de]">
                    <td className="py-2.5 pr-4 font-semibold text-[#141210]">{row.criterion}</td>
                    <td className="px-4 py-2.5 text-[#524d47]">
                      <span
                        className={`mr-2 inline-block size-2 rounded-full ${
                          row.diodeOnly.met ? "bg-[#c64405]" : "border border-[#9c9488]"
                        }`}
                      />
                      {row.diodeOnly.label}
                    </td>
                    <td className="px-4 py-2.5 text-[#524d47]">
                      <span
                        className={`mr-2 inline-block size-2 rounded-full ${
                          row.pamOnly.met ? "bg-[#c64405]" : "border border-[#9c9488]"
                        }`}
                      />
                      {row.pamOnly.label}
                    </td>
                    <td className="bg-[#fdf6f2] px-4 py-2.5 font-semibold text-[#141210]">
                      <span className="mr-2 inline-block size-2 rounded-full bg-[#c64405]" />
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
