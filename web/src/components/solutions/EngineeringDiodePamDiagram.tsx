"use client";

import React from "react";
import { ArrowRight, Lock, Pause, Play, Radio, ShieldCheck, X } from "lucide-react";
import { EYEBROW, H2, LEAD } from "@/components/airlock/sectionType";
import { PLATE, SEG, SEG_BTN } from "@/components/airlock/ui";
import { useAutoStepInView } from "@/components/airlock/useAutoStepInView";

const DIODE_TABS = ["diode_pam", "one_door"] as const;
const DIODE_MS = 6500;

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
 * Unified Eigenia architectural diagram section ("Data leaves by physics. People enter
 * by appointment." and "One door in.") with auto-cycling tabs and flowing telemetry paths.
 */
export function EngineeringDiodePamDiagram() {
  const {
    containerRef,
    active,
    playing,
    running,
    tickKey,
    select,
    togglePlay,
    hoverProps,
  } = useAutoStepInView<HTMLElement>({
    count: DIODE_TABS.length,
    intervalMs: DIODE_MS,
    initialIndex: 0,
    enabled: true,
    loop: true,
  });

  const activeTab = DIODE_TABS[active];

  return (
    <section
      id="architecture"
      ref={containerRef}
      {...hoverProps}
      className="border-b border-hairline bg-subtle py-20 text-primary lg:py-24"
    >
      <div className="mx-auto max-w-7xl px-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl space-y-3">
            <p className={EYEBROW}>DATA DIODE + PRIVILEGED ACCESS MANAGEMENT</p>
            <h2 className={H2}>
              Data leaves by physics. People enter{" "}
              <span className="not-italic text-dutchOrange">by appointment.</span>
            </h2>
            <p className={LEAD}>
              An <strong className="font-semibold text-primary">Eigenia OneWay</strong> data diode
              sends plant telemetry out over a unidirectional link that cannot carry anything back. An{" "}
              <strong className="font-semibold text-primary">Eigenia Airlock</strong> gateway is the
              single door in—shut by default until a named engineer is approved for a set window.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className={SEG}>
              <button
                type="button"
                aria-pressed={activeTab === "diode_pam"}
                onClick={() => select(0)}
                className={`${SEG_BTN} relative overflow-hidden`}
              >
                <span className="relative z-10">Two Paths That Never Meet</span>
                {activeTab === "diode_pam" && running && (
                  <span
                    key={`d0-${tickKey}`}
                    aria-hidden
                    className="quiver-progress absolute bottom-0 left-0 h-[2px] bg-dutchOrange"
                    style={{ animationDuration: `${DIODE_MS}ms` }}
                  />
                )}
              </button>
              <button
                type="button"
                aria-pressed={activeTab === "one_door"}
                onClick={() => select(1)}
                className={`${SEG_BTN} relative overflow-hidden`}
              >
                <span className="relative z-10">One Door In (Before vs. After)</span>
                {activeTab === "one_door" && running && (
                  <span
                    key={`d1-${tickKey}`}
                    aria-hidden
                    className="quiver-progress absolute bottom-0 left-0 h-[2px] bg-dutchOrange"
                    style={{ animationDuration: `${DIODE_MS}ms` }}
                  />
                )}
              </button>
            </div>
            <button
              type="button"
              onClick={togglePlay}
              aria-pressed={playing}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1.5 font-mono text-[11px] text-secondary transition-colors hover:border-dutchOrange/60 hover:text-white"
            >
              {playing ? (
                <Pause className="size-3 text-dutchOrange" />
              ) : (
                <Play className="size-3 text-dutchOrange" />
              )}
              <span>{playing ? "Auto-switch" : "Paused"}</span>
            </button>
          </div>
        </div>

        {/* Diagram Frame */}
        <div className={`${PLATE} mt-10`}>
          {activeTab === "diode_pam" ? (
            <div key="panel-diode" className="tr-in space-y-8">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-hairline pb-4">
                <div>
                  <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-dutchOrange">
                    ARCHITECTURE · TWO APPLIANCES · NO SHARED PATH
                  </p>
                  <h3 className="mt-1 font-sans text-2xl font-semibold tracking-tight text-primary">
                    Two paths that never meet.
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-secondary">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-4 bg-success" /> Data out, always on
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-4 bg-dutchOrange" /> Session in, on request
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-4 border-t border-dashed border-secondary" /> Audit
                    records out
                  </span>
                </div>
              </div>

              {/* Row 01: Outside */}
              <div className="grid items-center gap-4 lg:grid-cols-12">
                <div className="lg:col-span-2">
                  <span className="font-mono text-xs font-bold text-dutchOrange">01</span>
                  <p className="text-sm font-semibold text-primary">Outside</p>
                  <p className="text-xs text-muted">Supplier and your SOC</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-3 lg:col-span-10">
                  <div className="rounded-xl border border-hairline bg-canvas p-3.5 transition-colors hover:border-success/50">
                    <p className="text-xs font-semibold text-primary">Supplier analysts</p>
                    <p className="mt-0.5 text-[11px] text-secondary">Read-only data, all day</p>
                  </div>
                  <div className="rounded-xl border border-hairline bg-canvas p-3.5 transition-colors hover:border-success/50">
                    <p className="text-xs font-semibold text-primary">Your SOC &amp; CDT Twin</p>
                    <p className="mt-0.5 text-[11px] text-secondary">Logs, replays &amp; audit</p>
                  </div>
                  <div className="rounded-xl border border-hairline bg-canvas p-3.5 transition-colors hover:border-dutchOrange/50">
                    <p className="text-xs font-semibold text-primary">Supplier engineer</p>
                    <p className="mt-0.5 text-[11px] font-medium text-dutchOrange">
                      By approved window only
                    </p>
                  </div>
                </div>
              </div>

              {/* Animated SVG Signal Firewall Line */}
              <div className="flex items-center gap-3">
                <span className="font-mono text-[10px] font-semibold tracking-[0.22em] text-muted">
                  FIREWALL
                </span>
                <svg viewBox="0 0 600 8" className="h-2 flex-1" aria-hidden>
                  <line
                    x1="0"
                    y1="4"
                    x2="600"
                    y2="4"
                    stroke="rgba(224,90,16,0.55)"
                    strokeWidth="2"
                    className="tr-flow"
                  />
                </svg>
                <span className="font-mono text-[10px] font-semibold text-success">
                  ONE-WAY ↑
                </span>
                <span className="font-mono text-[10px] font-semibold text-dutchOrange">
                  TLS / 443 ↓
                </span>
              </div>

              {/* Row 02: Industrial Buffer Zone */}
              <div className="grid items-center gap-4 lg:grid-cols-12">
                <div className="lg:col-span-2">
                  <span className="font-mono text-xs font-bold text-dutchOrange">02</span>
                  <p className="text-sm font-semibold text-primary">Industrial buffer zone</p>
                  <p className="text-xs text-muted">Two appliances, no shared creds</p>
                </div>
                <div className="grid items-center gap-4 rounded-2xl border border-hairline bg-canvas p-5 sm:grid-cols-11 lg:col-span-10">
                  <div className="rounded-xl border border-success/35 bg-success-soft p-4 sm:col-span-5">
                    <div className="flex items-center gap-2 font-mono text-[11px] font-semibold text-success">
                      <Radio className="size-4" />
                      EIGENIA ONEWAY DIODE
                    </div>
                    <p className="mt-1.5 text-xs text-secondary">
                      One-way optical/hardware link between proxies. No return path, by physics.
                    </p>
                  </div>
                  <div className="flex flex-col items-center justify-center text-center sm:col-span-1">
                    <span className="font-mono text-[10px] font-semibold text-secondary">
                      ← audit out
                    </span>
                  </div>
                  <div className="rounded-xl border border-dutchOrange/45 bg-[var(--al-accent-soft)] p-4 sm:col-span-5">
                    <div className="flex items-center gap-2 font-mono text-[11px] font-semibold text-dutchOrange">
                      <Lock className="size-4" />
                      EIGENIA AIRLOCK GATEWAY
                    </div>
                    <p className="mt-1.5 text-xs text-primary">
                      Closed by default · FIDO2 MFA · 4-eyes approval · Soft-Freeze · Replay
                    </p>
                  </div>
                </div>
              </div>

              {/* Animated SVG Signal Firewall Line */}
              <div className="flex items-center gap-3">
                <span className="font-mono text-[10px] font-semibold tracking-[0.22em] text-muted">
                  FIREWALL
                </span>
                <svg viewBox="0 0 600 8" className="h-2 flex-1" aria-hidden>
                  <line
                    x1="0"
                    y1="4"
                    x2="600"
                    y2="4"
                    stroke="rgba(117,224,167,0.55)"
                    strokeWidth="2"
                    className="tr-flow"
                  />
                </svg>
                <span className="font-mono text-[10px] font-semibold text-success">
                  TELEMETRY &amp; ALARMS ↑
                </span>
                <span className="font-mono text-[10px] font-semibold text-dutchOrange">
                  BROKERED SESSION ↓
                </span>
              </div>

              {/* Row 03: Protected Zones */}
              <div className="grid items-center gap-4 lg:grid-cols-12">
                <div className="lg:col-span-2">
                  <span className="font-mono text-xs font-bold text-dutchOrange">03</span>
                  <p className="text-sm font-semibold text-primary">Protected zones</p>
                  <p className="text-xs text-muted">Production OT systems</p>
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
                      className="rounded-xl border border-hairline bg-canvas p-3 text-center transition-colors hover:border-dutchOrange/40"
                    >
                      <p className="text-xs font-semibold text-primary">{title}</p>
                      <p className="mt-0.5 text-[11px] text-muted">{sub}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* 3 Path Summary Strip */}
              <div className="grid gap-6 border-t border-hairline pt-6 text-xs sm:grid-cols-3">
                <div>
                  <p className="font-semibold text-primary">Path 1 · Data out, always</p>
                  <p className="mt-1 leading-relaxed text-secondary">
                    Plant telemetry hands off to Eigenia OneWay and rebuilds outside. Nothing sent
                    back can cross the link.
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-primary">Path 2 · People in, on request</p>
                  <p className="mt-1 leading-relaxed text-secondary">
                    A named engineer passes MFA, two owners approve a window, and Airlock brokers
                    the session cleanly.
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-primary">Path 3 · Audit out</p>
                  <p className="mt-1 leading-relaxed text-secondary">
                    Session recordings and Cyber Digital Twin proofs exit via the diode so audit
                    closes with zero return path.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div key="panel-one-door" className="tr-in space-y-8">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-hairline pb-4">
                <div>
                  <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-dutchOrange">
                    ARCHITECTURE · PRIVILEGED ACCESS GATEWAY
                  </p>
                  <h3 className="mt-1 font-sans text-2xl font-semibold tracking-tight text-primary">
                    One door in. Every session brokered.
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-secondary">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-4 bg-dutchOrange" /> Brokered, recorded session
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-4 border-t border-dashed border-muted" /> Legacy modem
                    / VPN retired
                  </span>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-12">
                <div className="space-y-4 rounded-2xl border border-dutchOrange/35 bg-canvas p-5 lg:col-span-8">
                  <div className="grid grid-cols-2 gap-3 text-center">
                    <div className="rounded-lg border border-hairline bg-surface p-3">
                      <p className="text-xs font-semibold text-primary">Supplier engineer</p>
                      <p className="text-[11px] text-secondary">Browser only · MFA pass</p>
                    </div>
                    <div className="rounded-lg border border-hairline bg-surface p-3">
                      <p className="text-xs font-semibold text-primary">Your admins</p>
                      <p className="text-[11px] text-secondary">Same 4-eyes rules apply</p>
                    </div>
                  </div>
                  <div className="text-center font-mono text-[11px] font-semibold text-dutchOrange">
                    ↓ SECURE WEB · TLS / 443 ↓
                  </div>
                  <div className="grid items-center gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-dutchOrange/50 bg-[var(--al-accent-soft)] p-4 sm:col-span-2">
                      <div className="flex items-center gap-2 font-mono text-[11px] font-semibold text-dutchOrange">
                        <ShieldCheck className="size-4" />
                        EIGENIA AIRLOCK GATEWAY
                      </div>
                      <p className="mt-1 text-xs text-primary">
                        Portal · Protocol Proxy · Vault · Policy · MFA · Step-Up Soft-Freeze
                      </p>
                    </div>
                    <div className="rounded-xl border border-hairline bg-surface p-3.5 text-center">
                      <p className="text-xs font-semibold text-primary">Sealed Recordings</p>
                      <p className="text-[11px] text-secondary">SHA-256 chain + replay</p>
                    </div>
                  </div>
                  <div className="text-center font-mono text-[11px] font-semibold text-dutchOrange">
                    ↓ GATEWAY OPENS EVERY SESSION FROM INSIDE ↓
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-center text-xs sm:grid-cols-4">
                    {["Servers (SSH)", "HMIs & EWS (RDP)", "Databases (SQL)", "Web Portals"].map(
                      (item) => (
                        <div
                          key={item}
                          className="rounded-lg border border-hairline bg-surface p-2.5 font-semibold text-primary"
                        >
                          {item}
                        </div>
                      )
                    )}
                  </div>
                </div>

                {/* Retired Path */}
                <div className="flex flex-col justify-between rounded-2xl border border-dashed border-danger/40 bg-danger-soft p-5 text-center lg:col-span-4">
                  <div className="rounded-lg border border-dashed border-danger/30 bg-canvas/80 p-3">
                    <p className="text-xs font-semibold text-primary">Modem or Vendor VPN</p>
                    <p className="text-[11px] text-muted">Always-on tunnel</p>
                  </div>
                  <div className="my-4 flex flex-col items-center gap-2">
                    <span className="flex size-8 items-center justify-center rounded-full border border-danger/40 bg-danger/15 text-danger">
                      <X className="size-4" />
                    </span>
                    <p className="text-xs font-bold text-danger">Path Retired</p>
                    <p className="text-[11px] text-secondary">
                      No named user, no 4-eyes approval, no replay record. Replaced completely by
                      Airlock.
                    </p>
                  </div>
                  <div className="rounded-lg border border-dashed border-danger/30 bg-canvas/80 p-3">
                    <p className="text-xs font-semibold text-primary">Any OT Asset</p>
                    <p className="text-[11px] text-muted">Direct network reach cut off</p>
                  </div>
                </div>
              </div>

              <div className="grid gap-3 rounded-xl border border-hairline bg-canvas p-4 sm:grid-cols-5">
                {FIVE_STEPS.map((item, idx) => (
                  <div key={item.step} className="text-xs">
                    <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-dutchOrange">
                      <span>0{idx + 1}</span>
                      {idx < 4 && <ArrowRight className="size-3 text-muted" />}
                    </div>
                    <p className="mt-1 font-semibold text-primary">{item.step}</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-secondary">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Dot Matrix Comparison */}
          <div className="mt-8 overflow-x-auto border-t border-hairline pt-6">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-hairline text-[11px] uppercase tracking-wider text-secondary">
                  <th className="py-2.5 pr-4 font-semibold">Requirement</th>
                  <th className="px-4 py-2.5 font-semibold">Data diode alone</th>
                  <th className="px-4 py-2.5 font-semibold">PAM gateway alone</th>
                  <th className="rounded-t-lg bg-dutchOrange px-4 py-2.5 font-semibold text-white">
                    Both together (Airlock + OneWay)
                  </th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.criterion} className="border-b border-hairline">
                    <td className="py-2.5 pr-4 font-semibold text-primary">{row.criterion}</td>
                    <td className="px-4 py-2.5 text-secondary">
                      <span
                        className={`mr-2 inline-block size-2 rounded-full ${
                          row.diodeOnly.met ? "bg-dutchOrange" : "border border-white/25"
                        }`}
                      />
                      {row.diodeOnly.label}
                    </td>
                    <td className="px-4 py-2.5 text-secondary">
                      <span
                        className={`mr-2 inline-block size-2 rounded-full ${
                          row.pamOnly.met ? "bg-dutchOrange" : "border border-white/25"
                        }`}
                      />
                      {row.pamOnly.label}
                    </td>
                    <td className="bg-[var(--al-accent-soft)] px-4 py-2.5 font-semibold text-primary">
                      <span className="mr-2 inline-block size-2 rounded-full bg-dutchOrange" />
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
