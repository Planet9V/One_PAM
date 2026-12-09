"use client";

import React from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileCheck2,
  Globe,
  KeyRound,
  Radio,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Terminal,
} from "lucide-react";
import { DataState } from "@/components/shared/DataState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/context/AuthContext";
import {
  useActiveSessionsQuery,
  useAssetsQuery,
  useJitRequestsQuery,
  useMetaQuery,
  useSessionsQuery,
} from "@/hooks/useAirlockQueries";
import { buildOtPortalProxyUrl } from "@/lib/api";
import { isAdminPrincipal, isApproverOrAdmin } from "@/lib/navigation";

function requestStatusBadge(status: string): {
  variant: "success" | "warning" | "danger" | "default";
  label: string;
} {
  switch (status) {
    case "approved":
      return { variant: "success", label: "Approved" };
    case "pending":
      return { variant: "warning", label: "Pending Approval" };
    case "denied":
    case "revoked":
      return { variant: "danger", label: status === "denied" ? "Denied" : "Ended" };
    default:
      return { variant: "default", label: status };
  }
}

export function RoleHomeDashboard({
  onOpenAssistant,
}: {
  onOpenAssistant?: () => void;
}) {
  const { principal } = useAuth();
  const assetsQuery = useAssetsQuery();
  const requestsQuery = useJitRequestsQuery();
  const activeSessionsQuery = useActiveSessionsQuery();
  const sessionsQuery = useSessionsQuery();
  const metaQuery = useMetaQuery();

  const isAdmin = isAdminPrincipal(principal);
  const isApprover = isApproverOrAdmin(principal);

  const assets = assetsQuery.data ?? [];
  const requests = requestsQuery.data ?? [];
  const activeSessions = activeSessionsQuery.data ?? [];
  const recordedSessions = sessionsQuery.data ?? [];
  const pendingRequests = requests.filter((r) => r.status === "pending");

  const hasLabHmi = assets.some((a) => a.id === "ast-lab-hmi");
  const hasLabRtac = assets.some((a) => a.id === "ast-lab-rtac");
  const showVirtualLab = hasLabHmi || hasLabRtac || Boolean(metaQuery.data?.demo_sandbox);

  const personaLabel = isAdmin
    ? "Administrator"
    : isApprover
      ? "OT Operations Lead"
      : "Controls Engineer";

  const displayName = principal?.username || "Operator";

  return (
    <div className="flex flex-col gap-6">
      <Card className="border-dutchOrange/30 bg-surface">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-6">
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold tracking-tight text-primary">
                Welcome back, {displayName}
              </h2>
              <Badge variant="accent">{personaLabel}</Badge>
            </div>
            <p className="max-w-2xl text-xs leading-relaxed text-secondary">
              {isAdmin
                ? "Review pending access requests, monitor live substation and server connections, and configure approval workflows."
                : isApprover
                  ? "Approve team access tickets, monitor active OT sessions, or connect directly to protected field systems."
                  : "Connect safely to protected substations and servers, or open a work-order access request."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button asChild size="sm">
              <Link href="/workspace" className="cursor-pointer">
                <Terminal className="size-3.5" data-icon="inline-start" />
                Connect to a System
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/requests" className="cursor-pointer">
                <ClipboardList className="size-3.5" data-icon="inline-start" />
                Request Access / Ticket
              </Link>
            </Button>
            {onOpenAssistant && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onOpenAssistant}
                className="cursor-pointer"
              >
                <ShieldCheck className="size-3.5 text-dutchOrange" data-icon="inline-start" />
                Ask AI Assistant
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {isApprover && (
        <section aria-label="Operational Summary" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Link href="/approvals" className="group cursor-pointer">
            <Card className="h-full transition-colors duration-150 group-hover:border-dutchOrange/60">
              <CardContent className="flex flex-col gap-1.5 pt-5">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>Pending Approvals</span>
                  <CheckCircle2 className="size-4 text-dutchOrange" />
                </div>
                <span className="text-2xl font-semibold tracking-tight text-primary">
                  {pendingRequests.length}
                </span>
                <span className="text-[11px] text-secondary">
                  {pendingRequests.length === 0
                    ? "All access tickets reviewed"
                    : "Click to review & approve"}
                </span>
              </CardContent>
            </Card>
          </Link>

          <Link href="/approvals" className="group cursor-pointer">
            <Card className="h-full transition-colors duration-150 group-hover:border-dutchOrange/60">
              <CardContent className="flex flex-col gap-1.5 pt-5">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>Active Sessions</span>
                  <Activity className="size-4 text-dutchOrange" />
                </div>
                <span className="text-2xl font-semibold tracking-tight text-primary">
                  {activeSessions.length}
                </span>
                <span className="text-[11px] text-secondary">
                  Live connections guarded in real time
                </span>
              </CardContent>
            </Card>
          </Link>

          <Link href={isAdmin ? "/admin/assets" : "/workspace"} className="group cursor-pointer">
            <Card className="h-full transition-colors duration-150 group-hover:border-dutchOrange/60">
              <CardContent className="flex flex-col gap-1.5 pt-5">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>Protected Systems</span>
                  <Server className="size-4 text-dutchOrange" />
                </div>
                <span className="text-2xl font-semibold tracking-tight text-primary">
                  {assets.length}
                </span>
                <span className="text-[11px] text-secondary">
                  Substations, HMIs, PLCs &amp; servers
                </span>
              </CardContent>
            </Card>
          </Link>

          <Link href="/sessions" className="group cursor-pointer">
            <Card className="h-full transition-colors duration-150 group-hover:border-dutchOrange/60">
              <CardContent className="flex flex-col gap-1.5 pt-5">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>Recorded Sessions</span>
                  <Clock className="size-4 text-dutchOrange" />
                </div>
                <span className="text-2xl font-semibold tracking-tight text-primary">
                  {recordedSessions.length}
                </span>
                <span className="text-[11px] text-secondary">
                  Searchable transcripts &amp; audit logs
                </span>
              </CardContent>
            </Card>
          </Link>
        </section>
      )}

      {showVirtualLab && (
        <Card className="border-dutchOrange/40 bg-surface">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-5 text-xs">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2 font-semibold text-primary">
                <Radio className="size-4 text-dutchOrange" />
                <span>Virtual Substation Training Lab</span>
                <Badge variant="info">69kV / 13.8kV Distribution Demo</Badge>
                <Badge variant={hasLabHmi ? "success" : "default"}>
                  {hasLabHmi ? "Live Targets Online" : "Ready"}
                </Badge>
              </div>
              <p className="max-w-2xl text-muted">
                Practice safe field access or test approval rules against a live simulated electric
                substation HMI, Linux controller, and protection relay.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {hasLabHmi && (
                <Button asChild size="sm">
                  <a
                    href={buildOtPortalProxyUrl("ast-lab-hmi", "ui")}
                    target="_blank"
                    rel="noreferrer"
                    className="cursor-pointer"
                  >
                    <Globe className="size-3.5" data-icon="inline-start" />
                    Open Substation HMI
                  </a>
                </Button>
              )}
              <Button asChild size="sm" variant="outline">
                <Link href="/gateways" className="cursor-pointer">
                  Open OT Consoles
                  <ArrowRight className="size-3.5" data-icon="inline-end" />
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {isApprover && (
        <section aria-label="Administration Shortcuts" className="grid gap-4 md:grid-cols-2">
          <Link href="/approvals" className="group cursor-pointer">
            <Card className="h-full transition-colors duration-150 group-hover:border-dutchOrange/60">
              <CardHeader>
                <CardTitle className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2">
                    <CheckCircle2 className="size-4 text-dutchOrange" />
                    Review Approvals &amp; Live Sessions
                  </span>
                  <ArrowRight className="size-4 text-muted transition-transform duration-150 group-hover:translate-x-0.5" />
                </CardTitle>
                <CardDescription>
                  Approve or deny ticketed access requests, extend active maintenance windows, or end
                  risky sessions immediately.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href="/workflows" className="group cursor-pointer">
            <Card className="h-full transition-colors duration-150 group-hover:border-dutchOrange/60">
              <CardHeader>
                <CardTitle className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2">
                    <SlidersHorizontal className="size-4 text-dutchOrange" />
                    Configure Workflows &amp; Ticketing
                  </span>
                  <ArrowRight className="size-4 text-muted transition-transform duration-150 group-hover:translate-x-0.5" />
                </CardTitle>
                <CardDescription>
                  Choose 4-eyes approval templates, require work-order numbers, and manage zone
                  access rules.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          {isAdmin && (
            <Link href="/admin/assets" className="group cursor-pointer">
              <Card className="h-full transition-colors duration-150 group-hover:border-dutchOrange/60">
                <CardHeader>
                  <CardTitle className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2">
                      <KeyRound className="size-4 text-dutchOrange" />
                      Manage Systems &amp; Credentials Vault
                    </span>
                    <ArrowRight className="size-4 text-muted transition-transform duration-150 group-hover:translate-x-0.5" />
                  </CardTitle>
                  <CardDescription>
                    Add substations, PLCs, and servers, and rotate managed service passwords
                    automatically.
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>
          )}

          <Link href="/audits" className="group cursor-pointer">
            <Card className="h-full transition-colors duration-150 group-hover:border-dutchOrange/60">
              <CardHeader>
                <CardTitle className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2">
                    <FileCheck2 className="size-4 text-dutchOrange" />
                    Review Audit Trail &amp; Compliance
                  </span>
                  <ArrowRight className="size-4 text-muted transition-transform duration-150 group-hover:translate-x-0.5" />
                </CardTitle>
                <CardDescription>
                  Search command histories, inspect tamper-proof logs, and download compliance
                  reports.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Server className="size-4 text-dutchOrange" />
                  Protected Systems
                </CardTitle>
                <CardDescription>
                  Select a system to launch a recorded session or request temporary access.
                </CardDescription>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link href="/workspace" className="cursor-pointer">
                  View All
                </Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <DataState
              isLoading={assetsQuery.isLoading}
              error={assetsQuery.error}
              isEmpty={assets.length === 0}
              emptyLabel="No protected systems registered yet."
              onRetry={() => assetsQuery.refetch()}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                {assets.slice(0, 6).map((asset) => {
                  const isHttpHmi = asset.protocols.some((p) => p.toLowerCase().includes("http"));
                  return (
                    <div
                      key={asset.id}
                      className="flex flex-col justify-between gap-2.5 rounded-md border border-hairline bg-subtle p-3 text-xs"
                    >
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-primary">{asset.name}</span>
                          <Badge variant={asset.read_only ? "info" : "default"}>
                            {asset.read_only ? "Read-Only" : asset.zone}
                          </Badge>
                        </div>
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {asset.protocols.slice(0, 3).map((proto) => (
                            <Badge key={proto} variant="default">
                              {proto}
                            </Badge>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        {isHttpHmi ? (
                          <Button asChild size="sm" className="w-full">
                            <a
                              href={buildOtPortalProxyUrl(asset.id, asset.id === "ast-lab-hmi" ? "ui" : "")}
                              target="_blank"
                              rel="noreferrer"
                              className="cursor-pointer"
                            >
                              Open Console
                            </a>
                          </Button>
                        ) : (
                          <Button asChild size="sm" variant="outline" className="w-full">
                            <Link href="/workspace" className="cursor-pointer">
                              Connect
                            </Link>
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </DataState>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <ClipboardList className="size-4 text-dutchOrange" />
                  {isApprover ? "Recent Access Tickets" : "My Access Requests"}
                </CardTitle>
                <CardDescription>
                  Track work-order approvals and active time-limited grants.
                </CardDescription>
              </div>
              <Button asChild size="sm">
                <Link href="/requests" className="cursor-pointer">
                  New Request
                </Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <DataState
              isLoading={requestsQuery.isLoading}
              error={requestsQuery.error}
              isEmpty={requests.length === 0}
              emptyLabel="No active access requests. Open one whenever you need elevated maintenance access."
              onRetry={() => requestsQuery.refetch()}
            >
              <div className="flex flex-col gap-2.5">
                {requests.slice(0, 5).map((req) => {
                  const badge = requestStatusBadge(req.status);
                  return (
                    <div
                      key={req.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-hairline bg-subtle p-3 text-xs"
                    >
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate font-semibold text-primary">
                          {req.asset_id}
                        </span>
                        <span className="truncate text-[11px] text-muted">
                          {req.ticket_ref ? `${req.ticket_ref} · ` : ""}
                          {req.reason}
                        </span>
                      </div>
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                    </div>
                  );
                })}
              </div>
            </DataState>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
