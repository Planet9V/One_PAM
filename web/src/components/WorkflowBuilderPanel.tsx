"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  GitPullRequest,
  KeyRound,
  Layers,
  Play,
  Plus,
  Save,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Ticket,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
  useAssetsQuery,
  useDecideJitMutation,
  useJitRequestsQuery,
  useSubmitJitMutation,
  useTicketsQuery,
  useUpsertWorkflowMutation,
  useWorkflowsQuery,
} from "@/hooks/useAirlockQueries";
import {
  buildFourStageWorkflowPayload,
  type FourStageWorkflowDraft,
  friendlySiteName,
  simulateWorkflowSteps,
  WORKFLOW_TEMPLATES,
  type WorkflowStageId,
  workflowToFourStageDraft,
} from "@/lib/workflowStudio";

function jitStatusVariant(status: string): "success" | "warning" | "danger" | "info" | "default" {
  if (status === "approved") return "success";
  if (status === "pending") return "warning";
  if (status === "denied" || status === "revoked") return "danger";
  return "info";
}

const DEFAULT_DRAFT: FourStageWorkflowDraft = {
  id: "wf-ot-4eyes",
  name: "OT Maintenance 4-Eyes",
  zone: "ot-scada",
  require_ticket: true,
  require_mfa_step_up: true,
  require_dual_approval: true,
  chatops_channel: "#ot-approvals",
  ttl_minutes: 60,
  break_glass_auto_rotate: true,
};

