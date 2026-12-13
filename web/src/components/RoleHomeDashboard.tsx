"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  FlaskConical,
  Lock,
  Network,
  Server,
  ShieldCheck,
  Terminal,
  Ticket,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { EigeniaCard } from "@/components/airlock/EigeniaCard";
import { HERO_SERIF } from "@/components/airlock/sectionType";
import { AirlockLiveGlassCard } from "@/components/shared/AirlockLiveGlassCard";
import { FacilityGlassRoomCard } from "@/components/shared/FacilityGlassRoomCard";
import { useAuth } from "@/context/AuthContext";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useActiveSessionsQuery,
  useAssetsQuery,
  useAuditVerifyQuery,
  useCreateGuestShareMutation,
  useCreateTicketMutation,
  useDecideJitMutation,
  useJitRequestsQuery,
  useMetaQuery,
  useSessionAlertsQuery,
  useSessionsQuery,
  useTicketsQuery,
  useTopologyQuery,
} from "@/hooks/useAirlockQueries";
import { buildOtPortalProxyUrl, type GuestShareStatus } from "@/lib/api";
import {
  friendlySiteName,
  PERSONA_WORKSPACES,
  type PersonaId,
  resolvePersonaWorkspace,
} from "@/lib/workflowStudio";

export function RoleHomeDashboard() {
  const { principal } = useAuth();
  const assetsQuery = useAssetsQuery();
  const requestsQuery = useJitRequestsQuery();
  const activeSessionsQuery = useActiveSessionsQuery();
  const sessionsQuery = useSessionsQuery();
  const ticketsQuery = useTicketsQuery("all");
  const auditVerifyQuery = useAuditVerifyQuery();
  const topologyQuery = useTopologyQuery();
  const alertsQuery = useSessionAlertsQuery();
  const metaQuery = useMetaQuery();

  const decideJit = useDecideJitMutation();
  const createTicket = useCreateTicketMutation();
  const createShare = useCreateGuestShareMutation();

  const [previewPersona, setPreviewPersona] = useState<PersonaId | null>(null);
  const [siteFilter, setSiteFilter] = useState<string>("all");
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Unified Dispatcher 1-Sheet State
  const [dispatchAssetId, setDispatchAssetId] = useState<string>("");
  const [dispatchVendorEmail, setDispatchVendorEmail] = useState<string>("");
  const [dispatchMinutes, setDispatchMinutes] = useState<string>("45");
  const [dispatchSummary, setDispatchSummary] = useState<string>("");
  const [issuedDispatchShare, setIssuedDispatchShare] = useState<GuestShareStatus | null>(null);
  const [copiedDispatch, setCopiedDispatch] = useState(false);

  const isDemoMode =
    Boolean(metaQuery.data?.demo_sandbox) || metaQuery.data?.production_mode === false;
  const activePersona = resolvePersonaWorkspace(principal?.role, previewPersona);

  const assets = useMemo(() => assetsQuery.data ?? [], [assetsQuery.data]);
  const requests = useMemo(() => requestsQuery.data ?? [], [requestsQuery.data]);
  const activeSessions = activeSessionsQuery.data ?? [];
  const recordedSessions = sessionsQuery.data ?? [];
  const tickets = ticketsQuery.data ?? [];
  const openTickets = tickets.filter((t) => t.status !== "closed");
  const pendingRequests = requests.filter((r) => r.status === "pending");
  const standingPaths = topologyQuery.data?.summary?.standing_edges ?? 0;
  const auditChainValid = auditVerifyQuery.data?.valid !== false;
  const alerts = alertsQuery.data ?? [];

  const operatorSites = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of assets) {
      map.set(friendlySiteName(a.zone), a.zone);
    }
    return ["all", ...Array.from(map.keys())];
  }, [assets]);

  const filteredAssets = useMemo(() => {
    if (siteFilter === "all") return assets;
    return assets.filter((a) => friendlySiteName(a.zone) === siteFilter);
  }, [assets, siteFilter]);

  const resolvedDispatchAsset = useMemo(
    () => assets.find((a) => a.id === dispatchAssetId) ?? assets[0] ?? null,
    [assets, dispatchAssetId]
  );

  async function handleQuickDecision(requestId: string, decision: "approve" | "deny") {
    setActionNotice(null);
    setActionError(null);
    try {
      const updated = await decideJit.mutateAsync({
        requestId,
        approver: principal?.username || "approver",
        decision,
      });
      setActionNotice(
        decision === "approve"
          ? `Approved access for ${updated.requester} on ${updated.asset_id} (${updated.status}).`
          : `Declined access request ${updated.id}.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to update request.");
    }
  }

  async function handleUnifiedDispatch(e: React.FormEvent) {
    e.preventDefault();
    setActionNotice(null);
    setActionError(null);
    setCopiedDispatch(false);
    const target = resolvedDispatchAsset;
    if (!target) {
      setActionError("Select a protected machine first.");
      return;
    }
    if (!dispatchVendorEmail.trim()) {
      setActionError("Enter the contractor email address.");
      return;
    }
    const mins = Math.max(15, Math.min(240, Number(dispatchMinutes) || 45));
    const title = dispatchSummary.trim() || `Supervised ${mins}m work on ${target.name}`;
    try {
      const createdTicket = await createTicket.mutateAsync({
        title,
        requester: principal?.username || "dispatcher",
        asset_id: target.id,
        zone: target.zone,
        reason: title,
        priority: "high",
      });
      const share = await createShare.mutateAsync({
        session_id: target.id,
        host_username: principal?.username || "dispatcher",
        vendor_email: dispatchVendorEmail.trim(),
        ttl_seconds: mins * 60,
      });
      setIssuedDispatchShare(share);
      setDispatchVendorEmail("");
      setDispatchSummary("");
      setActionNotice(
        `Work Order ${createdTicket.ticket_ref} logged & single-use vendor pass issued for ${target.name}.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to dispatch vendor pass.");
    }
  }

  function handleDownloadBoardBrief() {
    const summary = {
      generated_at: new Date().toISOString(),
      zero_standing_access: standingPaths === 0,
      standing_paths: standingPaths,
      protected_systems: assets.length,
      active_vendor_windows: activeSessions.length,
      recorded_sessions_total: recordedSessions.length,
      audit_chain_verified: auditChainValid,
      open_work_orders: openTickets.length,
    };
    const blob = new Blob([JSON.stringify(summary, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `airlock-executive-brief-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const copyDispatchInvite = () => {
    if (!issuedDispatchShare) return;
    const shareUrl = `${window.location.origin}/share/${issuedDispatchShare.share_id}`;
    void navigator.clipboard?.writeText(
      `Eigenia Airlock Vendor Pass\nURL: ${shareUrl}\n6-Digit Code: ${issuedDispatchShare.verification_code}`
    );
    setCopiedDispatch(true);
  };

  const isGlassRoomHome = activePersona.id === "facility_manager";
  const nextPendingRequest = pendingRequests[0] ?? null;

  return (
    <div className="space-y-6">
      {isGlassRoomHome ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-muted">
            <span className="font-mono uppercase tracking-[0.14em] text-secondary">
              Facility Glass Room
            </span>
            {previewPersona && <Badge variant="warning">Previewing Role</Badge>}
          </div>

          {isDemoMode && (
            <div className="flex items-center gap-1.5">
              <Select
                value={activePersona.id}
                onValueChange={(value) => setPreviewPersona(value as PersonaId)}
              >
                <SelectTrigger
                  aria-label="Switch Role"
                  className="h-8 w-auto min-w-[168px] cursor-pointer rounded-full border-white/[0.08] bg-white/[0.03] px-3 text-xs text-secondary hover:text-primary"
                >
                  <Users className="mr-1.5 size-3.5 text-dutchOrange" />
                  <SelectValue placeholder="Switch Role" />
                </SelectTrigger>
                <SelectContent>
                  {PERSONA_WORKSPACES.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {previewPersona && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 cursor-pointer rounded-full px-2.5 text-xs text-muted hover:text-primary"
                  onClick={() => setPreviewPersona(null)}
                >
                  Reset
                </Button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3 border-b border-white/[0.06] pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="accent">{activePersona.badge}</Badge>
              {previewPersona && <Badge variant="warning">Previewing Role</Badge>}
              <span className="font-mono text-[11px] text-muted">
                {principal?.username ?? "operator"}
              </span>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h1
                style={HERO_SERIF}
                className="text-2xl font-normal tracking-tight text-primary sm:text-[1.75rem]"
              >
                {activePersona.title}
              </h1>
              <p className="text-xs text-secondary">{activePersona.tagline}</p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {isDemoMode && (
              <div className="flex items-center gap-1.5">
                <Select
                  value={activePersona.id}
                  onValueChange={(value) => setPreviewPersona(value as PersonaId)}
                >
                  <SelectTrigger
                    aria-label="Switch Role"
                    className="h-8 w-auto min-w-[168px] cursor-pointer rounded-full border-white/[0.08] bg-surface/85 px-3 text-xs text-primary"
                  >
                    <Users className="mr-1.5 size-3.5 text-dutchOrange" />
                    <SelectValue placeholder="Switch Role" />
                  </SelectTrigger>
                  <SelectContent>
                    {PERSONA_WORKSPACES.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {previewPersona && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 cursor-pointer rounded-full px-2.5 text-xs text-muted hover:text-primary"
                    onClick={() => setPreviewPersona(null)}
                  >
                    Reset
                  </Button>
                )}
              </div>
            )}

            <Button asChild size="sm" className="cursor-pointer rounded-full px-4">
              <Link href={activePersona.quickActions[0]?.href ?? "/workspace"}>
                {activePersona.quickActions[0]?.label ?? "Open Workspace"}
                <ArrowRight className="ml-1.5 size-3.5" />
              </Link>
            </Button>
          </div>
        </div>
      )}

      {actionNotice && (
        <Alert variant="info">
          <AlertDescription>{actionNotice}</AlertDescription>
        </Alert>
      )}
      {actionError && (
        <Alert variant="destructive">
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      )}

      {/* 1. FACILITY MANAGER: True Two-Slab Obsidian Glass Room + Quiet Sign-Off Whisper */}
      {isGlassRoomHome && (
        <div className="space-y-5">
          <div className="grid items-stretch gap-6 xl:grid-cols-12">
            <div className="min-w-0 xl:col-span-7">
              <FacilityGlassRoomCard
                assets={assets}
                activeSessionCount={activeSessions.length}
                standingPaths={standingPaths}
                facilityName={
                  metaQuery.data?.organization || "Municipal Plant & Substation Perimeter"
                }
              />
            </div>
            <div className="min-w-0 xl:col-span-5">
              <AirlockLiveGlassCard
                interactive
                allowDemoLaunch={isDemoMode}
                autoDemoOnEmpty={isDemoMode}
                singleColumn
                showDemoWalkthrough={false}
              />
            </div>
          </div>

          {nextPendingRequest && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.025] px-5 py-3.5 text-xs backdrop-blur-md">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.12em] text-dutchOrange">
                  <UserCheck className="size-3.5" />
                  Awaiting Sign-Off
                </span>
                <span className="font-medium text-primary">
                  {nextPendingRequest.requester} → {nextPendingRequest.asset_id}
                </span>
                <span className="truncate text-secondary">
                  {nextPendingRequest.reason}
                </span>
                {nextPendingRequest.ticket_ref && (
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted">
                    <Ticket className="size-3 text-dutchOrange" />
                    {nextPendingRequest.ticket_ref}
                  </span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  className="h-8 cursor-pointer rounded-full px-3.5 text-xs"
                  disabled={decideJit.isPending}
                  onClick={() => void handleQuickDecision(nextPendingRequest.id, "approve")}
                >
                  <Check className="size-3.5" data-icon="inline-start" />
                  Approve
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 cursor-pointer rounded-full border-white/[0.12] px-3.5 text-xs"
                  disabled={decideJit.isPending}
                  onClick={() => void handleQuickDecision(nextPendingRequest.id, "deny")}
                >
                  <X className="size-3.5" data-icon="inline-start" />
                  Decline
                </Button>
                {pendingRequests.length > 1 && (
                  <Link
                    href="/approvals"
                    className="pl-1 font-mono text-[11px] text-muted transition-colors hover:text-primary"
                  >
                    +{pendingRequests.length - 1} more →
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. CONTROLS ENGINEER: 1-Click Connect Grid ("My Machines") */}
      {activePersona.id === "controls_engineer" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {operatorSites.map((site) => (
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
            <div className="flex items-center gap-2 text-xs text-muted">
              <span>{openTickets.length} Open Work Orders</span>
              <span>·</span>
              <Link href="/requests" className="font-medium text-link hover:underline">
                Request Scheduled Window →
              </Link>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredAssets.map((asset) => {
              const primaryProto = asset.protocols[0] || "OT Console";
              const isWebHmi = Boolean(asset.http_url);
              return (
                <Card key={asset.id} className="bg-surface/85 backdrop-blur-md">
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <CardTitle className="flex items-center gap-2 text-sm">
                          <Server className="size-4 text-dutchOrange" />
                          {asset.name}
                        </CardTitle>
                        <CardDescription className="text-xs">
                          {friendlySiteName(asset.zone)} · {primaryProto}
                        </CardDescription>
                      </div>
                      <Badge variant={asset.read_only ? "info" : "success"}>
                        {asset.read_only ? "Read-Only" : "Ready"}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="flex items-center justify-between gap-2 pt-0">
                    {isWebHmi ? (
                      <Button asChild size="sm">
                        <a
                          href={buildOtPortalProxyUrl(asset.id, "ui")}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <ExternalLink className="size-3.5" data-icon="inline-start" />
                          Open HMI
                        </a>
                      </Button>
                    ) : (
                      <Button asChild size="sm">
                        <Link href={`/workspace?asset=${encodeURIComponent(asset.id)}`}>
                          <Terminal className="size-3.5" data-icon="inline-start" />
                          Connect
                        </Link>
                      </Button>
                    )}

                    <Button asChild size="sm" variant="ghost">
                      <Link href={`/workspace?asset=${encodeURIComponent(asset.id)}`} className="text-xs text-muted">
                        Options
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. TICKET DESK / DISPATCHER: One Unified Dispatch & Vendor Pass Sheet */}
      {activePersona.id === "dispatcher" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7 bg-surface/85 backdrop-blur-md">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Ticket className="size-4 text-dutchOrange" />
                One-Step Vendor Dispatch
              </CardTitle>
              <CardDescription>
                Log the work order and mint a time-boxed single-use vendor link + PIN in one move.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleUnifiedDispatch(e)} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field>
                    <FieldLabel>Target System</FieldLabel>
                    <Select
                      value={resolvedDispatchAsset?.id ?? ""}
                      onValueChange={setDispatchAssetId}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue placeholder="Choose machine..." />
                      </SelectTrigger>
                      <SelectContent>
                        {assets.map((a) => (
                          <SelectItem key={a.id} value={a.id}>
                            {a.name} ({friendlySiteName(a.zone)})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>

                  <Field>
                    <FieldLabel>Window Duration</FieldLabel>
                    <Select value={dispatchMinutes} onValueChange={setDispatchMinutes}>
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
                </div>

                <Field>
                  <FieldLabel>Vendor Contact Email</FieldLabel>
                  <Input
                    type="email"
                    value={dispatchVendorEmail}
                    onChange={(e) => setDispatchVendorEmail(e.target.value)}
                    placeholder="field.engineer@siemens.example"
                    required
                  />
                </Field>

                <Field>
                  <FieldLabel>Work Order Summary</FieldLabel>
                  <Input
                    value={dispatchSummary}
                    onChange={(e) => setDispatchSummary(e.target.value)}
                    placeholder="Inspect Substation Feeder 2 protection settings"
                  />
                </Field>

                <Button
                  type="submit"
                  disabled={createTicket.isPending || createShare.isPending || !resolvedDispatchAsset}
                >
                  Dispatch &amp; Issue Vendor Pass
                  <ArrowRight className="ml-1.5 size-3.5" />
                </Button>
              </form>

              {issuedDispatchShare && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-3 text-xs">
                  <div>
                    <Link
                      href={`/share/${issuedDispatchShare.share_id}`}
                      className="font-mono font-semibold text-dutchOrange underline"
                    >
                      /share/{issuedDispatchShare.share_id}
                    </Link>
                    <p className="text-muted">
                      PIN: <span className="font-mono font-semibold text-primary">{issuedDispatchShare.verification_code}</span> ·{" "}
                      {issuedDispatchShare.vendor_email}
                    </p>
                  </div>
                  <Button type="button" size="sm" variant="outline" onClick={copyDispatchInvite}>
                    <Copy className="size-3.5" data-icon="inline-start" />
                    {copiedDispatch ? "Copied" : "Copy Invite"}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-5 bg-surface/85 backdrop-blur-md">
            <CardHeader>
              <CardTitle className="text-sm">Open Work Orders ({openTickets.length})</CardTitle>
              <CardDescription>Active plant maintenance dispatches.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {openTickets.slice(0, 5).map((t) => (
                <div
                  key={t.ticket_ref}
                  className="flex items-center justify-between gap-2 rounded-md border border-hairline bg-subtle px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-primary">{t.title}</div>
                    <div className="font-mono text-[11px] text-muted">{t.ticket_ref}</div>
                  </div>
                  <Badge variant="info">{t.priority}</Badge>
                </div>
              ))}
              <Button asChild size="sm" variant="outline" className="mt-2 w-full">
                <Link href="/tickets">Open Full Ticket Desk →</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* 4. IT SECURITY MANAGER: Zero-Trust Posture + Live Glass + Spatial Graph */}
      {activePersona.id === "security_manager" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Card className="bg-surface/85 backdrop-blur-md">
              <CardHeader className="pb-2">
                <CardDescription>Standing OT Passwords</CardDescription>
                <CardTitle className="flex items-center gap-2 text-2xl">
                  {standingPaths}
                  <Badge variant={standingPaths === 0 ? "success" : "warning"}>
                    {standingPaths === 0 ? "Zero Standing" : "Review"}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Link href="/graph" className="text-xs text-link hover:underline">
                  Inspect Access Map →
                </Link>
              </CardContent>
            </Card>

            <Card className="bg-surface/85 backdrop-blur-md">
              <CardHeader className="pb-2">
                <CardDescription>Protected Critical Assets</CardDescription>
                <CardTitle className="text-2xl">{assets.length}</CardTitle>
              </CardHeader>
              <CardContent>
                <Link href="/admin/labs" className="text-xs text-link hover:underline">
                  Configure Virtual OT Labs →
                </Link>
              </CardContent>
            </Card>

            <Card className="bg-surface/85 backdrop-blur-md">
              <CardHeader className="pb-2">
                <CardDescription>Cryptographic Audit Chain</CardDescription>
                <CardTitle className="flex items-center gap-2 text-2xl">
                  <ShieldCheck className="size-5 text-emerald-400" />
                  {auditChainValid ? "Verified" : "Check"}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Link href="/audits" className="text-xs text-link hover:underline">
                  Verify Merkle Chain →
                </Link>
              </CardContent>
            </Card>
          </div>

          <AirlockLiveGlassCard
            interactive
            compact
            allowDemoLaunch={isDemoMode}
            showDemoWalkthrough={isDemoMode}
          />

          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm">
              <Link href="/graph">
                <Network className="size-3.5" data-icon="inline-start" />
                Access Map &amp; AI Onboarding
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/admin/labs">
                <FlaskConical className="size-3.5" data-icon="inline-start" />
                Virtual OT Labs
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/workflows">Workflow Studio</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/admin/settings">System Settings</Link>
            </Button>
          </div>
        </div>
      )}

      {/* 5. GENERAL MANAGER: 10-Second Boardroom Briefing */}
      {activePersona.id === "executive" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Card className="bg-surface/85 backdrop-blur-md">
              <CardHeader className="pb-2">
                <CardDescription>Active External Vendors</CardDescription>
                <CardTitle className="text-3xl">{activeSessions.length}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted">
                Every session recorded and bounded by automatic expiration.
              </CardContent>
            </Card>

            <Card className="bg-surface/85 backdrop-blur-md">
              <CardHeader className="pb-2">
                <CardDescription>Protected Critical Assets</CardDescription>
                <CardTitle className="text-3xl">{assets.length}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted">
                {standingPaths === 0
                  ? "Zero standing access paths open."
                  : `${standingPaths} paths flagged for review.`}
              </CardContent>
            </Card>

            <Card className="bg-surface/85 backdrop-blur-md">
              <CardHeader className="pb-2">
                <CardDescription>Audit &amp; Insurance Readiness</CardDescription>
                <CardTitle className="flex items-center gap-2 text-2xl">
                  <CheckCircle2 className="size-5 text-emerald-400" />
                  {auditChainValid ? "100% Verified" : "Attention"}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Button type="button" size="sm" variant="outline" onClick={handleDownloadBoardBrief}>
                  <Download className="size-3.5" data-icon="inline-start" />
                  Export Board Briefing
                </Button>
              </CardContent>
            </Card>
          </div>

          <AirlockLiveGlassCard interactive={false} allowDemoLaunch={false} />
        </div>
      )}

      {/* 6. AUDITOR: The Evidence Binder */}
      {activePersona.id === "auditor" && (
        <div className="space-y-5">
          <EigeniaCard variant="elevated" hoverEffect={false} innerClassName="space-y-4 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3
                  style={HERO_SERIF}
                  className="flex items-center gap-2 text-lg font-normal text-primary"
                >
                  <FileCheck2 className="size-4 text-dutchOrange" />
                  Compliance Evidence Binder
                </h3>
                <p className="text-xs text-secondary">
                  Unbroken chain from Work Order → Dual Sign-Off → Recorded Session → Exit Rotation.
                </p>
              </div>
              <Badge variant={auditChainValid ? "success" : "danger"}>
                Hash Chain: {auditChainValid ? "Verified Intact" : "Alert"}
              </Badge>
            </div>
            <div className="space-y-3 text-xs">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-hairline/80 bg-black/25 p-3">
                  <span className="text-muted">Recorded Sessions</span>
                  <div className="mt-1 text-xl font-semibold text-primary">
                    {recordedSessions.length}
                  </div>
                </div>
                <div className="rounded-xl border border-hairline/80 bg-black/25 p-3">
                  <span className="text-muted">Access Decisions Logged</span>
                  <div className="mt-1 text-xl font-semibold text-primary">{requests.length}</div>
                </div>
                <div className="rounded-xl border border-hairline/80 bg-black/25 p-3">
                  <span className="text-muted">Verified Work Orders</span>
                  <div className="mt-1 text-xl font-semibold text-primary">{tickets.length}</div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button asChild size="sm" className="rounded-full">
                  <Link href="/audits">Open Immutable Audit Trail →</Link>
                </Button>
                <Button asChild size="sm" variant="outline" className="rounded-full">
                  <Link href="/sessions">Inspect Session Replays →</Link>
                </Button>
              </div>
            </div>
          </EigeniaCard>
        </div>
      )}

      {/* 7. TECHNICAL SUPPORT: Live Diagnostics Desk */}
      {activePersona.id === "tech_support" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="bg-surface/85 backdrop-blur-md">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Activity className="size-4 text-dutchOrange" />
                Recent Session Alerts &amp; Freezes ({alerts.length})
              </CardTitle>
              <CardDescription>Immediate visibility into paused or blocked sessions.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {alerts.length === 0 ? (
                <p className="text-muted">No recent command blocks or freezes reported.</p>
              ) : (
                alerts.slice(0, 5).map((al, i) => (
                  <div
                    key={String(al.id ?? i)}
                    className="flex items-center justify-between gap-2 rounded-md border border-hairline bg-subtle px-3 py-2"
                  >
                    <span className="text-primary">{String(al.reason ?? al.phase ?? "Alert")}</span>
                    <Badge variant="warning">{String(al.phase ?? "Notice")}</Badge>
                  </div>
                ))
              )}
              <Button asChild size="sm" variant="outline" className="mt-2">
                <Link href="/gateways">Run Gateway Diagnostics →</Link>
              </Button>
            </CardContent>
          </Card>

          <Card className="bg-surface/85 backdrop-blur-md">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <ClipboardCheck className="size-4 text-dutchOrange" />
                Active Support Queue ({openTickets.length})
              </CardTitle>
              <CardDescription>Open field and connectivity work orders.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {openTickets.slice(0, 5).map((t) => (
                <div
                  key={t.ticket_ref}
                  className="flex items-center justify-between gap-2 rounded-md border border-hairline bg-subtle px-3 py-2"
                >
                  <span className="truncate text-primary">{t.title}</span>
                  <span className="font-mono text-muted">{t.ticket_ref}</span>
                </div>
              ))}
              <Button asChild size="sm" variant="outline" className="mt-2">
                <Link href="/fleet">Inspect Edge &amp; Fleet Health →</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* 8. VENDOR PREVIEW: Isolated Single-Target Experience */}
      {activePersona.id === "vendor_preview" && (
        <Card className="border-emerald-500/35 bg-emerald-500/5 backdrop-blur-md">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Lock className="size-4 text-emerald-400" />
              What Your Invited Vendor Actually Sees
            </CardTitle>
            <CardDescription>
              Zero navigation menus. One assigned machine. Ticking timer. Instant kill or soft-freeze.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="rounded-xl border border-hairline bg-surface p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-primary">
                  Water Plant Clearwell · Siemens Maintenance Window
                </span>
                <Badge variant="success">18:42 Remaining</Badge>
              </div>
              <p className="text-secondary">
                Contractors enter their 6-digit verification PIN on an isolated Airlock URL and
                cannot see your asset inventory, directories, tickets, or audit logs.
              </p>
            </div>
            <Button asChild size="sm">
              <Link href="/workspace">
                Create a Single-Use Vendor Invite
                <ArrowRight className="ml-1.5 size-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
