"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Cpu,
  ExternalLink,
  ShieldCheck,
  Sparkles,
  Terminal,
  Ticket,
  UserCheck,
  Users,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  useActiveSessionsQuery,
  useAssetsQuery,
  useJitRequestsQuery,
  useMetaQuery,
  useSessionsQuery,
  useTicketsQuery,
} from "@/hooks/useAirlockQueries";
import {
  PERSONA_WORKSPACES,
  type PersonaId,
  resolvePersonaWorkspace,
} from "@/lib/workflowStudio";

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
  const ticketsQuery = useTicketsQuery("all");
  const metaQuery = useMetaQuery();

  const [previewPersona, setPreviewPersona] = useState<PersonaId | null>(null);

  const isDemoMode =
    Boolean(metaQuery.data?.demo_sandbox) || metaQuery.data?.production_mode === false;
  const activePersona = resolvePersonaWorkspace(principal?.role, previewPersona);

  const assets = assetsQuery.data ?? [];
  const requests = requestsQuery.data ?? [];
  const activeSessions = activeSessionsQuery.data ?? [];
  const recordedSessions = sessionsQuery.data ?? [];
  const openTickets = (ticketsQuery.data ?? []).filter((t) => t.status !== "closed");
  const pendingRequests = requests.filter((r) => r.status === "pending");

  const hasLabHmi = assets.some((a) => a.id === "ast-lab-hmi");
  const hasLabRtac = assets.some((a) => a.id === "ast-lab-rtac");
  const showVirtualLab = hasLabHmi || hasLabRtac || Boolean(metaQuery.data?.demo_sandbox);

  return (
    <div className="space-y-6">
      {/* Persona Header Banner */}
      <div className="rounded-xl border border-hairline bg-subtle/80 p-5 backdrop-blur-md">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="accent">{activePersona.badge}</Badge>
              <Badge variant="info">{activePersona.title}</Badge>
              {previewPersona && (
                <Badge variant="warning">Previewing Persona</Badge>
              )}
              <span className="text-xs text-muted">
                Signed in as {principal?.username ?? "operator"} ({principal?.role ?? "Operator"})
              </span>
            </div>
            <h1 className="text-lg font-semibold text-primary">
              Welcome, {activePersona.title}
            </h1>
            <p className="max-w-2xl text-sm text-secondary">{activePersona.tagline}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenAssistant && (
              <Button type="button" size="sm" variant="outline" onClick={onOpenAssistant}>
                <Sparkles className="mr-1.5 size-3.5 text-dutchOrange" />
                Ask Concierge Crew
              </Button>
            )}
            <Button asChild size="sm">
              <Link href={activePersona.quickActions[0]?.href ?? "/workspace"}>
                {activePersona.quickActions[0]?.label ?? "Open Workspace"}
                <ArrowRight className="ml-1.5 size-3.5" />
              </Link>
            </Button>
          </div>
        </div>

        {/* 8-Persona Switcher (Demo / Evaluation Preview) */}
        {isDemoMode && (
          <div className="mt-4 border-t border-hairline pt-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">
                <Users className="size-3.5 text-dutchOrange" />
                Preview Workspace As Persona
              </span>
              {previewPersona && (
                <button
                  type="button"
                  onClick={() => setPreviewPersona(null)}
                  className="text-[11px] font-medium text-link hover:underline"
                >
                  Reset to my role ({principal?.role ?? "Operator"})
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PERSONA_WORKSPACES.map((p) => {
                const selected = p.id === activePersona.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPreviewPersona(p.id)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition motion-reduce:transition-none ${
                      selected
                        ? "border-dutchOrange bg-dutchOrange/15 text-primary"
                        : "border-hairline bg-surface/70 text-secondary hover:border-dutchOrange/50 hover:text-primary"
                    }`}
                  >
                    {p.title}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Key Operational Counters */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="bg-surface/80 backdrop-blur-md">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Managed Systems</span>
              <Cpu className="size-4 text-dutchOrange" />
            </CardDescription>
            <CardTitle className="text-2xl">{assets.length}</CardTitle>
          </CardHeader>
          <CardContent>
            <Link href="/workspace" className="text-xs text-link hover:underline">
              Connect or share a session →
            </Link>
          </CardContent>
        </Card>

        <Card className="bg-surface/80 backdrop-blur-md">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Active Work Orders</span>
              <Ticket className="size-4 text-emerald-400" />
            </CardDescription>
            <CardTitle className="text-2xl">{openTickets.length}</CardTitle>
          </CardHeader>
          <CardContent>
            <Link href="/tickets" className="text-xs text-link hover:underline">
              Manage work orders &amp; dispatches →
            </Link>
          </CardContent>
        </Card>

        <Card className="bg-surface/80 backdrop-blur-md">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Pending Approvals</span>
              <UserCheck className="size-4 text-amber-400" />
            </CardDescription>
            <CardTitle className="text-2xl">{pendingRequests.length}</CardTitle>
          </CardHeader>
          <CardContent>
            <Link href="/approvals" className="text-xs text-link hover:underline">
              {pendingRequests.length > 0 ? "Review waiting requests →" : "Approval queue clear →"}
            </Link>
          </CardContent>
        </Card>

        <Card className="bg-surface/80 backdrop-blur-md">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Active / Recorded</span>
              <Activity className="size-4 text-sky-400" />
            </CardDescription>
            <CardTitle className="text-2xl">
              {activeSessions.length} <span className="text-sm font-normal text-muted">/ {recordedSessions.length}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Link href="/sessions" className="text-xs text-link hover:underline">
              Review recordings &amp; alerts →
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* Persona Checklist + Quick Actions */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7 bg-surface/80 backdrop-blur-md">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ClipboardList className="size-4 text-dutchOrange" />
              {activePersona.title} Priority Playbook
            </CardTitle>
            <CardDescription>
              Clear tasks focused on your daily responsibilities without clutter.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {activePersona.checklist.map((step, i) => (
              <div
                key={step}
                className="flex items-start gap-2.5 rounded-lg border border-hairline bg-subtle px-3 py-2.5 text-sm"
              >
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-400" />
                <span className="text-primary">
                  <span className="mr-1.5 font-semibold text-muted">{i + 1}.</span>
                  {step}
                </span>
              </div>
            ))}

            <div className="flex flex-wrap gap-2 pt-2">
              {activePersona.quickActions.map((action) => (
                <Button
                  key={action.label}
                  asChild
                  size="sm"
                  variant={action.tone === "primary" ? "default" : "outline"}
                >
                  <Link href={action.href}>
                    {action.label}
                    <ArrowRight className="ml-1.5 size-3.5" />
                  </Link>
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Live Virtual SCADA Lab Quick-Launch OR Vendor Airlock Preview */}
        <Card className="lg:col-span-5 bg-surface/80 backdrop-blur-md">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              {activePersona.id === "vendor_preview" ? (
                <>
                  <ShieldCheck className="size-4 text-emerald-400" />
                  Isolated Vendor Airlock Guarantee
                </>
              ) : (
                <>
                  <Terminal className="size-4 text-dutchOrange" />
                  {showVirtualLab ? "Live Virtual Substation Lab" : "Recommended Workspaces"}
                </>
              )}
            </CardTitle>
            <CardDescription>
              {activePersona.id === "vendor_preview"
                ? "External contractors only ever see a locked single-target portal."
                : showVirtualLab
                  ? "Interactive HMI, Modbus RTAC, and substation terminal targets."
                  : "Jump directly to the tools tailored for this persona."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {activePersona.id === "vendor_preview" ? (
              <div className="space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
                <div className="font-semibold text-primary">Zero Lateral Movement Exposure</div>
                <p className="text-secondary leading-relaxed">
                  Invited vendors enter their 6-digit pass code on a standalone Airlock URL.
                  They receive an HttpOnly guest cookie pinned to one session window and cannot
                  browse assets, tickets, settings, or audit logs.
                </p>
                <Button asChild size="sm" className="mt-1">
                  <Link href="/workspace">
                    Issue New Vendor Pass
                    <ArrowRight className="ml-1.5 size-3.5" />
                  </Link>
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                {showVirtualLab && (
                  <div className="rounded-lg border border-hairline bg-subtle p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-primary">Substation HMI &amp; SCADA Lab</span>
                      <Badge variant="success">Live Targets</Badge>
                    </div>
                    <p className="text-secondary">
                      Open a supervised browser session or test command guardrails against substation assets.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button asChild size="sm">
                        <Link href="/workspace">
                          Launch Console
                          <ArrowRight className="ml-1.5 size-3.5" />
                        </Link>
                      </Button>
                      <Button asChild size="sm" variant="outline">
                        <Link href="/fleet">
                          View Lab Assets
                          <ExternalLink className="ml-1.5 size-3" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 pt-1">
                  {activePersona.recommendedTabs.slice(0, 6).map((tabId) => (
                    <Link
                      key={tabId}
                      href={tabId === "overview" ? "/" : tabId === "admin" ? "/admin/settings" : `/${tabId}`}
                      className="flex items-center justify-between rounded-md border border-hairline bg-surface px-2.5 py-2 font-medium text-primary transition hover:border-dutchOrange/60 motion-reduce:transition-none"
                    >
                      <span className="capitalize">{tabId}</span>
                      <ArrowRight className="size-3 text-muted" />
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
