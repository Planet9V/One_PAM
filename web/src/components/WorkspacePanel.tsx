"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Globe,
  Key,
  Monitor,
  RefreshCw,
  Server,
  Share2,
  ShieldCheck,
  Terminal,
  X,
} from "lucide-react";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { AirlockRdpCanvas } from "@/components/shared/AirlockRdpCanvas";
import { AirlockTerminal } from "@/components/shared/AirlockTerminal";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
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
  useCreateGuestShareMutation,
  useDrainRotationsMutation,
  useIssueSingleUseMutation,
  useRotationJobsQuery,
} from "@/hooks/useAirlockQueries";
import {
  type AssetItem,
  buildOtPortalProxyUrl,
  type GuestShareStatus,
  type SingleUseMode,
} from "@/lib/api";
import { friendlySiteName } from "@/lib/workflowStudio";

type FocusConnectionKind = "hmi" | "rdp" | "ssh";

function detectPrimaryKind(asset: AssetItem | undefined): FocusConnectionKind {
  if (!asset) return "ssh";
  if (asset.http_url) return "hmi";
  const lower = asset.protocols.join(" ").toLowerCase();
  if (lower.includes("rdp") || lower.includes("vnc")) return "rdp";
  return "ssh";
}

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
            Pending Rotations: {pendingRotations}
          </Badge>
          <span className="text-muted">Completed: {recentJobs.length}</span>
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
          {drainRotations.isPending ? t("rotatingBtn") : "Rotate Passwords Now"}
        </Button>
      </div>
      {drainRotations.error && (
        <Alert variant="destructive">
          <AlertDescription>
            {drainRotations.error instanceof Error
              ? drainRotations.error.message
              : "Failed to rotate queued credentials."}
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

export function WorkspacePanel() {
  const { principal } = useAuth();
  const assetsQuery = useAssetsQuery();
  const issueSingleUse = useIssueSingleUseMutation();
  const createShare = useCreateGuestShareMutation();

  const [siteFilter, setSiteFilter] = useState<string>("all");
  const [selectedAssetId, setSelectedAssetId] = useState("ast:pg-core");
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [mode, setMode] = useState<SingleUseMode>("connection_token");
  const [advancedOpen, setAdvancedOpen] = useState(false);

  // Full-Bleed Live Airlock Focus Mode
  const [focusSession, setFocusSession] = useState<{
    sessionId: string;
    kind: FocusConnectionKind;
  } | null>(null);

  // Unified Single Vendor Invite Modal
  const [inviteOpen, setInviteOpen] = useState(false);
  const [vendorEmail, setVendorEmail] = useState("");
  const [vendorMinutes, setVendorMinutes] = useState("45");
  const [issuedShare, setIssuedShare] = useState<GuestShareStatus | null>(null);
  const [inviteError, setInviteError] = useState("");
  const [copiedInvite, setCopiedInvite] = useState(false);

  const assets = useMemo(() => assetsQuery.data ?? [], [assetsQuery.data]);

  // Honor ?asset=<id> when navigating directly from Controls Engineer Home
  useEffect(() => {
    if (typeof window === "undefined" || assets.length === 0) return;
    const requested = new URLSearchParams(window.location.search).get("asset");
    if (requested && assets.some((a) => a.id === requested)) {
      setSelectedAssetId(requested);
      return;
    }
    if (!assets.some((a) => a.id === selectedAssetId)) {
      setSelectedAssetId(assets[0].id);
    }
  }, [assets, selectedAssetId]);

  const siteTabs = useMemo(() => {
    const seen = new Set<string>();
    for (const a of assets) seen.add(friendlySiteName(a.zone));
    return ["all", ...Array.from(seen)];
  }, [assets]);

  const filteredAssets = useMemo(() => {
    if (siteFilter === "all") return assets;
    return assets.filter((a) => friendlySiteName(a.zone) === siteFilter);
  }, [assets, siteFilter]);

  const selectedAsset = assets.find((a) => a.id === selectedAssetId);
  const primaryKind = detectPrimaryKind(selectedAsset);

  const connectProfileQuery = useAssetConnectProfileQuery(selectedAssetId);
  const profile = connectProfileQuery.data;
  const accounts = profile?.accounts ?? [];
  const matchingAccount =
    accounts.find((a) => a.id === selectedAccountId) ?? accounts[0] ?? null;
  const pendingRotations = accounts.filter((a) => a.rotation_pending).length;

  const isAdmin =
    !principal?.authenticated ||
    principal.role === "SystemAdmin" ||
    Boolean(principal.permissions?.includes("*")) ||
    Boolean(principal.permissions?.includes("vault:read"));

  const activeOperator = principal?.username || "admin";

  const handleLaunchFocus = (kindOverride?: FocusConnectionKind) => {
    if (!selectedAsset) return;
    const chosenKind = kindOverride ?? primaryKind;
    const sid = `airlock-${chosenKind}-${Date.now().toString(36)}`;
    setFocusSession({ sessionId: sid, kind: chosenKind });
  };

  const handleIssueAdvancedPass = () => {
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

  const handleIssueVendorInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError("");
    setCopiedInvite(false);
    if (!vendorEmail.trim()) {
      setInviteError("Enter the contractor's email address.");
      return;
    }
    const mins = Math.max(15, Math.min(240, Number(vendorMinutes) || 45));
    try {
      const share = await createShare.mutateAsync({
        session_id: selectedAssetId,
        host_username: activeOperator,
        vendor_email: vendorEmail.trim(),
        ttl_seconds: mins * 60,
      });
      setIssuedShare(share);
      setVendorEmail("");
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : "Failed to create vendor invite.");
    }
  };

  const copyVendorInvite = () => {
    if (!issuedShare) return;
    const shareUrl = `${window.location.origin}/share/${issuedShare.share_id}`;
    void navigator.clipboard?.writeText(
      `Eigenia Airlock Vendor Pass\nURL: ${shareUrl}\n6-Digit Code: ${issuedShare.verification_code}`
    );
    setCopiedInvite(true);
  };

  return (
    <>
      <AirlockPanel
        icon={<Terminal className="size-4 text-dutchOrange" />}
        title="Connect to a Machine"
        description="Choose any protected plant or enterprise system and open a recorded session in one click — no shared passwords, no protocol guesswork."
        badges={<Badge variant="success">OT Safe-Exit Armed</Badge>}
        toolbarExtra={
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setIssuedShare(null);
              setInviteError("");
              setInviteOpen(true);
            }}
          >
            <Share2 className="size-3.5" data-icon="inline-start" />
            Invite External Vendor
          </Button>
        }
      >
        {/* Human Site Filters */}
        <div className="mb-4 flex flex-wrap gap-1.5">
          {siteTabs.map((site) => (
            <Button
              key={site}
              type="button"
              size="sm"
              variant={siteFilter === site ? "default" : "outline"}
              onClick={() => setSiteFilter(site)}
            >
              {site === "all" ? "All Sites" : site}
            </Button>
          ))}
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Clean Machine Selector Grid */}
          <div className="lg:col-span-7">
            <DataState
              isLoading={assetsQuery.isLoading}
              error={assetsQuery.error}
              onRetry={() => assetsQuery.refetch()}
            >
              <div className="grid gap-2.5 sm:grid-cols-2">
                {filteredAssets.map((asset) => {
                  const selected = selectedAssetId === asset.id;
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => {
                        setSelectedAssetId(asset.id);
                        setSelectedAccountId("");
                      }}
                      className={`flex cursor-pointer flex-col gap-1.5 rounded-lg border p-3.5 text-left text-xs transition-colors ${
                        selected
                          ? "border-dutchOrange bg-surface ring-1 ring-dutchOrange/60"
                          : "border-hairline bg-subtle hover:border-dutchOrange/40"
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5 font-semibold text-primary">
                          <Server className="size-3.5 shrink-0 text-dutchOrange" />
                          <span className="truncate">{asset.name}</span>
                        </span>
                        <Badge variant={asset.read_only ? "info" : "success"}>
                          {asset.read_only ? "Read-Only" : "Supervised"}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-secondary">
                        {friendlySiteName(asset.zone)} · {asset.protocols[0] || "OT Session"}
                      </p>
                    </button>
                  );
                })}
              </div>
            </DataState>
          </div>

          {/* One-Click Connect Action Panel */}
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-hairline bg-subtle p-5 lg:col-span-5">
            {selectedAsset ? (
              <>
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-medium uppercase tracking-wide text-muted">
                        Selected Machine
                      </span>
                      <h2 className="mt-0.5 text-base font-semibold text-primary">
                        {selectedAsset.name}
                      </h2>
                      <p className="text-xs text-secondary">
                        {friendlySiteName(selectedAsset.zone)} · {selectedAsset.platform}
                      </p>
                    </div>
                    <Badge variant="default">User: {activeOperator}</Badge>
                  </div>

                  {accounts.length > 1 && (
                    <Field>
                      <FieldLabel>Target Account</FieldLabel>
                      <Select
                        value={matchingAccount?.id || ""}
                        onValueChange={setSelectedAccountId}
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {accounts.map((acc) => (
                            <SelectItem key={acc.id} value={acc.id}>
                              {acc.username}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      type="button"
                      className="flex-1 cursor-pointer"
                      onClick={() => handleLaunchFocus()}
                    >
                      {primaryKind === "hmi" ? (
                        <Globe className="size-4" data-icon="inline-start" />
                      ) : primaryKind === "rdp" ? (
                        <Monitor className="size-4" data-icon="inline-start" />
                      ) : (
                        <Terminal className="size-4" data-icon="inline-start" />
                      )}
                      Connect to {selectedAsset.name}
                    </Button>
                  </div>

                  {/* Secondary Quiet Connection Options (only when relevant) */}
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    {primaryKind !== "ssh" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleLaunchFocus("ssh")}
                      >
                        <Terminal className="size-3.5" data-icon="inline-start" />
                        Open Terminal
                      </Button>
                    )}
                    {primaryKind !== "rdp" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleLaunchFocus("rdp")}
                      >
                        <Monitor className="size-3.5" data-icon="inline-start" />
                        Open Desktop
                      </Button>
                    )}
                    {selectedAsset.http_url && (
                      <Button asChild size="sm" variant="ghost">
                        <a
                          href={buildOtPortalProxyUrl(selectedAsset.id, "ui")}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <ExternalLink className="size-3.5" data-icon="inline-start" />
                          New Tab
                        </a>
                      </Button>
                    )}
                  </div>
                </div>

                {/* Admin-Only Collapsed Ephemeral Pass Disclosure */}
                {isAdmin && (
                  <div className="border-t border-hairline pt-3">
                    <button
                      type="button"
                      onClick={() => setAdvancedOpen((p) => !p)}
                      className="flex items-center gap-1.5 text-[11px] font-medium text-muted hover:text-primary"
                    >
                      {advancedOpen ? (
                        <ChevronDown className="size-3.5" />
                      ) : (
                        <ChevronRight className="size-3.5" />
                      )}
                      Advanced Credential &amp; Pass Options
                    </button>

                    {advancedOpen && (
                      <div className="mt-3 space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-end gap-2">
                          <Field className="min-w-[180px] flex-1">
                            <FieldLabel>Pass Issuance Mode</FieldLabel>
                            <Select value={mode} onValueChange={(v) => setMode(v as SingleUseMode)}>
                              <SelectTrigger className="h-8 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="connection_token">One-Time Token</SelectItem>
                                <SelectItem value="break_glass_rotate">Break-Glass (Auto-Rotate)</SelectItem>
                                <SelectItem value="ephemeral_ssh_ca">Ephemeral SSH Cert</SelectItem>
                              </SelectContent>
                            </Select>
                          </Field>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={issueSingleUse.isPending || !matchingAccount}
                            onClick={handleIssueAdvancedPass}
                          >
                            <Key className="size-3.5" data-icon="inline-start" />
                            Issue Pass
                          </Button>
                        </div>

                        {issueSingleUse.data && (
                          <div className="rounded-md border border-hairline bg-surface p-2.5 font-mono text-[11px] text-primary">
                            {issueSingleUse.data.one_time_ssh_password}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-muted">Select a protected system to connect.</p>
            )}
          </div>
        </div>

        {isAdmin && <WorkspaceRotationsBar pendingRotations={pendingRotations} />}
      </AirlockPanel>

      {/* Full-Bleed Live Airlock Focus Mode */}
      {focusSession && selectedAsset && (
        <div className="fixed inset-0 z-50 flex flex-col bg-canvas">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-surface/95 px-5 py-2.5 backdrop-blur">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-block size-2 rounded-full bg-emerald-400 animate-pulse motion-reduce:animate-none" />
              <span className="text-sm font-semibold text-primary">{selectedAsset.name}</span>
              <Badge variant="info">{friendlySiteName(selectedAsset.zone)}</Badge>
              <Badge variant="success">
                <ShieldCheck className="mr-1 size-3" />
                OT Soft-Exit Armed
              </Badge>
            </div>

            <div className="flex items-center gap-2">
              {focusSession.kind === "hmi" && selectedAsset.http_url && (
                <Button asChild size="sm" variant="outline">
                  <a
                    href={buildOtPortalProxyUrl(selectedAsset.id, "ui")}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink className="size-3.5" data-icon="inline-start" />
                    Pop Out
                  </a>
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setFocusSession(null)}
              >
                <X className="size-3.5" data-icon="inline-start" />
                End Session
              </Button>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-auto p-4">
            {focusSession.kind === "hmi" && selectedAsset.http_url ? (
              <iframe
                title={selectedAsset.name}
                src={buildOtPortalProxyUrl(selectedAsset.id, "ui")}
                className="h-full min-h-[75vh] w-full rounded-lg border border-hairline bg-surface"
              />
            ) : focusSession.kind === "rdp" ? (
              <AirlockRdpCanvas
                sessionId={focusSession.sessionId}
                zone={selectedAsset.zone}
                assetId={selectedAsset.id}
                protocol="rdp"
                onClose={() => setFocusSession(null)}
              />
            ) : (
              <AirlockTerminal
                mode="live"
                sessionId={focusSession.sessionId}
                zone={selectedAsset.zone}
                assetId={selectedAsset.id}
                operator={activeOperator}
                onClose={() => setFocusSession(null)}
              />
            )}
          </div>
        </div>
      )}

      {/* Unified Single Vendor Invite Modal */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Share2 className="size-4 text-dutchOrange" />
              Invite External Vendor
            </DialogTitle>
            <DialogDescription>
              Create one isolated, single-use browser link and 6-digit verification PIN for{" "}
              <span className="font-medium text-primary">
                {selectedAsset?.name ?? "the selected machine"}
              </span>
              .
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleIssueVendorInvite(e)} className="space-y-3">
            <Field>
              <FieldLabel>Vendor Email</FieldLabel>
              <Input
                type="email"
                value={vendorEmail}
                onChange={(e) => setVendorEmail(e.target.value)}
                placeholder="contractor@partner.com"
                required
              />
            </Field>
            <Field>
              <FieldLabel>Access Window</FieldLabel>
              <Select value={vendorMinutes} onValueChange={setVendorMinutes}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="30">30 minutes</SelectItem>
                  <SelectItem value="45">45 minutes</SelectItem>
                  <SelectItem value="60">60 minutes</SelectItem>
                  <SelectItem value="120">2 hours</SelectItem>
                </SelectContent>
              </Select>
            </Field>

            {inviteError && (
              <Alert variant="destructive">
                <AlertDescription>{inviteError}</AlertDescription>
              </Alert>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>
                Close
              </Button>
              <Button type="submit" disabled={createShare.isPending}>
                {createShare.isPending ? "Creating..." : "Create Vendor Pass"}
              </Button>
            </div>
          </form>

          {issuedShare && (
            <div className="mt-2 flex flex-col gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <Link
                  href={`/share/${issuedShare.share_id}`}
                  className="font-mono font-semibold text-dutchOrange underline"
                >
                  /share/{issuedShare.share_id}
                </Link>
                <Badge variant="success">PIN: {issuedShare.verification_code}</Badge>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">Single-use · {issuedShare.vendor_email}</span>
                <Button type="button" size="sm" variant="outline" onClick={copyVendorInvite}>
                  <Copy className="size-3.5" data-icon="inline-start" />
                  {copiedInvite ? "Copied" : "Copy Invite"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
