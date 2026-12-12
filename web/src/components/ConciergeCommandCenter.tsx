"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Bot,
  Check,
  Copy,
  ExternalLink,
  MessageSquarePlus,
  Send,
  Settings,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  useConciergeStatusQuery,
  useConciergeThreadDetailQuery,
  useConciergeThreadsQuery,
  useConfirmConciergeActionMutation,
  useCreateConciergeThreadMutation,
  useDeleteConciergeThreadMutation,
  useRejectConciergeActionMutation,
  useSendConciergeMessageMutation,
} from "@/hooks/useAirlockQueries";
import type { ConciergeSpecialistId } from "@/lib/api";
import { formatConciergeFields, formatConciergeToolLabel } from "@/lib/conciergeFormat";
import { classifySpotlightIntent } from "@/lib/workflowStudio";

const SPOTLIGHT_QUICK_PROMPTS = [
  "Invite Siemens Controls (field@siemens.example) to Water HMI for 45 min",
  "Create a work order for Substation North breaker check",
  "Summarize active sessions and audit chain health",
];

const QUICK_PROMPTS: Record<ConciergeSpecialistId, string[]> = {
  field_concierge: [
    "Create a work order for Pump 4 valve calibration on ast-plc-west",
    "Request access to ast-plc-west for scheduled PLC telemetry check",
    "Show open work orders and managed systems",
  ],
  dispatch_coordinator: [
    "Invite Siemens Controls (field@siemens.example) to ast-plc-west for 45 minutes",
    "Create a work order for urgent substation breaker inspection",
    "Approve oldest pending access request",
  ],
  policy_architect: [
    "Save a 4-stage OT workflow requiring work order, dual approval, and rotation",
    "Create a command safety guardrail blocking reboot and shutdown on ot-scada",
    "List current workflows and pending approvals",
  ],
  audit_investigator: [
    "Summarize active sessions and audit chain health",
    "List open work orders across plant zones",
    "Check pending access requests needing sign-off",
  ],
};

