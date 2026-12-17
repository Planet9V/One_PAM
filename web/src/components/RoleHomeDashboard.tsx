"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  KeyRound,
  Network,
  Play,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Ticket,
  UserCheck,
  X,
} from "lucide-react";
import { LabConnectionMatrix } from "@/components/ops/LabConnectionMatrix";
import { LiveOpenAccessMonitor } from "@/components/ops/LiveOpenAccessMonitor";
import {
  canCurrentUserDecideRequest,
  computePlantSecurityPulse,
  summarizeActiveLabConnectivity,
} from "@/components/ops/operationsMonitorModel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/context/AuthContext";
import { useDemoOps } from "@/context/DemoOpsContext";
import {
  useActiveSessionsQuery,
  useAdminLabsQuery,
  useAssetsQuery,
  useAssetsReachabilityQuery,
  useAuditEventsQuery,
  useAuditVerifyQuery,
  useDecideJitMutation,
  useJitRequestsQuery,
  useMetaQuery,
  useTicketsQuery,
  useTopologyQuery,
} from "@/hooks/useAirlockQueries";
import {
  type ComplianceFramework,
  exportComplianceBundle,
  type JITRequestOut,
} from "@/lib/api";
import { hasAnyPermission } from "@/lib/navigation";
import { detectActiveClientSector } from "@/lib/sectorDemos";
import {
  formatAuditEventHuman,
  formatHumanTimestamp,
  friendlySiteName,
} from "@/lib/workflowStudio";

const FRAMEWORKS: Array<{ id: ComplianceFramework; label: string }> = [
  { id: "NERC_CIP", label: "NERC CIP (Energy)" },
  { id: "AWIA_EPA", label: "AWIA / EPA (Water)" },
  { id: "IEC62443", label: "IEC 62443 (Manufacturing / OT)" },
  { id: "NIS2", label: "NIS2 (EU Critical Infra)" },
  { id: "ISO27001", label: "ISO 27001" },
  { id: "SOC2", label: "SOC 2 Type II" },
];

