"use client";

import React, { useState } from "react";
import { AirlockTerminal } from "@/components/shared/AirlockTerminal";
import { Key, RefreshCw, Server, Terminal } from "lucide-react";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { useLanguage } from "@/context/LanguageContext";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useAssetsQuery,
  useAssetTreeQuery,
  useConsumeSingleUseMutation,
  useDrainRotationsMutation,
  useIssueSingleUseMutation,
  useRotationJobsQuery,
  useVaultAccountsQuery,
} from "@/hooks/useAirlockQueries";
import type { SingleUseMode } from "@/lib/api";

export function WorkspacePanel() {
  const { t } = useLanguage();
  const treeQuery = useAssetTreeQuery();
  const assetsQuery = useAssetsQuery();
  const accountsQuery = useVaultAccountsQuery();
  const rotationsQuery = useRotationJobsQuery();
  const drainRotations = useDrainRotationsMutation();
  const issueSingleUse = useIssueSingleUseMutation();
  const consumeSingleUse = useConsumeSingleUseMutation();

  const [mode, setMode] = useState<SingleUseMode>("connection_token");
  const [selectedAssetId, setSelectedAssetId] = useState("ast:pg-core");
  const [liveSessionId, setLiveSessionId] = useState<string | null>(null);

  const accounts = accountsQuery.data ?? [];
  const pendingRotations = accounts.filter((a) => a.rotation_pending).length;
  const recentJobs = rotationsQuery.data ?? [];
  const matchingAccount =
    accounts.find((a) => a.asset_id === selectedAssetId) ?? accounts[0];

  const handleIssue = () => {
    if (!matchingAccount) return;
    issueSingleUse.mutate({
      username: "marco",
      asset_id: matchingAccount.asset_id,
      account_id: matchingAccount.id,
      protocol: matchingAccount.asset_id === "ast:scada-hmi" ? "RDP (guacd)" : "SSH/SFTP",
      mode,
    });
  };

  return (
    <AirlockPanel
      icon={<Terminal className="size-4 text-dutchOrange" />}
      title="Protected ltree Assets, Vault & 4 Single-Use Access Modes"
      description="Single-tenant PostgreSQL ltree zones connected to KoKo SSH/RDP/DB gateway with AES-256-GCM envelope credentials and atomic 1-use tokens."
      badges={<Badge variant="success">4 Single-Use Modes · AES-256-GCM</Badge>}
    >
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-3 lg:col-span-6">
          <div className="flex flex-wrap gap-1.5">
            {(treeQuery.data ?? []).map((node) => (
              <Badge key={node.id} variant="default">
                {node.path}
              </Badge>
            ))}
          </div>

          <DataState
            isLoading={assetsQuery.isLoading}
            error={assetsQuery.error}
            onRetry={() => assetsQuery.refetch()}
          >
            <div className="grid gap-2.5 sm:grid-cols-2">
              {(assetsQuery.data ?? []).map((asset) => (
                <div
                  key={asset.id}
                  onClick={() => setSelectedAssetId(asset.id)}
                  className={`flex cursor-pointer flex-col gap-1.5 rounded-md border p-3 text-xs transition-colors ${
                    selectedAssetId === asset.id
                      ? "border-dutchOrange bg-surface ring-1 ring-dutchOrange/60"
                      : "border-hairline bg-subtle hover:border-dutchOrange/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-semibold text-primary">
                      <Server className="size-3.5 text-dutchOrange" />
                      {asset.name}
                    </span>
                    <Badge variant="info">{asset.zone}</Badge>
                  </div>
                  <p className="font-mono text-[10px] text-muted">{asset.address}</p>
                  <div className="flex flex-wrap gap-1">
                    {asset.protocols.map((p) => (
                      <Badge key={p} variant="default">
                        {p}
                      </Badge>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </DataState>
        </div>

        <div className="flex flex-col gap-3 rounded-md border border-hairline bg-subtle p-4 lg:col-span-6">
          <div className="flex items-center gap-2 text-xs font-semibold text-primary">
            <Key className="size-3.5 text-dutchOrange" />
            Single-Use Credential & Ephemeral Session Broker
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <Field className="min-w-[200px] flex-1">
              <FieldLabel>Single-Use Mechanism</FieldLabel>
              <Select value={mode} onValueChange={(val) => setMode(val as SingleUseMode)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="connection_token">1. Single-Use Token (JMS-...)</SelectItem>
                  <SelectItem value="break_glass_rotate">2. Break-Glass Auto-Rotate</SelectItem>
                  <SelectItem value="ephemeral_ssh_ca">3. Ephemeral SSH CA Cert</SelectItem>
                  <SelectItem value="guest_share_link">4. Audited Vendor Share</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Button
              type="button"
              size="sm"
              disabled={issueSingleUse.isPending || !matchingAccount}
              onClick={handleIssue}
            >
              Issue 1-Use Access
            </Button>
          </div>

          {issueSingleUse.data && (
            <div className="flex flex-col gap-2 rounded-md border border-hairline bg-surface p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-primary">
                  {issueSingleUse.data.one_time_ssh_password}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={consumeSingleUse.isPending}
                  onClick={() => consumeSingleUse.mutate(issueSingleUse.data!.token_id)}
                >
                  Test Atomic Consume
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    setLiveSessionId(`ws-${Date.now().toString(36)}`)
                  }
                >
                  <Terminal className="size-3.5" data-icon="inline-start" />
                  {t("launchTerminal")}
                </Button>
              </div>
              {issueSingleUse.data.ephemeral_cert && (
                <p className="truncate font-mono text-[10px] text-success">
                  {String(issueSingleUse.data.ephemeral_cert.certificate)}
                </p>
              )}
              {consumeSingleUse.data && (
                <Alert variant="info">
                  <AlertDescription>
                    Consumed once for {String(consumeSingleUse.data.account_id)} — second attempt is
                    atomically rejected (HTTP 410).
                  </AlertDescription>
                </Alert>
              )}
              {consumeSingleUse.error && (
                <Alert variant="destructive">
                  <AlertDescription>
                    {consumeSingleUse.error instanceof Error
                      ? consumeSingleUse.error.message
                      : "Token replay rejected"}
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-hairline bg-subtle p-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant={pendingRotations > 0 ? "warning" : "success"}>
            {t("pendingRotations")}: {pendingRotations}
          </Badge>
          <span className="text-muted">
            {t("completedJobs")}: {recentJobs.length}
          </span>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={drainRotations.isPending}
          onClick={() => drainRotations.mutate()}
        >
          <RefreshCw
            className={`size-3.5 ${drainRotations.isPending ? "animate-spin" : ""}`}
            data-icon="inline-start"
          />
          {drainRotations.isPending ? t("rotatingBtn") : t("drainRotations")}
        </Button>
      </div>

      {liveSessionId ? (
        <div className="mt-4">
          <AirlockTerminal
            mode="live"
            sessionId={liveSessionId}
            zone={
              (assetsQuery.data || []).find((a) => a.id === selectedAssetId)?.zone ?? "eu-prod"
            }
            assetId={selectedAssetId}
            onClose={() => setLiveSessionId(null)}
          />
        </div>
      ) : (
        <div className="mt-4 flex items-center justify-between rounded-md border border-hairline bg-subtle p-3">
          <span className="text-xs text-secondary">
            Active-Sentinel WebSocket Sandbox ({selectedAssetId})
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setLiveSessionId(`ws-${Date.now().toString(36)}`)}
          >
            <Terminal className="size-3.5" data-icon="inline-start" />
            {t("launchTerminal")}
          </Button>
        </div>
      )}
    </AirlockPanel>
  );
}