export function WorkflowBuilderPanel() {
  const { t } = useLanguage();
  const { principal } = useAuth();
  const workflowsQuery = useWorkflowsQuery();
  const assetsQuery = useAssetsQuery();
  const jitQuery = useJitRequestsQuery();
  const ticketsQuery = useTicketsQuery("open");
  const upsertWorkflow = useUpsertWorkflowMutation();
  const submitJit = useSubmitJitMutation();
  const decideJit = useDecideJitMutation();

  const workflows = useMemo(() => workflowsQuery.data ?? [], [workflowsQuery.data]);
  const assets = useMemo(() => assetsQuery.data ?? [], [assetsQuery.data]);
  const openTickets = useMemo(() => ticketsQuery.data ?? [], [ticketsQuery.data]);

  const [selectedId, setSelectedId] = useState<string>("");
  const [draft, setDraft] = useState<FourStageWorkflowDraft>(DEFAULT_DRAFT);
  const [focusedStage, setFocusedStage] = useState<WorkflowStageId>("entry");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [testAssetId, setTestAssetId] = useState<string>("");
  const [testTicketRef, setTestTicketRef] = useState<string>("");
  const [testReason, setTestReason] = useState("Scheduled PLC maintenance check");

  const activeWorkflowId = selectedId || workflows[0]?.id || draft.id;
  const activeActor = principal?.username ?? "controls_engineer";
  const resolvedTestAsset = testAssetId || assets[0]?.id || "ast-plc-west";
  const resolvedTicketRef = testTicketRef || openTickets[0]?.ticket_ref || "";

  const simulationSteps = useMemo(() => simulateWorkflowSteps(draft), [draft]);

  const selectSavedWorkflow = (wfId: string) => {
    setSelectedId(wfId);
    const found = workflows.find((w) => w.id === wfId);
    if (found) {
      setDraft(workflowToFourStageDraft(found));
    }
    setStatusMessage(null);
    setErrorMessage(null);
  };

  const applyTemplate = (templateKey: string) => {
    const preset = WORKFLOW_TEMPLATES.find((item) => item.key === templateKey);
    if (!preset) return;
    const newId = `wf-${preset.key}-${String(Date.now()).slice(-4)}`;
    setSelectedId(newId);
    setDraft({
      id: newId,
      ...preset.draft,
    });
    setStatusMessage(`Loaded "${preset.label}" template. Customize stages below and click Save Workflow.`);
    setErrorMessage(null);
  };

  const handleCreateBlank = () => {
    const newId = `wf-custom-${String(Date.now()).slice(-4)}`;
    setSelectedId(newId);
    setDraft({
      ...DEFAULT_DRAFT,
      id: newId,
      name: "New Access Workflow",
    });
    setFocusedStage("entry");
    setStatusMessage("Started a fresh 4-stage workflow draft.");
    setErrorMessage(null);
  };

  const handleSaveWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const payload = buildFourStageWorkflowPayload(draft);
      const saved = await upsertWorkflow.mutateAsync(payload);
      setSelectedId(saved.id);
      setDraft(workflowToFourStageDraft(saved));
      setStatusMessage(`Saved "${saved.name}" — all 4 enforcement stages are now live.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to save workflow.");
    }
  };

  const handleSubmitDryTest = async () => {
    setStatusMessage(null);
    setErrorMessage(null);
    if (draft.require_ticket && !resolvedTicketRef.trim()) {
      setErrorMessage(
        "This workflow requires an open Work Order first. Create or link one in Work Orders before testing."
      );
      return;
    }
    try {
      const selectedAsset = assets.find((a) => a.id === resolvedTestAsset);
      await submitJit.mutateAsync({
        requester: activeActor,
        asset_id: resolvedTestAsset,
        zone: selectedAsset?.zone || draft.zone || "ot-scada",
        workflow_id: activeWorkflowId,
        ticket_ref: resolvedTicketRef.trim(),
        reason: testReason.trim() || "Workflow verification request",
      });
      setStatusMessage("Submitted live test request using this workflow.");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to submit test access request.");
    }
  };

  const stageCards: Array<{
    id: WorkflowStageId;
    num: number;
    title: string;
    icon: React.ReactNode;
    badge: string;
    tone: "success" | "warning" | "info";
  }> = [
    {
      id: "entry",
      num: 1,
      title: "Entry & Work Order",
      icon: <Ticket className="size-4 text-emerald-400" />,
      badge: draft.require_ticket ? "Work Order Required" : "Direct Entry",
      tone: draft.require_ticket ? "success" : "warning",
    },
    {
      id: "approvals",
      num: 2,
      title: "Approvals & Alerts",
      icon: <Bell className="size-4 text-dutchOrange" />,
      badge: draft.require_dual_approval ? "Dual Sign-Off" : "Single Approver",
      tone: draft.require_dual_approval ? "success" : "warning",
    },
    {
      id: "session",
      num: 3,
      title: "Session Window",
      icon: <Clock className="size-4 text-sky-400" />,
      badge: `${draft.ttl_minutes} min`,
      tone: "info",
    },
    {
      id: "exit",
      num: 4,
      title: "Exit & Rotation",
      icon: <KeyRound className="size-4 text-emerald-400" />,
      badge: draft.break_glass_auto_rotate ? "Auto-Rotate" : "Standard Close",
      tone: draft.break_glass_auto_rotate ? "success" : "info",
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Layers className="size-4 text-dutchOrange" />
                {t("workflowsTitle")}
              </CardTitle>
              <CardDescription>
                Pick a plant-ready template or customize each of the 4 human stages — no wiring diagrams required.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-60">
                <Select value={activeWorkflowId} onValueChange={selectSavedWorkflow}>
                  <SelectTrigger aria-label="Select existing workflow">
                    <SelectValue placeholder="Choose saved workflow" />
                  </SelectTrigger>
                  <SelectContent>
                    {workflows.map((wf) => (
                      <SelectItem key={wf.id} value={wf.id}>
                        {wf.name} · {friendlySiteName(wf.zone)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={handleCreateBlank}>
                <Plus className="mr-1.5 size-3.5" />
                New Workflow
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Quick-Start Templates */}
          <div>
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-secondary">
              <Sparkles className="size-3.5 text-dutchOrange" />
              Quick-Start Templates
            </div>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
              {WORKFLOW_TEMPLATES.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => applyTemplate(preset.key)}
                  className="flex flex-col items-start justify-between gap-2 rounded-lg border border-hairline bg-canvas/70 p-3 text-left transition hover:border-dutchOrange/60 hover:bg-subtle focus:outline-none focus:ring-2 focus:ring-dutchOrange/40 motion-reduce:transition-none"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-primary">{preset.label}</span>
                    <Badge variant={preset.badge === "Recommended" ? "success" : "info"}>
                      {preset.badge}
                    </Badge>
                  </div>
                  <p className="text-[11px] leading-relaxed text-secondary">{preset.summary}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Clickable 4-Stage Visual Pipeline Preview */}
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-secondary">
              4-Stage Access Pipeline Preview (Click a stage to focus)
            </div>
            <div className="grid gap-3 md:grid-cols-4">
              {stageCards.map((stage, idx) => {
                const isSelected = focusedStage === stage.id;
                return (
                  <button
                    key={stage.id}
                    type="button"
                    onClick={() => setFocusedStage(stage.id)}
                    className={`relative flex flex-col gap-2 rounded-lg border p-3 text-left backdrop-blur-md transition motion-reduce:transition-none ${
                      isSelected
                        ? "border-dutchOrange bg-dutchOrange/10 shadow-sm"
                        : "border-hairline bg-subtle/80 hover:border-primary/30"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                        {stage.icon}
                        {stage.num}. {stage.title}
                      </span>
                      {idx < stageCards.length - 1 && (
                        <ArrowRight className="hidden size-3.5 text-muted md:block" />
                      )}
                    </div>
                    <div>
                      <Badge variant={stage.tone}>{stage.badge}</Badge>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4-Stage Form */}
          <form onSubmit={handleSaveWorkflow} className="space-y-4">
            <div className="grid gap-3 md:grid-cols-3 rounded-lg border border-hairline bg-subtle/60 p-4">
              <Field>
                <FieldLabel htmlFor="wf-name">Workflow Name</FieldLabel>
                <Input
                  id="wf-name"
                  value={draft.name}
                  onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="OT Maintenance 4-Eyes"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="wf-zone">Facility / Scope</FieldLabel>
                <Select
                  value={draft.zone}
                  onValueChange={(value) => setDraft((prev) => ({ ...prev, zone: value }))}
                >
                  <SelectTrigger id="wf-zone">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ot-scada">Plant &amp; OT Operations</SelectItem>
                    <SelectItem value="corp-it">Enterprise Systems</SelectItem>
                    <SelectItem value="cloud-infra">Cloud Infrastructure</SelectItem>
                    <SelectItem value="*">All Protected Sites</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <div className="flex items-end justify-end">
                <Button type="submit" disabled={upsertWorkflow.isPending} className="w-full md:w-auto">
                  <Save className="mr-1.5 size-4" />
                  {upsertWorkflow.isPending ? "Saving..." : "Save 4-Stage Workflow"}
                </Button>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {/* Stage 1 */}
              <div
                className={`rounded-lg border p-4 transition motion-reduce:transition-none ${
                  focusedStage === "entry" ? "border-dutchOrange bg-canvas" : "border-hairline bg-canvas/70"
                }`}
              >
                <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold text-primary">
                  <Ticket className="size-4 text-dutchOrange" />
                  Stage 1 — Entry &amp; Work Order
                </h4>
                <div className="space-y-2.5 text-xs">
                  <label className="flex items-center justify-between gap-2 rounded border border-hairline bg-subtle px-3 py-2 cursor-pointer">
                    <div>
                      <div className="font-medium text-primary">Require verified Work Order</div>
                      <div className="text-[11px] text-secondary">
                        Engineers must link an open ticket or change order before requesting access.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={draft.require_ticket}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, require_ticket: e.target.checked }))
                      }
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 rounded border border-hairline bg-subtle px-3 py-2 cursor-pointer">
                    <div>
                      <div className="font-medium text-primary">Require MFA Step-Up</div>
                      <div className="text-[11px] text-secondary">
                        Verify a fresh MFA challenge before opening sensitive sessions.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={draft.require_mfa_step_up}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, require_mfa_step_up: e.target.checked }))
                      }
                    />
                  </label>
                </div>
              </div>

              {/* Stage 2 */}
              <div
                className={`rounded-lg border p-4 transition motion-reduce:transition-none ${
                  focusedStage === "approvals"
                    ? "border-dutchOrange bg-canvas"
                    : "border-hairline bg-canvas/70"
                }`}
              >
                <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold text-primary">
                  <ShieldCheck className="size-4 text-dutchOrange" />
                  Stage 2 — Approvals &amp; Notification
                </h4>
                <div className="space-y-2.5 text-xs">
                  <label className="flex items-center justify-between gap-2 rounded border border-hairline bg-subtle px-3 py-2 cursor-pointer">
                    <div>
                      <div className="font-medium text-primary">Require Dual (4-Eyes) Approval</div>
                      <div className="text-[11px] text-secondary">
                        Require two separate supervisors to approve before credentials unlock.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={draft.require_dual_approval}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, require_dual_approval: e.target.checked }))
                      }
                    />
                  </label>
                  <Field>
                    <FieldLabel htmlFor="wf-channel">Notification Channel</FieldLabel>
                    <Input
                      id="wf-channel"
                      value={draft.chatops_channel}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, chatops_channel: e.target.value }))
                      }
                      placeholder="#ot-approvals"
                    />
                  </Field>
                </div>
              </div>

              {/* Stage 3 */}
              <div
                className={`rounded-lg border p-4 transition motion-reduce:transition-none ${
                  focusedStage === "session" ? "border-dutchOrange bg-canvas" : "border-hairline bg-canvas/70"
                }`}
              >
                <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold text-primary">
                  <Clock className="size-4 text-dutchOrange" />
                  Stage 3 — Supervised Session Window
                </h4>
                <div className="space-y-3 text-xs">
                  <Field>
                    <FieldLabel htmlFor="wf-ttl">Maximum Session Duration (Minutes)</FieldLabel>
                    <div className="flex flex-wrap items-center gap-2">
                      {[15, 30, 60, 120, 240].map((mins) => (
                        <Button
                          key={mins}
                          type="button"
                          size="sm"
                          variant={draft.ttl_minutes === mins ? "default" : "outline"}
                          onClick={() => setDraft((prev) => ({ ...prev, ttl_minutes: mins }))}
                        >
                          {mins}m
                        </Button>
                      ))}
                      <Input
                        id="wf-ttl"
                        type="number"
                        min={5}
                        max={1440}
                        className="w-24"
                        value={draft.ttl_minutes}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            ttl_minutes: Math.max(5, Math.min(1440, Number(e.target.value) || 60)),
                          }))
                        }
                      />
                    </div>
                  </Field>
                  <p className="text-[11px] text-secondary">
                    Sessions record full terminal/screen activity and automatically terminate when the timer ends.
                  </p>
                </div>
              </div>

              {/* Stage 4 */}
              <div
                className={`rounded-lg border p-4 transition motion-reduce:transition-none ${
                  focusedStage === "exit" ? "border-dutchOrange bg-canvas" : "border-hairline bg-canvas/70"
                }`}
              >
                <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold text-primary">
                  <KeyRound className="size-4 text-dutchOrange" />
                  Stage 4 — Exit &amp; Credential Rotation
                </h4>
                <div className="space-y-2.5 text-xs">
                  <label className="flex items-center justify-between gap-2 rounded border border-hairline bg-subtle px-3 py-2 cursor-pointer">
                    <div>
                      <div className="font-medium text-primary">Auto-Rotate Credentials on Close</div>
                      <div className="text-[11px] text-secondary">
                        Flag and rotate vaulted credentials immediately when access ends or is revoked.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={draft.break_glass_auto_rotate}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          break_glass_auto_rotate: e.target.checked,
                        }))
                      }
                    />
                  </label>
                </div>
              </div>
            </div>
          </form>

          {errorMessage && (
            <Alert variant="destructive">
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          )}
          {statusMessage && (
            <Alert variant="info">
              <AlertDescription>{statusMessage}</AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* Dry-Run Simulator + Live Request Sandbox */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Play className="size-4 text-emerald-400" />
              Dry-Run Policy Simulator
            </CardTitle>
            <CardDescription>
              Exact step-by-step enforcement preview before you activate this workflow.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {simulationSteps.map((step) => (
              <div
                key={step.stage}
                className="flex items-start justify-between gap-3 rounded-lg border border-hairline bg-canvas/80 p-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="font-semibold text-primary flex items-center gap-1.5">
                    <CheckCircle2 className="size-3.5 text-emerald-400" />
                    {step.title}
                  </div>
                  <p className="text-secondary leading-relaxed">{step.outcome}</p>
                </div>
                <Badge
                  variant={
                    step.enforcement === "enforced"
                      ? "success"
                      : step.enforcement === "automatic"
                        ? "info"
                        : "default"
                  }
                >
                  {step.enforcement}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <GitPullRequest className="size-4 text-dutchOrange" />
              Live Workflow Request Queue ({jitQuery.data?.length ?? 0})
            </CardTitle>
            <CardDescription>
              Submit a real test access request or sign off pending windows right from the Studio.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-2 md:grid-cols-2">
              <Field>
                <FieldLabel>Target System</FieldLabel>
                <Select value={resolvedTestAsset} onValueChange={setTestAssetId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose target asset" />
                  </SelectTrigger>
                  <SelectContent>
                    {assets.map((asset) => (
                      <SelectItem key={asset.id} value={asset.id}>
                        {asset.name} · {friendlySiteName(asset.zone)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>Work Order Reference</FieldLabel>
                <Input
                  value={testTicketRef}
                  onChange={(e) => setTestTicketRef(e.target.value)}
                  placeholder={openTickets[0]?.ticket_ref || "WO-2026-0001"}
                />
              </Field>
            </div>
            <div className="flex gap-2">
              <Input
                value={testReason}
                onChange={(e) => setTestReason(e.target.value)}
                placeholder="Describe maintenance task..."
              />
              <Button
                type="button"
                size="sm"
                disabled={submitJit.isPending}
                onClick={handleSubmitDryTest}
              >
                <GitPullRequest className="mr-1.5 size-3.5" />
                Test Request
              </Button>
            </div>

            <DataState
              isLoading={workflowsQuery.isLoading || jitQuery.isLoading}
              error={workflowsQuery.error || jitQuery.error}
              onRetry={() => {
                workflowsQuery.refetch();
                jitQuery.refetch();
              }}
              isEmpty={(jitQuery.data ?? []).length === 0}
              emptyLabel="No access requests queued yet."
            >
              <div className="flex max-h-[240px] flex-col gap-2 overflow-y-auto pr-1">
                {(jitQuery.data ?? []).map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-col gap-1.5 rounded-md border border-hairline bg-subtle p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-primary">
                        {req.requester} → {req.asset_id}
                      </span>
                      <Badge variant={jitStatusVariant(req.status)}>
                        {req.status} ({req.approvers.length}/{req.approvals_required})
                      </Badge>
                    </div>
                    <p className="text-[11px] text-secondary">
                      {req.reason}
                      {req.ticket_ref ? ` · Work Order: ${req.ticket_ref}` : ""}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {req.status === "pending" && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={decideJit.isPending}
                            onClick={() =>
                              decideJit.mutate({
                                requestId: req.id,
                                approver: activeActor,
                                decision: "approve",
                              })
                            }
                          >
                            <Check className="mr-1 size-3" />
                            Approve ({req.approvers.length + 1}/{req.approvals_required})
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={decideJit.isPending}
                            onClick={() =>
                              decideJit.mutate({
                                requestId: req.id,
                                approver: activeActor,
                                decision: "deny",
                              })
                            }
                          >
                            <XCircle className="mr-1 size-3" />
                            Deny
                          </Button>
                        </>
                      )}
                      {req.status === "approved" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={decideJit.isPending}
                          onClick={() =>
                            decideJit.mutate({
                              requestId: req.id,
                              approver: activeActor,
                              decision: "revoke",
                            })
                          }
                        >
                          <ShieldOff className="mr-1 size-3" />
                          Revoke &amp; Close
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </DataState>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
