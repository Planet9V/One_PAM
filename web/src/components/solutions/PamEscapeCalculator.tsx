"use client";

import React, { useMemo, useState } from "react";
import { ArrowRight, Calculator, LockOpen, ShieldCheck, TrendingDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  calculatePamEscape,
  INCUMBENT_PROFILES,
  type IncumbentVendorId,
  type PamEscapeCalculation,
} from "@/components/solutions/pamEscapeModel";

function formatUsd(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
}

interface PamEscapeCalculatorProps {
  onAttachToPilot?: (summaryText: string, calc: PamEscapeCalculation) => void;
  surface?: "dark" | "paper";
}

/**
 * Interactive 5-year TCO escape calculator comparing Eigenia Airlock MPL-2.0 service
 * economics against PANW-CyberArk, BeyondTrust, Teleport, and Delinea ELAs.
 */
export function PamEscapeCalculator({
  onAttachToPilot,
  surface = "dark",
}: PamEscapeCalculatorProps) {
  const isPaper = surface === "paper";
  const [vendorId, setVendorId] = useState<IncumbentVendorId>("cyberark_panw");
  const [operators, setOperators] = useState(50);
  const [assets, setAssets] = useState(250);

  const calc = useMemo(
    () => calculatePamEscape(vendorId, operators, assets),
    [vendorId, operators, assets]
  );

  const airlockWidthPct = Math.max(
    14,
    Math.min(100, Math.round((calc.airlockFiveYearUsd / calc.incumbentFiveYearUsd) * 100))
  );

  function handleAttach() {
    if (!onAttachToPilot) return;
    const summary =
      `Replacing ${calc.vendor.label} (${calc.operators} operators, ${calc.assets} assets): ` +
      `projected 5-yr savings ${formatUsd(calc.fiveYearSavingsUsd)} (${calc.savingsPct}% cut, ` +
      `Cost Multiplier ${calc.incumbentIdiotIndex}x -> ${calc.airlockIdiotIndex}x). Requesting 30-day Shadow Pilot.`;
    onAttachToPilot(summary, calc);
  }

  return (
    <div
      className={
        isPaper
          ? "rounded-2xl border border-zinc-200 bg-white p-6 text-zinc-900 shadow-sm sm:p-8"
          : "rounded-2xl border border-white/[0.08] bg-[#11141A] p-6 text-[#F4F5F7] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.6)] sm:p-8"
      }
    >
      <div
        className={
          isPaper
            ? "flex flex-col gap-2 border-b border-zinc-200 pb-5"
            : "flex flex-col gap-2 border-b border-white/[0.08] pb-5"
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={
              isPaper
                ? "inline-flex items-center rounded-full border border-red-200 bg-red-50 px-3 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-red-700"
                : "inline-flex items-center rounded-full border border-red-500/30 bg-red-500/10 px-3 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-red-400"
            }
          >
            FEB 11, 2026 MARKET SHIFT · PANW + CYBERARK ($25B)
          </span>
          <span
            className={
              isPaper
                ? "inline-flex items-center rounded-full border border-orange-200 bg-orange-50 px-3 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#C64405]"
                : "inline-flex items-center rounded-full border border-[#F06418]/35 bg-[#E05A10]/15 px-3 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#F06418]"
            }
          >
            MPL-2.0 · 100% OPEN CODE
          </span>
        </div>
        <h3
          className={`flex items-center gap-2.5 pt-1 font-display text-2xl font-bold tracking-[-0.02em] sm:text-3xl ${
            isPaper ? "text-zinc-900" : "text-[#F4F5F7]"
          }`}
        >
          <Calculator className="size-5 shrink-0 text-[#F06418]" />
          Escape the $25B Legacy PAM Consolidation Tax — 5-Year Calculator
        </h3>
        <p className={`text-xs leading-relaxed ${isPaper ? "text-zinc-600" : "text-[#A1A7B3]"}`}>
          Palo Alto Networks closed its $25B acquisition of CyberArk in February 2026. Megacaps buy
          to push multi-product ELAs, forced cloud lock-in, and 7–12% annual uplifts. Model your
          exact 5-year savings against transparent MPL-2.0 sovereignty below.
        </p>
      </div>

      <div className="grid min-w-0 gap-6 pt-6 lg:grid-cols-12">
        {/* Controls */}
        <div className="min-w-0 space-y-4 lg:col-span-5">
          <Field>
            <FieldLabel
              htmlFor="calc-vendor"
              className={isPaper ? "text-zinc-900" : "text-[#E5E7EB]"}
            >
              Current / Quoted Legacy PAM Vendor
            </FieldLabel>
            <select
              id="calc-vendor"
              value={vendorId}
              onChange={(e) => setVendorId(e.target.value as IncumbentVendorId)}
              className={
                isPaper
                  ? "h-10 w-full min-w-0 rounded-lg border border-zinc-300 bg-white px-3 text-xs text-zinc-900 cursor-pointer"
                  : "h-10 w-full min-w-0 rounded-lg border border-white/[0.12] bg-[#0A0C10] px-3 text-xs text-[#F4F5F7] focus:border-[#F06418] cursor-pointer"
              }
            >
              {Object.values(INCUMBENT_PROFILES).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>

          <Field>
            <FieldLabel
              htmlFor="calc-operators"
              className={isPaper ? "text-zinc-900" : "text-[#E5E7EB]"}
            >
              Privileged Engineers &amp; Vendors ({calc.operators})
            </FieldLabel>
            <div className="flex items-center gap-3">
              <input
                type="range"
                aria-label="Privileged Engineers and Vendors slider"
                min={10}
                max={250}
                step={5}
                value={operators}
                onChange={(e) => setOperators(Number(e.target.value))}
                className="min-w-0 flex-1 accent-[#F06418] cursor-pointer"
              />
              <Input
                id="calc-operators"
                type="number"
                min={10}
                max={500}
                value={operators}
                onChange={(e) => setOperators(Number(e.target.value) || 10)}
                className={
                  isPaper
                    ? "w-20 border-zinc-300 bg-white font-mono text-zinc-900"
                    : "w-20 border-white/[0.12] bg-[#0A0C10] font-mono text-[#F4F5F7] focus:border-[#F06418]"
                }
              />
            </div>
          </Field>

          <Field>
            <FieldLabel
              htmlFor="calc-assets"
              className={isPaper ? "text-zinc-900" : "text-[#E5E7EB]"}
            >
              Critical OT / IT Assets ({calc.assets})
            </FieldLabel>
            <div className="flex items-center gap-3">
              <input
                type="range"
                aria-label="Critical OT and IT Assets slider"
                min={25}
                max={1000}
                step={25}
                value={assets}
                onChange={(e) => setAssets(Number(e.target.value))}
                className="min-w-0 flex-1 accent-[#F06418] cursor-pointer"
              />
              <Input
                id="calc-assets"
                type="number"
                min={25}
                max={2000}
                value={assets}
                onChange={(e) => setAssets(Number(e.target.value) || 25)}
                className={
                  isPaper
                    ? "w-20 border-zinc-300 bg-white font-mono text-zinc-900"
                    : "w-20 border-white/[0.12] bg-[#0A0C10] font-mono text-[#F4F5F7] focus:border-[#F06418]"
                }
              />
            </div>
          </Field>

          <div
            className={
              isPaper
                ? "rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 text-xs"
                : "rounded-xl border border-white/[0.08] bg-[#0A0C10] p-3.5 text-xs"
            }
          >
            <p className={isPaper ? "font-semibold text-zinc-900" : "font-semibold text-[#F4F5F7]"}>
              Why {calc.vendor.label} Inflates ({calc.vendor.annualUpliftPct}/yr uplift):
            </p>
            <p className={isPaper ? "mt-1 text-zinc-600" : "mt-1 text-[#A1A7B3]"}>
              {calc.vendor.lockInDriver}
            </p>
          </div>
        </div>

        {/* Comparison Results */}
        <div
          className={
            isPaper
              ? "flex min-w-0 flex-col justify-between gap-4 rounded-xl border border-zinc-200 bg-zinc-50 p-5 lg:col-span-7"
              : "flex min-w-0 flex-col justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#0A0C10] p-5 lg:col-span-7"
          }
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <div
              className={
                isPaper
                  ? "rounded-xl border border-zinc-200 bg-white p-3.5"
                  : "rounded-xl border border-white/[0.08] bg-[#11141A] p-3.5"
              }
            >
              <span className={isPaper ? "text-[11px] text-zinc-600" : "text-[11px] text-[#A1A7B3]"}>
                5-Yr Capital Freed
              </span>
              <p className="mt-1 font-mono text-xl font-bold text-[#F06418]">
                {formatUsd(calc.fiveYearSavingsUsd)}
              </p>
              <span className={isPaper ? "text-[11px] text-emerald-700" : "text-[11px] text-emerald-400"}>
                -{calc.savingsPct}% vs incumbent
              </span>
            </div>
            <div
              className={
                isPaper
                  ? "rounded-xl border border-zinc-200 bg-white p-3.5"
                  : "rounded-xl border border-white/[0.08] bg-[#11141A] p-3.5"
              }
            >
              <span className={isPaper ? "text-[11px] text-zinc-600" : "text-[11px] text-[#A1A7B3]"}>
                Cost Multiplier (Complexity)
              </span>
              <p
                className={
                  isPaper
                    ? "mt-1 font-mono text-lg font-bold text-zinc-900"
                    : "mt-1 font-mono text-lg font-bold text-[#F4F5F7]"
                }
              >
                {calc.incumbentIdiotIndex}x → {calc.airlockIdiotIndex}x
              </p>
              <span className={isPaper ? "text-[11px] text-zinc-500" : "text-[11px] text-[#737A87]"}>
                vs. {formatUsd(calc.commodityFloorUsd)} commodity baseline
              </span>
            </div>
            <div
              className={
                isPaper
                  ? "rounded-xl border border-zinc-200 bg-white p-3.5"
                  : "rounded-xl border border-white/[0.08] bg-[#11141A] p-3.5"
              }
            >
              <span className={isPaper ? "text-[11px] text-zinc-600" : "text-[11px] text-[#A1A7B3]"}>
                Onboarding Speed
              </span>
              <p
                className={
                  isPaper
                    ? "mt-1 font-mono text-lg font-bold text-zinc-900"
                    : "mt-1 font-mono text-lg font-bold text-[#F4F5F7]"
                }
              >
                90 sec
              </p>
              <span className={isPaper ? "text-[11px] text-zinc-500" : "text-[11px] text-[#737A87]"}>
                Right-Click AI + 6-Gate Proof
              </span>
            </div>
          </div>

          {/* Side-by-side Cost Bars */}
          <div className="space-y-3 text-xs">
            <div>
              <div className="mb-1 flex justify-between font-medium">
                <span className={isPaper ? "text-zinc-600" : "text-[#A1A7B3]"}>
                  {calc.vendor.label} (5-Yr Loaded TCO)
                </span>
                <span className={isPaper ? "font-mono font-bold text-red-700" : "font-mono font-bold text-red-400"}>
                  {formatUsd(calc.incumbentFiveYearUsd)}
                </span>
              </div>
              <div
                className={
                  isPaper
                    ? "h-3 w-full overflow-hidden rounded bg-zinc-200"
                    : "h-3 w-full overflow-hidden rounded bg-white/[0.08]"
                }
              >
                <div className={isPaper ? "h-full w-full rounded bg-red-600" : "h-full w-full rounded bg-red-500"} />
              </div>
            </div>

            <div>
              <div className="mb-1 flex justify-between font-medium">
                <span className={isPaper ? "flex items-center gap-1.5 text-zinc-900" : "flex items-center gap-1.5 text-[#F4F5F7]"}>
                  <ShieldCheck className="size-3.5 text-[#F06418]" />
                  Eigenia Airlock v2.6 (Partner SLA + 0.10 FTE)
                </span>
                <span className={isPaper ? "font-mono font-bold text-emerald-700" : "font-mono font-bold text-emerald-400"}>
                  {formatUsd(calc.airlockFiveYearUsd)}
                </span>
              </div>
              <div
                className={
                  isPaper
                    ? "h-3 w-full overflow-hidden rounded bg-zinc-200"
                    : "h-3 w-full overflow-hidden rounded bg-white/[0.08]"
                }
              >
                <div
                  style={{ width: `${airlockWidthPct}%` }}
                  className="h-full rounded bg-[#F06418]"
                />
              </div>
            </div>
          </div>

          <div
            className={
              isPaper
                ? "flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-3 text-xs"
                : "flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3 text-xs"
            }
          >
            <div className={isPaper ? "flex items-center gap-2 text-zinc-600" : "flex items-center gap-2 text-[#A1A7B3]"}>
              <LockOpen className="size-3.5 text-[#F06418]" />
              <span>Full MPL-2.0 code · CycloneDX SBOM · Proactive AI dependency updates</span>
            </div>
            {onAttachToPilot && (
              <Button
                type="button"
                size="sm"
                onClick={handleAttach}
                className="rounded-full bg-[#E05A10] px-5 font-semibold text-white hover:bg-[#F06418] cursor-pointer"
              >
                <TrendingDown className="size-3.5" data-icon="inline-start" />
                Attach Savings to 30-Day Shadow Pilot
                <ArrowRight className="size-3.5" data-icon="inline-end" />
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