export function RoleHomeDashboard() {
  const queryClient = useQueryClient();
  const { principal, signIn } = useAuth();
  const { openGrantDrawer, startTour } = useDemoOps();

  const assetsQuery = useAssetsQuery();
  const reachQuery = useAssetsReachabilityQuery();
  const labsQuery = useAdminLabsQuery();
  const activeSessionsQuery = useActiveSessionsQuery();
  const requestsQuery = useJitRequestsQuery();
  const ticketsQuery = useTicketsQuery("all");
  const auditVerifyQuery = useAuditVerifyQuery();
  const auditEventsQuery = useAuditEventsQuery();
  const topologyQuery = useTopologyQuery();
  const metaQuery = useMetaQuery();
  const decideJit = useDecideJitMutation();

  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [framework, setFramework] = useState<ComplianceFramework>("IEC62443");
  const [exportBusy, setExportBusy] = useState(false);
  const [switchingApprover, setSwitchingApprover] = useState(false);
  const [justMintedPass, setJustMintedPass] = useState<JITRequestOut | null>(null);
  const [copiedShareId, setCopiedShareId] = useState<string | null>(null);

  const isDemoMode =
    Boolean(metaQuery.data?.demo_sandbox) || metaQuery.data?.production_mode === false;
  const assets = useMemo(() => assetsQuery.data ?? [], [assetsQuery.data]);
  const reachMap = useMemo(() => reachQuery.data ?? {}, [reachQuery.data]);
  const labs = useMemo(() => labsQuery.data?.labs ?? [], [labsQuery.data]);
  const activeSessions = activeSessionsQuery.data ?? [];
  const requests = requestsQuery.data ?? [];
  const pendingRequests = requests.filter((r) => r.status === "pending");
  const tickets = ticketsQuery.data ?? [];
  const openTickets = tickets.filter((t) => t.status !== "closed");
  const auditEvents = auditEventsQuery.data ?? [];
  const canReadAudits = hasAnyPermission(["audits:read"], principal);
  const canExportAudits = hasAnyPermission(["audits:export"], principal);
  const canRequestJit = hasAnyPermission(["jit:request"], principal);
  const auditChainValid =
    canReadAudits && !auditVerifyQuery.isError && auditVerifyQuery.data?.valid === true;
  const auditStatusLabel = !canReadAudits
    ? "Auditor Role"
    : auditVerifyQuery.isLoading
      ? "Checking..."
      : auditChainValid
        ? "Verified"
        : "Check Needed";
  const standingPaths = topologyQuery.data?.summary?.standing_edges ?? 0;

  const activeSector = detectActiveClientSector(labs);
  const labConnectivity = useMemo(
    () => summarizeActiveLabConnectivity(labs, assets, reachMap),
    [labs, assets, reachMap]
  );

  const securityPulse = useMemo(
    () =>
      computePlantSecurityPulse({
        sessions: activeSessions,
        tickets,
        jitRequests: requests,
        guestShares: [],
        auditEvents,
        offlineLabAssets: labConnectivity.activeLab.offline,
      }),
    [activeSessions, tickets, requests, auditEvents, labConnectivity.activeLab.offline]
  );

  const mintedApprovedRequests = useMemo(() => {
    const byId = new Map<string, JITRequestOut>();
    if (justMintedPass?.issued_share_id) {
      byId.set(justMintedPass.id, justMintedPass);
    }
    for (const r of requests) {
      if (r.status === "approved" && r.issued_share_id && !byId.has(r.id)) {
        byId.set(r.id, r);
      }
    }
    return Array.from(byId.values()).slice(0, 3);
  }, [justMintedPass, requests]);

  const ticketByRef = useMemo(() => {
    const map = new Map<string, (typeof tickets)[number]>();
    for (const tk of tickets) map.set(tk.ticket_ref, tk);
    return map;
  }, [tickets]);

  const assetNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of assets) map.set(a.id, a.name);
    return map;
  }, [assets]);

  const handleDecision = async (requestId: string, decision: "approve" | "deny") => {
    setActionNotice(null);
    setActionError(null);
    try {
      const updated = await decideJit.mutateAsync({
        requestId,
        approver: principal?.username || "approver",
        decision,
      });
      if (decision === "approve" && updated.issued_share_id) {
        setJustMintedPass(updated);
      }
      setActionNotice(
        decision === "approve"
          ? updated.issued_share_id
            ? `Approved 4-eyes request and auto-minted Vendor Pass /share/${updated.issued_share_id} (PIN: ${updated.issued_verification_code ?? "see below"}).`
            : updated.status === "pending"
              ? `Recorded approval ${updated.approvers.length}/${updated.approvals_required} from ${principal?.username || "approver"} — one more approver sign-off needed to mint the pass.`
              : `Approved access for ${updated.requester} on ${assetNameMap.get(updated.asset_id) ?? updated.asset_id}.`
          : `Declined access request ${updated.id}.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to update approval request.");
    }
  };

  const handleCopyMintedInvite = (req: JITRequestOut) => {
    if (!req.issued_share_id) return;
    const url = `${window.location.origin}/share/${req.issued_share_id}`;
    const assetLabel = assetNameMap.get(req.asset_id) ?? req.asset_id;
    void navigator.clipboard?.writeText(
      `Eigenia Airlock 4-Eyes Approved Vendor Pass\nWork Ticket: ${req.ticket_ref || "N/A"}\nEquipment: ${assetLabel}\nPortal Link: ${url}\n6-Digit Verification PIN: ${req.issued_verification_code || ""}`
    );
    setCopiedShareId(req.issued_share_id);
  };

  const handleSwitchDemoApprover = async () => {
    setSwitchingApprover(true);
    setActionError(null);
    try {
      await signIn("elena", "OTLead!2026");
      await queryClient.invalidateQueries();
      setActionNotice("Switched to Elena (Facility Manager · 2nd Approver) for 4-eyes sign-off.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to switch demo approver.");
    } finally {
      setSwitchingApprover(false);
    }
  };

  const handleExportEvidence = async () => {
    setExportBusy(true);
    setActionError(null);
    try {
      const bundle = await exportComplianceBundle(framework);
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `airlock-${framework.toLowerCase()}-evidence-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setActionNotice(`Exported ${framework} signed audit evidence package.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to export compliance bundle.");
    } finally {
      setExportBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Calm Action Header Strip */}
      <div className="al-surface-bezel flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-surface px-5 py-3.5">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-primary">
              {metaQuery.data?.organization || "Facility OT Access Control"}
            </span>
            <Badge variant={standingPaths === 0 ? "success" : "warning"}>
              {standingPaths === 0 ? "0 Standing Access Paths" : `${standingPaths} Standing Paths`}
            </Badge>
            <Badge variant="info">{activeSector.title}</Badge>
          </div>
          <p className="text-xs text-secondary">
            Design access flows visually, tie vendor passes to Work Tickets, watch live actions, and
            seal every session into an auditable compliance chain.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="outline" className="h-8 text-xs">
            <Link href="/workflows">
              <SlidersHorizontal className="size-3.5 text-dutchOrange" data-icon="inline-start" />
              Visual Flow Designer
            </Link>
          </Button>
          <Button asChild size="sm" variant="outline" className="h-8 text-xs">
            <Link href="/graph">
              <Network className="size-3.5 text-emerald-500" data-icon="inline-start" />
              Live Access Map
            </Link>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 cursor-pointer text-xs"
            onClick={() => startTour(activeSector.key)}
          >
            Start {activeSector.shortLabel} Tour
          </Button>
        </div>
      </div>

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

      {/* 0. Plant Security Pulse Strip — Unified Top-of-Glass Alert & Readiness Bar */}
      <div
        data-testid="plant-security-pulse"
        className={`al-anamorphic-streak al-surface-bezel flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${
          securityPulse.status === "alert"
            ? "border-red-500/40 bg-red-500/8 text-primary"
            : securityPulse.status === "attention"
              ? "border-amber-500/40 bg-amber-500/8 text-primary"
              : "border-emerald-500/35 bg-emerald-500/8 text-primary"
        }`}
      >
        <div className="flex items-center gap-2 font-medium">
          <span
            className={`inline-block size-2 shrink-0 rounded-full ${
              securityPulse.status === "alert"
                ? "al-beacon-amber bg-red-500"
                : securityPulse.status === "attention"
                  ? "al-beacon-amber bg-amber-500"
                  : "al-beacon-live bg-emerald-500"
            }`}
          />
          <span>{securityPulse.headline}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {securityPulse.items.length === 0 ? (
            <Badge variant="success" className="text-[10px]">
              0 Blocked · 0 Unlinked · 0 Overdue
            </Badge>
          ) : (
            securityPulse.items.map((item) => (
              <Link key={item.id} href={item.href}>
                <Badge
                  variant={item.tone === "alert" ? "danger" : "warning"}
                  className="cursor-pointer text-[10px] hover:opacity-85"
                >
                  {item.label} →
                </Badge>
              </Link>
            ))
          )}
        </div>
      </div>

      {/* 1. Facility Posture Strip (4 Crisp KPI Cards) */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Link href="/workspace" className="group block">
          <Card className="transition-colors group-hover:border-dutchOrange/50">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>
                {labConnectivity.activeLabCount > 0
                  ? "Active Lab Equipment"
                  : "OT Equipment Online"}
              </span>
              <Server
                className={`size-4 ${
                  labConnectivity.activeLab.allHealthy
                    ? "text-emerald-500"
                    : "text-dutchOrange"
                }`}
              />
            </div>
            {labConnectivity.activeLabCount > 0 && labConnectivity.activeLab.total > 0 ? (
              <>
                <div className="mt-2 flex items-baseline gap-2">
                  <span
                    className={`font-mono text-2xl font-bold ${
                      labConnectivity.activeLab.allHealthy
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-primary"
                    }`}
                  >
                    {labConnectivity.activeLab.online} / {labConnectivity.activeLab.total}
                  </span>
                  <Badge
                    variant={
                      labConnectivity.activeLab.allHealthy
                        ? "success"
                        : labConnectivity.activeLab.online > 0
                          ? "warning"
                          : "danger"
                    }
                  >
                    Online
                  </Badge>
                </div>
                <div className="mt-1 text-[11px] text-secondary">
                  {labConnectivity.activeLab.allHealthy
                    ? `All ${labConnectivity.activeLabCount} active labs healthy`
                    : `${labConnectivity.activeLab.offline} offline${
                        labConnectivity.activeLab.unknown > 0
                          ? ` · ${labConnectivity.activeLab.unknown} unprobed`
                          : ""
                      }`}
                  {labConnectivity.staticInventoryCount > 0
                    ? ` · + ${labConnectivity.staticInventoryCount} static inventory`
                    : ""}
                </div>
              </>
            ) : (
              <>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="font-mono text-2xl font-bold text-primary">
                    {labConnectivity.overall.online}
                  </span>
                  <span className="text-xs text-muted">
                    / {labConnectivity.overall.total} reachable
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-secondary">
                  {labConnectivity.overall.offline > 0 || labConnectivity.overall.unknown > 0
                    ? `${labConnectivity.overall.offline} offline · ${labConnectivity.overall.unknown} unprobed`
                    : labConnectivity.overall.online > 0
                      ? "All probed equipment reachable"
                      : "Waiting for live equipment probe"}
                </div>
              </>
            )}
          </Card>
        </Link>

        <Link href="/graph" className="group block">
          <Card className="transition-colors group-hover:border-dutchOrange/50">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>Open Access Windows</span>
              <Activity className="size-4 text-emerald-500" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-primary">
                {activeSessions.length}
              </span>
              <Badge variant={activeSessions.length > 0 ? "success" : "default"}>
                {activeSessions.length > 0 ? "OPEN NOW" : "All Closed"}
              </Badge>
            </div>
            <div className="mt-1 text-[11px] text-secondary">
              {activeSessions.some((s) => s.frozen)
                ? "Includes paused (Soft-Frozen) window"
                : "Every window auto-closes on timeout"}
            </div>
          </Card>
        </Link>

        <Link href="/approvals" className="group block">
          <Card className="transition-colors group-hover:border-dutchOrange/50">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>Pending 4-Eyes Approvals</span>
              <UserCheck className="size-4 text-amber-500" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-primary">
                {pendingRequests.length}
              </span>
              <span className="text-xs text-muted">· {openTickets.length} open tickets</span>
            </div>
            <div className="mt-1 text-[11px] text-secondary">
              {pendingRequests.length > 0
                ? "Awaiting supervisor sign-off below"
                : "Approval queue clear"}
            </div>
          </Card>
        </Link>

        <Link href="/audits" className="group block">
          <Card className="transition-colors group-hover:border-dutchOrange/50">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>Audit Chain Integrity</span>
              <ShieldCheck className="size-4 text-emerald-500" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-primary">
                {auditStatusLabel}
              </span>
              {canReadAudits && (
                <Badge
                  variant={auditChainValid ? "success" : "warning"}
                  className="whitespace-nowrap"
                >
                  {auditEvents.length} events
                </Badge>
              )}
            </div>
            <div className="mt-1 text-[11px] text-secondary">
              Hash-chained &amp; exportable for auditors
            </div>
          </Card>
        </Link>
      </div>

      {/* 2. Hero: Live Open Access Windows + Real-Time Vendor Activity & Ticket Match */}
      <LiveOpenAccessMonitor
        isDemoMode={isDemoMode}
        defaultDemoPreset={
          activeSector.key === "energy"
            ? "substation_hmi"
            : activeSector.key === "transit"
              ? "metro_rail"
              : "water_clearwell"
        }
      />

      {/* 2b. Recent ITIL Process Runs & One-Click Watch Live Strip */}
      <Card data-testid="recent-itil-runs-strip">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <SlidersHorizontal className="size-4 text-dutchOrange" />
                Recent ITIL Process Runs &amp; Quick Launch
                <Badge variant="info">{requests.length} tracked</Badge>
              </CardTitle>
              <CardDescription>
                Jump directly into Watch Live on any vendor access run or launch a prebuilt ITIL flow in one click.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button asChild size="sm" variant="outline" className="h-8 text-xs">
                <Link href="/workflows?template=wf-itil-plc-2stage&mode=watch">
                  <Play className="mr-1 size-3 text-dutchOrange" />
                  PLC 2-Stage ITIL
                </Link>
              </Button>
              <Button asChild size="sm" variant="outline" className="h-8 text-xs">
                <Link href="/workflows?template=wf-itil-breakglass&mode=watch">
                  <Play className="mr-1 size-3 text-amber-500" />
                  Break-Glass OT
                </Link>
              </Button>
              <Button asChild size="sm" className="h-8 text-xs font-semibold">
                <Link href="/workflows?mode=watch">
                  <Eye className="mr-1 size-3.5" />
                  Watch Live Studio →
                </Link>
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {requests.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-hairline bg-subtle/50 px-4 py-3 text-xs text-secondary">
              <span>No ITIL process runs recorded yet — launch a starter flow to watch every stage execute live.</span>
              <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                <Link href="/workflows?mode=watch">Launch First Run →</Link>
              </Button>
            </div>
          ) : (
            <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-4">
              {requests.slice(0, 4).map((req) => {
                const statusVariant =
                  req.status === "approved"
                    ? "success"
                    : req.status === "pending"
                      ? "warning"
                      : req.status === "denied"
                        ? "danger"
                        : "default";
                const targetName = assetNameMap.get(req.asset_id) || req.asset_id;
                const watchHref = `/workflows?mode=watch&run=${encodeURIComponent(req.id)}${
                  req.workflow_id ? `&workflow=${encodeURIComponent(req.workflow_id)}` : ""
                }`;
                return (
                  <div
                    key={req.id}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-hairline bg-subtle/60 p-3 text-xs transition-colors hover:border-dutchOrange/40"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-primary" title={targetName}>
                          {targetName}
                        </span>
                        <Badge variant={statusVariant} className="shrink-0 text-[10px] uppercase">
                          {req.status}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-secondary">
                        <span>{req.requester}</span>
                        <span>·</span>
                        <span>{friendlySiteName(req.zone)}</span>
                        {req.ticket_ref && (
                          <>
                            <span>·</span>
                            <span className="font-mono text-[10px] text-dutchOrange">{req.ticket_ref}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-hairline/60 pt-2">
                      <span className="font-mono text-[10px] text-muted">
                        {req.closeout_report
                          ? "Sealed · Merkle"
                          : req.issued_share_id
                            ? `Pass ready · ${req.ttl_minutes ?? 45}m`
                            : `${req.approvers.length}/${req.approvals_required} approvals`}
                      </span>
                      <Link
                        href={watchHref}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-dutchOrange hover:underline"
                      >
                        <Eye className="size-3" />
                        Watch Live →
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 3. Pending 4-Eyes Approvals Matched to Work Tickets */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <UserCheck className="size-4 text-dutchOrange" />
                Pending 4-Eyes Authorization Queue
                <Badge variant={pendingRequests.length > 0 ? "warning" : "default"}>
                  {pendingRequests.length} pending
                </Badge>
              </CardTitle>
              <CardDescription>
                Verify requester, target OT equipment, and matched Work Ticket before granting access.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              {canRequestJit && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 cursor-pointer text-xs"
                  onClick={() =>
                    openGrantDrawer({
                      mode: "approval",
                      assetId: activeSector.primaryAssetId,
                      vendorEmail: activeSector.defaultVendorEmail,
                      reason: activeSector.defaultWorkSummary,
                    })
                  }
                >
                  <KeyRound className="size-3.5 text-dutchOrange" data-icon="inline-start" />
                  New 4-Eyes Request
                </Button>
              )}
              <Button asChild size="sm" variant="ghost" className="h-8 text-xs">
                <Link href="/approvals">All Approvals →</Link>
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {mintedApprovedRequests.length > 0 && (
            <div className="space-y-2">
              {mintedApprovedRequests.map((approvedReq) => {
                const shareId = approvedReq.issued_share_id!;
                const isCopied = copiedShareId === shareId;
                return (
                  <div
                    key={approvedReq.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/45 bg-emerald-500/10 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                          4-Eyes Approved · Vendor Pass Ready
                        </span>
                        <span className="font-medium text-primary">
                          {assetNameMap.get(approvedReq.asset_id) ?? approvedReq.asset_id}
                        </span>
                        {approvedReq.ticket_ref && (
                          <Badge variant="info" className="font-mono">
                            <Ticket className="mr-1 size-3" />
                            {approvedReq.ticket_ref}
                          </Badge>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-secondary">
                        {approvedReq.vendor_email && (
                          <span>
                            Contractor:{" "}
                            <strong className="text-primary">{approvedReq.vendor_email}</strong>
                          </span>
                        )}
                        {approvedReq.issued_verification_code && (
                          <span className="inline-flex items-center gap-1">
                            <span>6-Digit PIN:</span>
                            <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-xs font-bold tracking-widest text-primary">
                              {approvedReq.issued_verification_code}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 cursor-pointer text-xs"
                        onClick={() => handleCopyMintedInvite(approvedReq)}
                      >
                        <Copy className="size-3.5" data-icon="inline-start" />
                        {isCopied ? "Invite Copied" : "Copy Invite"}
                      </Button>
                      <Button asChild size="sm" className="h-8 text-xs">
                        <a href={`/share/${shareId}`} target="_blank" rel="noreferrer">
                          <ExternalLink className="size-3.5" data-icon="inline-start" />
                          Open Vendor Portal: /share/{shareId}
                        </a>
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {pendingRequests.length === 0 ? (
            <div className="rounded-lg border border-hairline bg-subtle/50 px-4 py-3 text-xs text-muted">
              No pending 4-eyes approval requests right now. Submit one via{" "}
              <button
                type="button"
                onClick={() =>
                  openGrantDrawer({
                    mode: "approval",
                    assetId: activeSector.primaryAssetId,
                    vendorEmail: activeSector.defaultVendorEmail,
                    reason: activeSector.defaultWorkSummary,
                  })
                }
                className="cursor-pointer font-semibold text-dutchOrange hover:underline"
              >
                Grant Vendor Access → Require 4-Eyes Approval
              </button>{" "}
              to demonstrate dual-person sign-off.
            </div>
          ) : (
            <div className="space-y-2.5">
              {pendingRequests.slice(0, 5).map((req) => {
                const guard = canCurrentUserDecideRequest(req, principal?.username);
                const linkedTicket = req.ticket_ref ? ticketByRef.get(req.ticket_ref) : null;
                return (
                  <div
                    key={req.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-subtle/40 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-primary">
                          {req.requester} → {assetNameMap.get(req.asset_id) ?? req.asset_id}
                        </span>
                        <Badge variant="default">{friendlySiteName(req.zone)}</Badge>
                        <Badge variant="warning" className="font-mono">
                          {req.approvers.length}/{req.approvals_required} signed
                        </Badge>
                        {req.ticket_ref ? (
                          <Badge variant="info" className="font-mono">
                            <Ticket className="mr-1 size-3" />
                            {req.ticket_ref}
                            {linkedTicket ? ` · ${linkedTicket.status}` : ""}
                          </Badge>
                        ) : (
                          <Badge variant="warning">No Work Ticket Linked</Badge>
                        )}
                      </div>
                      <p className="text-secondary">{req.reason}</p>
                      {!guard.allowed && guard.reason && (
                        <p className="text-[11px] text-amber-600 dark:text-amber-400">
                          {guard.reason}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {!guard.allowed && isDemoMode && principal?.username !== "elena" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={switchingApprover}
                          className="h-8 cursor-pointer text-xs"
                          onClick={() => void handleSwitchDemoApprover()}
                        >
                          Switch to Elena (2nd Approver)
                        </Button>
                      ) : (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            className="h-8 cursor-pointer text-xs"
                            disabled={!guard.allowed || decideJit.isPending}
                            onClick={() => void handleDecision(req.id, "approve")}
                          >
                            <Check className="size-3.5" data-icon="inline-start" />
                            Approve
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 cursor-pointer text-xs"
                            disabled={!guard.allowed || decideJit.isPending}
                            onClick={() => void handleDecision(req.id, "deny")}
                          >
                            <X className="size-3.5" data-icon="inline-start" />
                            Decline
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 4. Active Client Labs & Live Connection Readiness Matrix */}
      <LabConnectionMatrix />

      {/* 5. Recent Auditable Proof & Instant Compliance Export */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileCheck2 className="size-4 text-dutchOrange" />
                Recent Auditable Proof
                <Badge
                  variant={!canReadAudits ? "default" : auditChainValid ? "success" : "warning"}
                  className="whitespace-nowrap"
                >
                  <CheckCircle2 className="mr-1 size-3" />
                  {!canReadAudits
                    ? "Auditor Access Required"
                    : auditChainValid
                      ? "Hash Chain Verified"
                      : "Verification Pending"}
                </Badge>
              </CardTitle>
              <CardDescription>
                Every ticket, approval, vendor pass, command, and pause is sealed automatically.
              </CardDescription>
            </div>

            {canExportAudits && (
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={framework}
                  onValueChange={(v) => setFramework(v as ComplianceFramework)}
                >
                  <SelectTrigger className="h-8 w-[210px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FRAMEWORKS.map((fw) => (
                      <SelectItem key={fw.id} value={fw.id}>
                        {fw.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={exportBusy}
                  className="h-8 cursor-pointer text-xs"
                  onClick={() => void handleExportEvidence()}
                >
                  <Download className="size-3.5 text-dutchOrange" data-icon="inline-start" />
                  {exportBusy ? "Exporting..." : "Export Evidence"}
                </Button>
                <Button asChild size="sm" variant="ghost" className="h-8 text-xs">
                  <Link href="/audits">Full Audit Trail →</Link>
                </Button>
              </div>
            )}
          </div>
        </CardHeader>

        <CardContent>
          <div className="space-y-1.5">
            {auditEvents.slice(0, 5).map((ev) => (
              <div
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-subtle/40 px-3.5 py-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-medium text-primary">{formatAuditEventHuman(ev.action).label}</span>
                  <div className="font-mono text-[10px] text-muted">
                    {ev.actor} · {ev.target} · {formatHumanTimestamp(ev.occurred_at)}
                  </div>
                </div>
                <Badge variant="default" className="font-mono text-[10px]">
                  {ev.event_hash.slice(0, 10)}…
                </Badge>
              </div>
            ))}
            {auditEvents.length === 0 && (
              <div className="rounded-lg border border-hairline bg-subtle/40 p-3 text-xs text-muted">
                Audit log ready — new vendor access events appear here immediately.
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
