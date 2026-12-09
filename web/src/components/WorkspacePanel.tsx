"use client";

import React, { useEffect, useState } from "react";
import { AirlockTerminal } from "@/components/shared/AirlockTerminal";
import { Key, RefreshCw, Server, Terminal } from "lucide-react";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  useAssetConnectProfileQuery,
  useAssetsQuery,
  useAssetTreeQuery,
  useConsumeSingleUseMutation,
  useDrainRotationsMutation,
  useIssueSingleUseMutation,
  useRotationJobsQuery,
} from "@/hooks/useAirlockQueries";
import type { SingleUseMode } from "@/lib/api";

function WorkspaceRotationsBar({ pendingRotations }: { pendingRotations: number }) {
  const { t } = useLanguage();
  const rotationsQuery = useRotationJobsQuery();
  const drainRotations = useDrainRotationsMutation();
  const recentJobs = rotationsQuery.data ?? [];

  return (
    <div className="mt-4 flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-hairline bg-subtle p-3">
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
      {drainRotations.error && (
        <Alert variant="destructive">
          <AlertDescription>
            {drainRotations.error instanceof Error
              ? drainRotations.error.message
              : "Failed to drain rotation jobs."}
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

export function WorkspacePanel() {
  const { t } = useLanguage();
  const { principal } = useAuth();
  const treeQuery = useAssetTreeQuery();
  const assetsQuery = useAssetsQuery();
  const issueSingleUse = useIssueSingleUseMutation();
  const consumeSingleUse = useConsumeSingleUseMutation();

  const [mode, setMode] = useState<SingleUseMode>("connection_token");
  const [selectedAssetId, setSelectedAssetId] = useState("ast:pg-core");
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [liveSessionId, setLiveSessionId] = useState<string | null>(null);

  const assets = assetsQuery.data ?? [];
  useEffect(() => {
    if (assets.length > 0 && !assets.some((a) => a.id === selectedAssetId)) {
      setSelectedAssetId(assets[0].id);
    }
  }, [assets, selectedAssetId]);

  const connectProfileQuery = useAssetConnectProfileQuery(selectedAssetId);
  const profile = connectProfileQuery.data;
  const accounts = profile?.accounts ?? [];
  const matchingAccount =
    accounts.find((a) => a.id === selectedAccountId) ?? accounts[0] ?? null;
  const pendingRotations = accounts.filter((a) => a.rotation_pending).length;

  const canManageVault =
    !principal?.authenticated ||
    principal.role === "SystemAdmin" ||
    Boolean(principal.permissions?.includes("*")) ||
    Boolean(principal.permissions?.includes("vault:read"));

  const activeOperator = principal?.username || "admin";
  const selectedAsset = assets.find((a) => a.id === selectedAssetId);

  const handleIssue = () => {
    if (!matchingAccount) return;
    issueSingleUse.mutate({
      username: activeOperator,
      asset_id: profile?.asset_id || selectedAssetId,
      account_id: matchingAccount.id,
      protocol:
        matchingAccount.protocol ||
        profile?.protocols[0] ||
        (selectedAssetId === "ast:scada-hmi" ? "Remote Desktop" : "SSH/SFTP"),
      mode,
    });
  };

  return (
    <AirlockPanel
      icon={<Terminal className="size-4 text-dutchOrange" />}
      title="Connect to Protected Systems"
      description="Open a monitored terminal session or generate a one-time access pass without ever viewing shared passwords."
      badges={<Badge variant="success">No Standing Passwords</Badge>}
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
              {assets.map((asset) => (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => {
                    setSelectedAssetId(asset.id);
                    setSelectedAccountId("");
                  }}
                  className={`flex cursor-pointer flex-col gap-1.5 rounded-md border p-3 text-left text-xs transition-colors ${
                    selectedAssetId === asset.id
                      ? "border-dutchOrange bg-surface ring-1 ring-dutchOrange/60"
                      : "border-hairline bg-subtle hover:border-dutchOrange/40"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5 font-semibold text-primary">
                      <Server className="size-3.5 shrink-0 text-dutchOrange" />
                      <span className="truncate">{asset.name}</span>
                    </span>
                    <Badge variant="info" className="shrink-0 whitespace-nowrap">
                      {asset.zone}
                    </Badge>
                  </div>
                  <p className="font-mono text-[10px] text-muted">
                    {asset.address.includes(".railway.internal")
                      ? `Private Mesh · ${asset.id.replace(/^ast:/, "")}`
                      : asset.address}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {asset.protocols.map((p) => (
                      <Badge key={p} variant="default">
                        {p}
                      </Badge>
                    ))}
                  </div>
                </button>
              ))}
            </div>
          </DataState>
        </div>

        <div className="flex flex-col gap-3 rounded-md border border-hairline bg-subtle p-4 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-xs font-semibold text-primary">
              <Key className="size-3.5 text-dutchOrange" />
              Session Pass &amp; Web Terminal
            </span>
            <Badge variant="default">User: {activeOperator}</Badge>
          </div>

          <DataState
            isLoading={connectProfileQuery.isLoading}
            error={connectProfileQuery.error}
            onRetry={() => connectProfileQuery.refetch()}
          >
            {accounts.length > 0 && (
              <Field>
                <FieldLabel>System Account</FieldLabel>
                <Select
                  value={matchingAccount?.id || ""}
                  onValueChange={setSelectedAccountId}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts.map((acc) => (
                      <SelectItem key={acc.id} value={acc.id}>
                        {acc.username} · {acc.protocol}
                        {acc.rotation_pending ? " (rotation pending)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
          </DataState>

          <div className="flex flex-wrap items-end gap-2">
            <Field className="min-w-[200px] flex-1">
              <FieldLabel>Access Mode</FieldLabel>
              <Select value={mode} onValueChange={(val) => setMode(val as SingleUseMode)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="connection_token">1. One-Time Connection Pass</SelectItem>
                  <SelectItem value="break_glass_rotate">2. Emergency Break-Glass (Auto-Rotate)</SelectItem>
                  <SelectItem value="ephemeral_ssh_ca">3. Short-Lived SSH Certificate</SelectItem>
                  <SelectItem value="guest_share_link">4. Vendor Browser Pass</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Button
              type="button"
              size="sm"
              className="cursor-pointer"
              disabled={issueSingleUse.isPending || !matchingAccount}
              onClick={handleIssue}
            >
              Generate Access Pass
            </Button>
          </div>

          {issueSingleUse.error && (
            <Alert variant="destructive">
              <AlertDescription>
                {issueSingleUse.error instanceof Error
                  ? issueSingleUse.error.message
                  : "Failed to issue single-use access token."}
              </AlertDescription>
            </Alert>
          )}

          {issueSingleUse.data && (
            <div className="flex flex-col gap-2 rounded-md border border-hairline bg-surface p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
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
                  onClick={() => setLiveSessionId(`ws-${Date.now().toString(36)}`)}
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

      {canManageVault && <WorkspaceRotationsBar pendingRotations={pendingRotations} />}

      {liveSessionId ? (
        <div className="mt-4">
          <AirlockTerminal
            mode="live"
            sessionId={liveSessionId}
            zone={selectedAsset?.zone ?? profile?.zone ?? "eu-prod"}
            assetId={selectedAssetId}
            operator={activeOperator}
            onClose={() => setLiveSessionId(null)}
          />
        </div>
      ) : (
        <div className="mt-4 flex items-center justify-between rounded-md border border-hairline bg-subtle p-3">
          <span className="text-xs text-secondary">Live Session ({selectedAssetId})</span>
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
