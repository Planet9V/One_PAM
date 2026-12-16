"use client";

import React from "react";
import { CheckCircle2, Eye, Layers, ShieldAlert, SlidersHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { UxVisualComparator } from "@/components/airlock/UxVisualComparator";

interface UxPlatformScore {
  name: string;
  archetype: string;
  highlight?: boolean;
  scores: [number, number, number, number, number, number, number, number];
  total: number;
  strengths: string;
  friction: string;
}

const UX_DIMENSIONS = [
  "Plumbing Hidden",
  "Live Activity & Alerts",
  "Visual ITIL Studio",
  "OT Soft-Freeze",
  "Single-PIN Bundle",
  "Ticket & Audit Link",
  "Multi-View Explorer",
  "Visual Polish",
] as const;

const UX_PLATFORMS: readonly UxPlatformScore[] = [
  {
    name: "Eigenia Airlock (v2.8)",
    archetype: "Operations Glass + Visual ITIL OT PAM (MPL-2.0)",
    highlight: true,
    scores: [5, 5, 5, 5, 5, 5, 5, 5],
    total: 40,
    strengths:
      "Plain-English plant posture, Draw.io 8-stage ITIL Studio + Watch Live, single-PIN multi-asset vendor switcher, Soft-Freeze live pause, and 5-view Kanban/Cards/List explorer.",
    friction: "Zero vault/CPM jargon on operator glass; all crypto/vault mechanics tucked cleanly into /admin.",
  },
  {
    name: "Claroty xDome (SRA)",
    archetype: "OT Remote Access (Proprietary Cloud SaaS)",
    scores: [4, 4, 2, 3, 4, 3, 3, 4],
    total: 27,
    strengths:
      "Clean single-row top bar and split Active Sessions + My Access Requests home layout with live countdown pills.",
    friction:
      "Cryptic asset codes & raw IPs, flat Immediate/Scheduled requests (no visual ITIL process builder), no live command ticker or OT Soft-Freeze.",
  },
  {
    name: "Teleport",
    archetype: "Cloud-Native / DevOps Access",
    scores: [2, 3, 2, 2, 3, 3, 4, 5],
    total: 24,
    strengths:
      "Crisp SaaS typography, calm whitespace, compact dropdown filter chips, and predicate search bar.",
    friction:
      "Pure SRE/Kubernetes vocabulary (Systemd Unit Updater, Join Tokens, Trusted Root Clusters); no OT Layer-7 protocols, Soft-Freeze, or visual ITIL builder.",
  },
  {
    name: "JumpServer v4",
    archetype: "Open-Source IT PAM",
    scores: [2, 3, 2, 2, 3, 3, 3, 3],
    total: 21,
    strengths:
      "Broad protocol coverage, global Command-K search, org switcher, and account hygiene charts.",
    friction:
      "Home dashboard centers on IT password-rotation analytics rather than live plant supervision; visible chart legend overlap and label truncation.",
  },
  {
    name: "BeyondTrust PRA",
    archetype: "Remote Support & Jump Console",
    scores: [2, 3, 2, 3, 3, 3, 2, 2],
    total: 20,
    strengths:
      "Mature interactive screen sharing, session collaboration, and embedded jump-client desktop sessions.",
    friction:
      "Desktop thick-client aesthetic (File/Help menu bar) with dense unlabelled icon toolbars requiring memorization; no visual ITIL studio.",
  },
  {
    name: "Delinea Secret Server",
    archetype: "Enterprise Password Vault",
    scores: [1, 2, 2, 1, 2, 3, 3, 3],
    total: 17,
    strengths:
      "Explicit recorded RDP/Remote Access launchers and detailed password heartbeat telemetry.",
    friction:
      "3-tier nested navigation + 9 horizontal detail tabs + 18 micro-action icons per secret; password-folder mental model exposes raw credential fields.",
  },
  {
    name: "CyberArk PVWA",
    archetype: "Legacy Enterprise Vault PAM",
    scores: [1, 2, 1, 2, 2, 3, 2, 2],
    total: 15,
    strengths:
      "Deep enterprise vault compliance maturity and large incumbent deployment footprint.",
    friction:
      "Prominent '< Back to the old look' dual-UI split, massive CPM reconciliation jargon drawer, Safe/Platform ID tables, and cryptic unlabelled status icons.",
  },
];

export function UxClarityMatrix() {
  return (
    <div className="space-y-8" data-testid="compare-ux-clarity-matrix">
      {/* Interactive Before/After Visual Split-Screen Comparator */}
      <UxVisualComparator />

      {/* Contrast Banner: Vault Plumbing vs Operations Glass */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-hairline bg-surface p-6">
          <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-amber-500">
            <ShieldAlert className="size-4" />
            Legacy Vault-Centric PAM UX
          </div>
          <h3 className="mt-2 text-lg font-semibold text-primary">
            Built for IT Vault Admins — Exposes Internal Plumbing
          </h3>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-secondary">
            <li>• Forces plant managers through Safe IDs, CPM reconciliation errors, 3-level secret folders, and 9-tab account screens.</li>
            <li>• Relies on unlabelled remote-console icon clusters or DevOps Kubernetes/Systemd terminology.</li>
            <li>• Static approval forms with no visual process canvas and no live plain-English vendor activity stream.</li>
          </ul>
        </div>

        <div className="rounded-2xl border border-dutchOrange/40 bg-[var(--al-accent-soft)] p-6">
          <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-dutchOrange">
            <Eye className="size-4" />
            Eigenia Airlock Operations Glass
          </div>
          <h3 className="mt-2 text-lg font-semibold text-primary">
            Technical Plumbing Hidden — Live Operational Truth Front &amp; Center
          </h3>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-primary">
            <li>• Instant answers in 2 seconds: who is inside the plant, which work ticket authorized them, what they are doing live, and exact time remaining.</li>
            <li>• Full-bleed Draw.io ITIL Process Studio (8 stages) with Watch Live execution, 6-gate precheck, and single-PIN multi-asset vendor switching.</li>
            <li>• Human-safe OT Soft-Freeze (`Pause Safely`) keeps live PLCs &amp; HMIs online while holding unsafe keystrokes cleanly.</li>
          </ul>
        </div>
      </div>

      {/* 8-Dimension Empirical UX Scorecard */}
      <div className="overflow-x-auto rounded-2xl border border-hairline bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-5 py-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="size-4 text-dutchOrange" />
            <h3 className="text-sm font-semibold text-primary">
              8-Dimension Operations UX &amp; Clarity Scorecard (1–5 Scale)
            </h3>
          </div>
          <Badge variant="info">Based on Direct Visual Layout Audit (v2.8)</Badge>
        </div>

        <table className="w-full min-w-[820px] text-left text-xs">
          <thead>
            <tr className="border-b border-hairline bg-subtle/60 text-[10px] uppercase tracking-wider text-muted">
              <th className="px-4 py-3 font-semibold">Platform</th>
              {UX_DIMENSIONS.map((dim) => (
                <th key={dim} className="px-2.5 py-3 text-center font-semibold">
                  {dim}
                </th>
              ))}
              <th className="px-4 py-3 text-right font-semibold">Total / 40</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {UX_PLATFORMS.map((p) => (
              <tr
                key={p.name}
                className={p.highlight ? "bg-dutchOrange/8 font-medium" : "hover:bg-subtle/40"}
              >
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    {p.highlight && <CheckCircle2 className="size-3.5 shrink-0 text-dutchOrange" />}
                    <div>
                      <div className={p.highlight ? "font-semibold text-primary" : "text-primary"}>
                        {p.name}
                      </div>
                      <div className="text-[10px] text-muted">{p.archetype}</div>
                    </div>
                  </div>
                </td>
                {p.scores.map((score, i) => (
                  <td key={UX_DIMENSIONS[i]} className="px-2.5 py-3 text-center font-mono">
                    <span
                      className={`inline-flex size-6 items-center justify-center rounded-md text-[11px] font-semibold ${
                        score === 5
                          ? "bg-emerald-500/15 text-emerald-500"
                          : score >= 4
                            ? "bg-sky-500/15 text-sky-400"
                            : score === 3
                              ? "bg-amber-500/15 text-amber-500"
                              : "bg-red-500/12 text-red-400"
                      }`}
                    >
                      {score}
                    </span>
                  </td>
                ))}
                <td className="px-4 py-3 text-right font-mono font-bold text-primary">
                  {p.total} / 40
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Per-Platform Layout Teardown Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {UX_PLATFORMS.map((p) => (
          <div
            key={p.name}
            className={`flex flex-col justify-between gap-3 rounded-2xl border p-5 ${
              p.highlight
                ? "border-dutchOrange/50 bg-dutchOrange/5"
                : "border-hairline bg-surface"
            }`}
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-primary">{p.name}</span>
                <Badge variant={p.highlight ? "success" : "default"} className="font-mono text-[10px]">
                  {p.total}/40
                </Badge>
              </div>
              <p className="text-[11px] text-muted">{p.archetype}</p>
              <div className="space-y-1.5 pt-1 text-xs leading-relaxed">
                <p className="text-secondary">
                  <strong className="text-emerald-500">Strength:</strong> {p.strengths}
                </p>
                <p className="text-secondary">
                  <strong className={p.highlight ? "text-dutchOrange" : "text-amber-500"}>
                    {p.highlight ? "Abstraction:" : "UX Friction:"}
                  </strong>{" "}
                  {p.friction}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 border-t border-hairline/70 pt-2.5 text-[10px] font-mono text-muted">
              <Layers className="size-3 text-dutchOrange" />
              <span>Audited from official live/docs console layouts</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
