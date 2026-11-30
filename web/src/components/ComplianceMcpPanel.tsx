"use client";

import React, { useState } from "react";
import { Bot, CheckCircle2, FileCheck2, ShieldAlert, Sparkles } from "lucide-react";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  useAuditVerifyQuery,
  useCdtPublicKeyQuery,
  useCopilotMutation,
  useFlushCdtMutation,
  useMcpClientsQuery,
} from "@/hooks/useAirlockQueries";
import { ComplianceFramework, exportComplianceBundle } from "@/lib/api";

export function ComplianceMcpPanel() {
  const mcpQuery = useMcpClientsQuery();
  const auditVerifyQuery = useAuditVerifyQuery();
  const cdtKeyQuery = useCdtPublicKeyQuery();
  const flushCdtMutation = useFlushCdtMutation();
  const copilotMutation = useCopilotMutation();

  const [question, setQuestion] = useState("Postgres locks blocking queries");
  const [zone, setZone] = useState("eu-prod");
  const [exportedBundle, setExportedBundle] = useState<Record<string, unknown> | null>(null);

  const runExport = async (framework: ComplianceFramework) => {
    const bundle = await exportComplianceBundle(framework);
    setExportedBundle(bundle);
  };

  return (
    <AirlockPanel
      icon={<FileCheck2 className="size-4 text-dutchOrange" />}
      title="Operator Copilot, MCP OAuth 2.1, Eigenia CDT Provenance & Compliance"
      description="Runbook RAG assistant (zero raw secrets), governed AI agents under OAuth 2.1 S256 PKCE, Ed25519 Merkle CDT provenance, and signed regulatory exports."
      badges={
        auditVerifyQuery.data && (
          <Badge variant={auditVerifyQuery.data.valid ? "success" : "danger"}>
            Audit Chain: {auditVerifyQuery.data.valid ? "Verified" : "Tamper Alert"} (
            {auditVerifyQuery.data.total_events})
          </Badge>
        )
      }
    >
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-3 rounded-md border border-hairline bg-subtle p-4 lg:col-span-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-primary">
            <Sparkles className="size-3.5 text-dutchOrange" />
            Live Operator Copilot (Read-Only RAG Runbooks)
          </div>

          <Field>
            <FieldLabel>Diagnostic Question</FieldLabel>
            <div className="flex gap-2">
              <Input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") copilotMutation.mutate({ question, zone });
                }}
              />
              <Button
                type="button"
                size="sm"
                disabled={copilotMutation.isPending}
                onClick={() => copilotMutation.mutate({ question, zone })}
              >
                Ask
              </Button>
            </div>
          </Field>

          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setZone("eu-prod");
                setQuestion("Postgres locks blocking queries");
                copilotMutation.mutate({ question: "Postgres locks blocking queries", zone: "eu-prod" });
              }}
            >
              PG18 Locks
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setZone("ot-scada");
                setQuestion("SCADA PLC telemetry heartbeat");
                copilotMutation.mutate({ question: "SCADA PLC telemetry heartbeat", zone: "ot-scada" });
              }}
            >
              OT-SCADA PLC
            </Button>
          </div>

          {copilotMutation.data && (
            <div className="flex flex-col gap-2 rounded-md border border-hairline bg-surface p-3 text-xs">
              <span className="font-semibold text-primary">
                {copilotMutation.data.runbook_title}
              </span>
              <p className="text-[11px] text-secondary">{copilotMutation.data.guidance}</p>
              <div className="flex flex-col gap-1">
                {copilotMutation.data.diagnostic_commands.map((cmd) => (
                  <code
                    key={cmd}
                    className="rounded border border-hairline bg-canvas px-2 py-1 font-mono text-[10px] text-primary"
                  >
                    {cmd}
                  </code>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3 lg:col-span-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-primary">
            <Bot className="size-3.5 text-dutchOrange" />
            MCP OAuth 2.1 AI Agent Governance (S256 PKCE)
          </div>
          <DataState isLoading={mcpQuery.isLoading} error={mcpQuery.error}>
            <div className="flex flex-col gap-2">
              {(mcpQuery.data ?? []).map((client) => (
                <div
                  key={client.client_id}
                  className="flex flex-col gap-1.5 rounded-md border border-hairline bg-subtle p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-primary">{client.name}</span>
                    <Badge variant="info">{client.agent_type}</Badge>
                  </div>
                  <div className="flex flex-wrap gap-1 font-mono text-[10px] text-muted">
                    <span>zones={client.allowed_zones.join(",")}</span>
                    <span>· PKCE=S256</span>
                  </div>
                </div>
              ))}
            </div>
          </DataState>
        </div>

        <div className="flex flex-col gap-3 rounded-md border border-hairline bg-subtle p-4 lg:col-span-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-primary">
            <ShieldAlert className="size-3.5 text-dutchOrange" />
            Compliance & Telemetry
          </div>
          {auditVerifyQuery.data && (
            <Alert variant={auditVerifyQuery.data.valid ? "info" : "destructive"}>
              <AlertDescription className="flex flex-col gap-1 font-mono text-[10px]">
                <span className="flex items-center gap-1 font-sans text-xs font-semibold">
                  <CheckCircle2 className="size-3.5 text-success" />
                  Chain Verified: {String(auditVerifyQuery.data.valid)}
                </span>
                <span className="truncate">head={auditVerifyQuery.data.head_hash}</span>
              </AlertDescription>
            </Alert>
          )}
          <div className="flex flex-wrap gap-1.5">
            {(["NERC_CIP", "IEC62443", "AWIA_EPA", "NIS2", "ISO27001", "SOC2"] as const).map((fw) => (
              <Button
                key={fw}
                type="button"
                size="sm"
                variant="outline"
                onClick={() => runExport(fw)}
              >
                {fw}
              </Button>
            ))}
          </div>
          {exportedBundle && (
            <div className="rounded border border-hairline bg-surface p-2.5 font-mono text-[10px] text-secondary">
              <div>framework={String(exportedBundle.framework)}</div>
              {Array.isArray(exportedBundle.control_coverage) && (
                <div>controls={exportedBundle.control_coverage.length}</div>
              )}
              <div className="truncate">sig={String(exportedBundle.bundle_hmac_sha256)}</div>
            </div>
          )}
          <div className="mt-1 flex flex-col gap-1.5 border-t border-hairline pt-2.5 text-[10px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-primary">Eigenia CDT Provenance</span>
              <Badge variant={cdtKeyQuery.data?.enabled ? "success" : "info"}>
                {cdtKeyQuery.data?.algorithm ?? "Ed25519"}
              </Badge>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={flushCdtMutation.isPending}
              onClick={() => flushCdtMutation.mutate()}
            >
              {flushCdtMutation.isPending ? "Signing Batch..." : "Flush Signed Merkle Batch"}
            </Button>
            {flushCdtMutation.data?.batch && (
              <div className="rounded border border-hairline bg-surface p-2 font-mono text-[10px] text-secondary">
                <div className="truncate">merkle={flushCdtMutation.data.batch.merkle_root}</div>
                <div>events={flushCdtMutation.data.batch.event_count}</div>
              </div>
            )}
          </div>
        </div>
      </div>
    </AirlockPanel>
  );
}