export function ConciergeCommandCenter({ compact = false }: { compact?: boolean }) {
  const statusQuery = useConciergeStatusQuery();
  const threadsQuery = useConciergeThreadsQuery();
  const createThread = useCreateConciergeThreadMutation();
  const deleteThread = useDeleteConciergeThreadMutation();
  const sendMessage = useSendConciergeMessageMutation();
  const confirmAction = useConfirmConciergeActionMutation();
  const rejectAction = useRejectConciergeActionMutation();

  const threads = useMemo(() => threadsQuery.data ?? [], [threadsQuery.data]);
  const [selectedThreadId, setSelectedThreadId] = useState<string>("");
  const [selectedSpecialist, setSelectedSpecialist] =
    useState<ConciergeSpecialistId>("field_concierge");
  const [newTitle, setNewTitle] = useState("");
  const [promptInput, setPromptInput] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  const activeThreadId = selectedThreadId || threads[0]?.thread_id || "";
  const detailQuery = useConciergeThreadDetailQuery(activeThreadId);
  const status = statusQuery.data;
  const specialists = status?.specialists ?? [];
  const detail = detailQuery.data;

  const isEnabled = status?.enabled !== false;

  const handleNewThread = async (specialist: ConciergeSpecialistId = selectedSpecialist) => {
    setActionError(null);
    const label = specialists.find((s) => s.id === specialist)?.name ?? "Concierge Session";
    try {
      const created = await createThread.mutateAsync({
        specialist,
        title: newTitle.trim() || `${label} · ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`,
      });
      setSelectedThreadId(created.thread_id);
      setSelectedSpecialist(created.specialist);
      setNewTitle("");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to start thread.");
    }
  };

  const handleSend = async (textOverride?: string) => {
    const content = (textOverride ?? promptInput).trim();
    if (!content) return;
    setActionError(null);
    try {
      const routedSpecialist = compact
        ? classifySpotlightIntent(content)
        : (detail?.thread.specialist ?? selectedSpecialist);
      let targetThreadId = activeThreadId;
      const matchingExisting = compact
        ? threads.find((thr) => thr.specialist === routedSpecialist)
        : undefined;

      if (compact) {
        if (!targetThreadId || detail?.thread.specialist !== routedSpecialist) {
          if (matchingExisting) {
            targetThreadId = matchingExisting.thread_id;
            setSelectedThreadId(targetThreadId);
            setSelectedSpecialist(routedSpecialist);
          } else {
            const created = await createThread.mutateAsync({
              specialist: routedSpecialist,
              title: content.slice(0, 48),
            });
            targetThreadId = created.thread_id;
            setSelectedThreadId(targetThreadId);
            setSelectedSpecialist(routedSpecialist);
          }
        }
      } else if (!targetThreadId) {
        const created = await createThread.mutateAsync({
          specialist: selectedSpecialist,
          title: content.slice(0, 48),
        });
        targetThreadId = created.thread_id;
        setSelectedThreadId(targetThreadId);
      }

      if (!textOverride) setPromptInput("");
      await sendMessage.mutateAsync({ threadId: targetThreadId, content });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to process message.");
    }
  };

  const activeSpecialistMeta =
    specialists.find((s) => s.id === (detail?.thread.specialist ?? selectedSpecialist)) ??
    specialists[0];

  return (
    <div className={compact ? "space-y-4" : "space-y-6"}>
      {/* Header (hidden in Spotlight compact mode) */}
      {!compact && (
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Bot className="size-4 text-dutchOrange" />
                Airlock Concierge Crew
                <Badge variant={isEnabled ? "success" : "warning"}>
                  {isEnabled ? "Agentic Mode Active" : "Disabled"}
                </Badge>
              </CardTitle>
              <CardDescription>
                Multi-session assistants running on{" "}
                <span className="font-medium text-primary">
                  {status?.provider === "disabled"
                    ? "built-in offline planner"
                    : `${status?.provider ?? "configured"} (${status?.model || "default"})`}
                </span>
                . Every state change waits for your confirmation.
              </CardDescription>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href="/admin/settings">
                <Settings className="mr-1.5 size-3.5" />
                AI &amp; Toggle Settings
              </Link>
            </Button>
          </div>
        </CardHeader>
      </Card>
      )}

      {!isEnabled && (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Airlock Concierge Crew is currently disabled in Admin Settings. Enable it under AI
              Providers to run multi-session operational workflows.
            </span>
            <Button asChild size="sm" variant="outline">
              <Link href="/admin/settings">Open Admin Settings</Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left Thread & Specialist Rail (hidden in Spotlight compact mode) */}
        {!compact && (
        <Card className="lg:col-span-4 flex flex-col">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Specialists &amp; Threads</CardTitle>
            <div className="grid grid-cols-2 gap-1.5 pt-2">
              {(specialists.length > 0
                ? specialists
                : [
                    { id: "field_concierge" as const, name: "Field Concierge", subtitle: "", focus_tools: [] },
                    { id: "dispatch_coordinator" as const, name: "Dispatch Coordinator", subtitle: "", focus_tools: [] },
                    { id: "policy_architect" as const, name: "Policy Architect", subtitle: "", focus_tools: [] },
                    { id: "audit_investigator" as const, name: "Audit Investigator", subtitle: "", focus_tools: [] },
                  ]
              ).map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => setSelectedSpecialist(sp.id)}
                  className={`rounded-md border px-2.5 py-1.5 text-left text-xs font-medium transition motion-reduce:transition-none ${
                    selectedSpecialist === sp.id
                      ? "border-dutchOrange bg-dutchOrange/15 text-primary"
                      : "border-hairline bg-canvas text-secondary hover:text-primary"
                  }`}
                >
                  {sp.name}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5 pt-2">
              <Input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Optional thread topic..."
                className="h-8 text-xs"
              />
              <Button
                type="button"
                size="sm"
                disabled={createThread.isPending}
                onClick={() => void handleNewThread(selectedSpecialist)}
              >
                <MessageSquarePlus className="mr-1 size-3.5" />
                New
              </Button>
            </div>
          </CardHeader>

          <CardContent className="flex-1 overflow-y-auto max-h-[420px] space-y-1.5">
            <DataState
              isLoading={threadsQuery.isLoading}
              error={threadsQuery.error}
              onRetry={() => threadsQuery.refetch()}
              isEmpty={threads.length === 0}
              emptyLabel="No active threads yet. Send a message or click New."
            >
              {threads.map((thr) => {
                const isActive = thr.thread_id === activeThreadId;
                return (
                  <div
                    key={thr.thread_id}
                    className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-xs ${
                      isActive
                        ? "border-dutchOrange bg-dutchOrange/10 text-primary"
                        : "border-hairline bg-subtle text-secondary hover:text-primary"
                    }`}
                  >
                    <button
                      type="button"
                      className="min-w-0 flex-1 text-left"
                      onClick={() => {
                        setSelectedThreadId(thr.thread_id);
                        setSelectedSpecialist(thr.specialist);
                      }}
                    >
                      <div className="truncate font-semibold">{thr.title}</div>
                      <div className="text-[10px] text-muted">{thr.specialist.replace("_", " ")}</div>
                    </button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-label={`Delete ${thr.title}`}
                      onClick={() => {
                        if (selectedThreadId === thr.thread_id) setSelectedThreadId("");
                        void deleteThread.mutateAsync(thr.thread_id);
                      }}
                    >
                      <Trash2 className="size-3" />
                    </Button>
                  </div>
                );
              })}
            </DataState>
          </CardContent>
        </Card>
        )}

        {/* Main Conversation & Action Cards */}
        <Card
          className={`${compact ? "lg:col-span-12 border-hairline/80 bg-black/40" : "lg:col-span-8"} flex flex-col`}
        >
          <CardHeader className="pb-3 border-b border-hairline">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-sm flex items-center gap-2">
                  <Sparkles className="size-4 text-dutchOrange" />
                  {compact
                    ? "What do you need to do?"
                    : detail?.thread.title || activeSpecialistMeta?.name || "Concierge Conversation"}
                </CardTitle>
                <CardDescription>
                  {compact
                    ? "Run any operational request in plain English — pause sessions, extend windows, invite a vendor, or check plant health."
                    : activeSpecialistMeta?.subtitle ||
                      "Ask a question or request an operational action below."}
                </CardDescription>
              </div>
              {!compact && detail?.thread.specialist && (
                <Badge variant="info">{detail.thread.specialist.replace("_", " ")}</Badge>
              )}
            </div>
          </CardHeader>

          <CardContent className="flex flex-1 flex-col gap-4 pt-4">
            {/* Quick-start prompt chips */}
            <div className="flex flex-wrap gap-1.5">
              {(compact
                ? SPOTLIGHT_QUICK_PROMPTS
                : (QUICK_PROMPTS[detail?.thread.specialist ?? selectedSpecialist] ?? [])
              ).map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={!isEnabled || sendMessage.isPending}
                  onClick={() => void handleSend(chip)}
                  className="rounded-full border border-hairline bg-subtle px-2.5 py-1 text-[11px] text-secondary transition hover:border-dutchOrange/60 hover:text-primary disabled:opacity-50"
                >
                  {chip}
                </button>
              ))}
            </div>

            {/* Messages Stream */}
            <div className="flex max-h-[340px] min-h-[180px] flex-col gap-2.5 overflow-y-auto rounded-lg border border-hairline bg-canvas/70 p-3">
              {!activeThreadId && (
                <p className="text-xs text-muted m-auto text-center max-w-md">
                  Choose a specialist or click one of the quick actions above to start your first
                  supervised Concierge session.
                </p>
              )}

              {(detail?.messages ?? []).map((msg) => (
                <div
                  key={msg.message_id}
                  className={`flex flex-col gap-1 rounded-lg px-3 py-2 text-xs ${
                    msg.sender === "user"
                      ? "ml-auto max-w-[85%] bg-action text-white"
                      : msg.sender === "system"
                        ? "border border-emerald-500/30 bg-emerald-500/10 text-primary"
                        : "mr-auto max-w-[90%] border border-hairline bg-subtle text-primary"
                  }`}
                >
                  <div className="whitespace-pre-wrap leading-relaxed">{msg.content}</div>
                  {msg.tool_calls && msg.tool_calls.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {msg.tool_calls.map((tc, i) => (
                        <Badge key={i} variant="default">
                          {formatConciergeToolLabel(tc.tool)} · {String(tc.count ?? tc.provider ?? "ok")}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Confirmation-Gated Mutation Action Cards */}
            {(detail?.actions ?? []).length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wide text-secondary flex items-center gap-1.5">
                  <ShieldAlert className="size-3.5 text-dutchOrange" />
                  Staged Operational Actions
                </div>
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {(detail?.actions ?? []).map((act) => (
                    <div
                      key={act.action_id}
                      className="rounded-lg border border-hairline bg-subtle p-3 text-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-primary">{act.title}</div>
                          {act.summary && <p className="text-secondary">{act.summary}</p>}
                        </div>
                        <Badge
                          variant={
                            act.status === "executed"
                              ? "success"
                              : act.status === "pending_confirmation"
                                ? "warning"
                                : "danger"
                          }
                        >
                          {act.status.replace("_", " ")}
                        </Badge>
                      </div>

                      {formatConciergeFields(act.args).length > 0 && (
                        <div className="grid gap-1.5 rounded bg-canvas px-3 py-2 text-[11px] sm:grid-cols-2">
                          {formatConciergeFields(act.args).map((field) => (
                            <div key={field.key} className="flex items-center justify-between gap-2">
                              <span className="text-muted">{field.label}</span>
                              <span className="truncate font-medium text-primary">{field.value}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {act.status === "pending_confirmation" && (
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={confirmAction.isPending}
                            onClick={async () => {
                              setActionError(null);
                              try {
                                await confirmAction.mutateAsync({
                                  actionId: act.action_id,
                                  threadId: act.thread_id,
                                });
                              } catch (err) {
                                setActionError(
                                  err instanceof Error ? err.message : "Action confirmation failed."
                                );
                              }
                            }}
                          >
                            <Check className="mr-1 size-3.5" />
                            Approve &amp; Execute
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={rejectAction.isPending}
                            onClick={() =>
                              void rejectAction.mutateAsync({
                                actionId: act.action_id,
                                threadId: act.thread_id,
                              })
                            }
                          >
                            <X className="mr-1 size-3.5" />
                            Cancel
                          </Button>
                        </div>
                      )}

                      {act.status === "executed" && formatConciergeFields(act.result).length > 0 && (
                        <div className="space-y-2 rounded border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-primary">
                          <div className="grid gap-1.5 sm:grid-cols-2">
                            {formatConciergeFields(act.result).map((field) => (
                              <div key={field.key} className="flex items-center justify-between gap-2">
                                <span className="text-secondary">{field.label}</span>
                                <span className="truncate font-semibold text-primary">
                                  {field.value}
                                </span>
                              </div>
                            ))}
                          </div>
                          {act.tool_name === "issue_vendor_pass" && Boolean(act.result.share_url) && (
                            <div className="flex flex-wrap items-center gap-2 border-t border-emerald-500/20 pt-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  void navigator.clipboard?.writeText(String(act.result.share_url))
                                }
                              >
                                <Copy className="mr-1 size-3" />
                                Copy Vendor Link
                              </Button>
                              {Boolean(act.result.verification_code) && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    void navigator.clipboard?.writeText(
                                      String(act.result.verification_code)
                                    )
                                  }
                                >
                                  <Copy className="mr-1 size-3" />
                                  Copy 6-Digit PIN
                                </Button>
                              )}
                              <Button asChild type="button" size="sm" variant="outline">
                                <a
                                  href={String(act.result.share_url)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  <ExternalLink className="mr-1 size-3" />
                                  Open Vendor Portal
                                </a>
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {actionError && (
              <Alert variant="destructive">
                <AlertDescription>{actionError}</AlertDescription>
              </Alert>
            )}

            {/* Prompt Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="flex gap-2"
            >
              <Input
                value={promptInput}
                disabled={!isEnabled || sendMessage.isPending}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder={
                  compact
                    ? "Type a command (e.g., extend clearwell window 15 minutes, invite Siemens vendor)..."
                    : "Ask Concierge to open a work order, request OT access, invite a vendor, or draft a policy..."
                }
              />
              <Button
                type="submit"
                disabled={!isEnabled || sendMessage.isPending || !promptInput.trim()}
              >
                <Send className="mr-1.5 size-3.5" />
                {sendMessage.isPending ? "Planning..." : "Send"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
