"use client";

import React, { useMemo, useState } from "react";
import { ArrowRight, Calculator, LockOpen, ShieldCheck, TrendingDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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

  const innerContent = (
    <>
      <div className={isPaper ? "flex flex-col gap-2 border-b border-[#ece7de] pb-5" : "flex flex-col gap-1.5 border-b border-hairline pb-4"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {isPaper ? (
            <>
              <span className="inline-flex items-center rounded-full border border-[#fecaca] bg-[#fef2f2] px-3 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#b91c1c]">
                FEB 11, 2026 MARKET SHIFT · PANW + CYBERARK ($25B)
              </span>
              <span className="inline-flex items-center rounded-full border border-[#fed7aa] bg-[#fff7ed] px-3 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#c64405]">
                MPL-2.0 · 100% OPEN CODE
              </span>
            </>
          ) : (
            <>
              <Badge variant="danger">FEB 11, 2026 MARKET SHIFT · PANW + CYBERARK ($25B)</Badge>
              <Badge variant="accent">MPL-2.0 · 100% OPEN CODE</Badge>
            </>
          )}
        </div>
        <h3
          className={`flex items-center gap-2 pt-1 ${
            isPaper ? "font-serif text-2xl font-normal text-[#141210] sm:text-3xl" : "text-lg font-semibold tracking-tight text-primary"
          }`}
        >
          <Calculator className={`size-5 ${isPaper ? "text-[#c64405]" : "text-dutchOrange"}`} />
          Escape the $25B Legacy PAM Consolidation Tax — 5-Year Calculator
        </h3>
        <p className={`text-xs leading-relaxed ${isPaper ? "text-[#524d47]" : "text-secondary"}`}>
          Palo Alto Networks closed its $25B acquisition of CyberArk in February 2026. Megacaps buy
          to push multi-product ELAs, forced cloud lock-in, and 7–12% annual uplifts. Model your
          exact 5-year savings against transparent MPL-2.0 sovereignty below.
        </p>
      </div>

      <CardContent className="grid gap-6 px-0 pb-0 pt-5 lg:grid-cols-12">
        {/* Controls */}
        <div className="space-y-4 lg:col-span-5">
          <Field>
            <FieldLabel
              htmlFor="calc-vendor"
              className={isPaper ? "text-[#141210]" : undefined}
            >
              Current / Quoted Legacy PAM Vendor
            </FieldLabel>
            <select
              id="calc-vendor"
              value={vendorId}
              onChange={(e) => setVendorId(e.target.value as IncumbentVendorId)}
              className={
                isPaper
                  ? "h-9 w-full rounded-md border border-[#d8d1c6] bg-[#faf8f5] px-3 text-xs text-[#141210]"
                  : "h-9 w-full rounded-md border border-hairline bg-canvas px-3 text-xs text-primary"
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
              className={isPaper ? "text-[#141210]" : undefined}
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
                className="flex-1 accent-dutchOrange"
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
                    ? "w-20 border-[#d8d1c6] bg-[#faf8f5] font-mono text-[#141210]"
                    : "w-20 font-mono"
                }
              />
            </div>
          </Field>

          <Field>
            <FieldLabel
              htmlFor="calc-assets"
              className={isPaper ? "text-[#141210]" : undefined}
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
                className="flex-1 accent-dutchOrange"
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
                    ? "w-20 border-[#d8d1c6] bg-[#faf8f5] font-mono text-[#141210]"
                    : "w-20 font-mono"
                }
              />
            </div>
          </Field>

          <div
            className={
              isPaper
                ? "rounded border border-[#e4ddd2] bg-[#faf8f5] p-3 text-xs"
                : "rounded border border-hairline bg-subtle p-3 text-xs"
            }
          >
            <p className={isPaper ? "font-semibold text-[#141210]" : "font-semibold text-primary"}>
              Why {calc.vendor.label} Inflates ({calc.vendor.annualUpliftPct}/yr uplift):
            </p>
            <p className={isPaper ? "mt-1 text-[#524d47]" : "mt-1 text-muted"}>
              {calc.vendor.lockInDriver}
            </p>
          </div>
        </div>

        {/* Comparison Results */}
        <div
          className={
            isPaper
              ? "flex flex-col justify-between gap-4 rounded-lg border border-[#e4ddd2] bg-[#faf8f5] p-4 lg:col-span-7"
              : "flex flex-col justify-between gap-4 rounded-lg border border-hairline bg-canvas p-4 lg:col-span-7"
          }
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <div
              className={
                isPaper
                  ? "rounded border border-[#e4ddd2] bg-white p-3"
                  : "rounded border border-hairline bg-surface p-3"
              }
            >
              <span className={isPaper ? "text-[11px] text-[#524d47]" : "text-[11px] text-muted"}>
                5-Yr Capital Freed
              </span>
              <p
                className={
                  isPaper
                    ? "mt-1 font-mono text-xl font-bold text-[#c64405]"
                    : "mt-1 font-mono text-xl font-bold text-dutchOrange"
                }
              >
                {formatUsd(calc.fiveYearSavingsUsd)}
              </p>
              <span className={isPaper ? "text-[11px] text-[#177245]" : "text-[11px] text-emerald-500"}>
                -{calc.savingsPct}% vs incumbent
              </span>
            </div>
            <div
              className={
                isPaper
                  ? "rounded border border-[#e4ddd2] bg-white p-3"
                  : "rounded border border-hairline bg-surface p-3"
              }
            >
              <span className={isPaper ? "text-[11px] text-[#524d47]" : "text-[11px] text-muted"}>
                Cost Multiplier (Complexity)
              </span>
              <p
                className={
                  isPaper
                    ? "mt-1 font-mono text-lg font-bold text-[#141210]"
                    : "mt-1 font-mono text-lg font-bold text-primary"
                }
              >
                {calc.incumbentIdiotIndex}x → {calc.airlockIdiotIndex}x
              </p>
              <span className={isPaper ? "text-[11px] text-[#524d47]" : "text-[11px] text-muted"}>
                vs. {formatUsd(calc.commodityFloorUsd)} commodity baseline
              </span>
            </div>
            <div
              className={
                isPaper
                  ? "rounded border border-[#e4ddd2] bg-white p-3"
                  : "rounded border border-hairline bg-surface p-3"
              }
            >
              <span className={isPaper ? "text-[11px] text-[#524d47]" : "text-[11px] text-muted"}>
                Onboarding Speed
              </span>
              <p
                className={
                  isPaper
                    ? "mt-1 font-mono text-lg font-bold text-[#141210]"
                    : "mt-1 font-mono text-lg font-bold text-primary"
                }
              >
                90 sec
              </p>
              <span className={isPaper ? "text-[11px] text-[#524d47]" : "text-[11px] text-muted"}>
                Right-Click AI + 6-Gate Proof
              </span>
            </div>
          </div>

          {/* Side-by-side Cost Bars */}
          <div className="space-y-3 text-xs">
            <div>
              <div className="mb-1 flex justify-between font-medium">
                <span className={isPaper ? "text-[#524d47]" : "text-secondary"}>
                  {calc.vendor.label} (5-Yr Loaded TCO)
                </span>
                <span className={isPaper ? "font-mono font-bold text-[#b91c1c]" : "font-mono font-bold text-danger"}>
                  {formatUsd(calc.incumbentFiveYearUsd)}
                </span>
              </div>
              <div
                className={
                  isPaper
                    ? "h-3 w-full overflow-hidden rounded bg-[#e4ddd2]"
                    : "h-3 w-full overflow-hidden rounded bg-subtle"
                }
              >
                <div className={isPaper ? "h-full w-full rounded bg-[#dc2626]" : "h-full w-full rounded bg-danger/80"} />
              </div>
            </div>

            <div>
              <div className="mb-1 flex justify-between font-medium">
                <span className={isPaper ? "flex items-center gap-1.5 text-[#141210]" : "flex items-center gap-1.5 text-primary"}>
                  <ShieldCheck className={isPaper ? "size-3.5 text-[#c64405]" : "size-3.5 text-dutchOrange"} />
                  Eigenia Airlock v2.6 (Partner SLA + 0.10 FTE)
                </span>
                <span className={isPaper ? "font-mono font-bold text-[#177245]" : "font-mono font-bold text-emerald-500"}>
                  {formatUsd(calc.airlockFiveYearUsd)}
                </span>
              </div>
              <div
                className={
                  isPaper
                    ? "h-3 w-full overflow-hidden rounded bg-[#e4ddd2]"
                    : "h-3 w-full overflow-hidden rounded bg-subtle"
                }
              >
                <div
                  style={{ width: `${airlockWidthPct}%` }}
                  className={isPaper ? "h-full rounded bg-[#c64405]" : "h-full rounded bg-dutchOrange"}
                />
              </div>
            </div>
          </div>

          <div
            className={
              isPaper
                ? "flex flex-wrap items-center justify-between gap-2 border-t border-[#e4ddd2] pt-3 text-xs"
                : "flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3 text-xs"
            }
          >
            <div className={isPaper ? "flex items-center gap-2 text-[#524d47]" : "flex items-center gap-2 text-muted"}>
              <LockOpen className={isPaper ? "size-3.5 text-[#c64405]" : "size-3.5 text-dutchOrange"} />
              <span>Full MPL-2.0 code · CycloneDX SBOM · Proactive AI dependency updates</span>
            </div>
            {onAttachToPilot && (
              <Button type="button" size="sm" onClick={handleAttach}>
                <TrendingDown className="size-3.5" data-icon="inline-start" />
                Attach Savings to 30-Day Shadow Pilot
                <ArrowRight className="size-3.5" data-icon="inline-end" />
              </Button>
            )}
          </div>
        </div>
      </CardContent>
    </>
  );

  if (isPaper) {
    return (
      <div className="rounded-2xl border border-[#e4ddd2] bg-white p-6 text-[#181614] shadow-[0_10px_30px_-10px_rgba(24,24,27,0.06)] sm:p-8">
        {innerContent}
      </div>
    );
  }

  return <Card className="border-2 border-dutchOrange/40 bg-surface">{innerContent}</Card>;
}
