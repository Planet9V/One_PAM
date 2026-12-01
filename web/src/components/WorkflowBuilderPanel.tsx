"use client";

import React, { memo, useEffect, useMemo, useReducer, useState } from "react";
import { Edge, Handle, Node, NodeProps, Position } from "@xyflow/react";
import { Check, GitPullRequest, Plus, Redo2, ShieldOff, Undo2, Workflow, XCircle } from "lucide-react";
import { AirlockFlowCanvas } from "@/components/shared/AirlockFlowCanvas";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import {
  useAssetsQuery,
  useDecideJitMutation,
  useJitRequestsQuery,
  useSubmitJitMutation,
  useUpsertWorkflowMutation,
  useWorkflowsQuery,
} from "@/hooks/useAirlockQueries";
import type { JITRequestOut, WorkflowDefinition } from "@/lib/api";

const WorkflowNode = memo(({ data }: NodeProps<Node<{ label: string; stage: string }>>) => (
  <div className="flex w-[200px] flex-col gap-1 rounded-lg border-2 border-dutchOrange/70 bg-surface px-3 py-2 text-left shadow-card">
    <Handle type="target" position={Position.Left} className="!bg-dutchOrange" />
    <span className="font-mono text-[10px] uppercase text-dutchOrange">{data.stage}</span>
    <span className="text-xs font-semibold text-primary">{data.label}</span>
    <Handle type="source" position={Position.Right} className="!bg-dutchOrange" />
  </div>
));
WorkflowNode.displayName = "WorkflowNode";

const WORKFLOW_NODE_TYPES = { airlockWorkflow: WorkflowNode };

interface GraphHistoryState {
  past: WorkflowDefinition[];
  present: WorkflowDefinition | null;
  future: WorkflowDefinition[];
}

type GraphHistoryAction =
  | { type: "LOAD"; workflow: WorkflowDefinition }
  | { type: "ADD_STAGE"; label: string }
  | { type: "UNDO" }
  | { type: "REDO" };

function historyReducer(state: GraphHistoryState, action: GraphHistoryAction): GraphHistoryState {
  switch (action.type) {
    case "LOAD":
      return { past: [], present: action.workflow, future: [] };
    case "ADD_STAGE": {
      if (!state.present) return state;
      const idx = state.present.nodes.length + 1;
      const last = state.present.nodes[state.present.nodes.length - 1];
      const newNode = {
        id: `n${idx}`,
        type: "airlockWorkflow",
        position: { x: (last?.position.x ?? 40) + 250, y: 80 },
        data: { label: action.label, stage: "custom-gate" },
      };
      const newEdges = last
        ? [
            ...state.present.edges,
            { id: `e-${last.id}-${newNode.id}`, source: last.id, target: newNode.id, label: "Next" },
          ]
        : state.present.edges;
      const next: WorkflowDefinition = {
        ...state.present,
        nodes: [...state.present.nodes, newNode],
        edges: newEdges,
      };
      return { past: [...state.past, state.present], present: next, future: [] };
    }
    case "UNDO": {
      if (state.past.length === 0 || !state.present) return state;
      const previous = state.past[state.past.length - 1];
      return {
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future],
      };
    }
    case "REDO": {
      if (state.future.length === 0 || !state.present) return state;
      const next = state.future[0];
      return {
        past: [...state.past, state.present],
        present: next,
        future: state.future.slice(1),
      };
    }
    default:
      return state;
  }
}

function jitStatusVariant(status: JITRequestOut["status"]): "success" | "warning" | "danger" | "default" {
  switch (status) {
    case "approved":
      return "success";
    case "pending":
      return "warning";
    case "denied":
    case "revoked":
      return "danger";
    default:
      return "default";
  }
}

export function WorkflowBuilderPanel() {
  const { principal } = useAuth();
  const workflowsQuery = useWorkflowsQuery();
  const assetsQuery = useAssetsQuery();
  const jitQuery = useJitRequestsQuery();
  const upsertWorkflow = useUpsertWorkflowMutation();
  const submitJit = useSubmitJitMutation();
  const decideJit = useDecideJitMutation();

  const workflows = useMemo(() => workflowsQuery.data ?? [], [workflowsQuery.data]);
  const assets = useMemo(() => assetsQuery.data ?? [], [assetsQuery.data]);
  const [selectedWfId, setSelectedWfId] = useState<string>("wf-ot-4eyes");
  const [selectedAssetId, setSelectedAssetId] = useState<string>("ast:scada-hmi");
  const [ticketRef, setTicketRef] = useState<string>("");
  const [history, dispatch] = useReducer(historyReducer, {
    past: [],
    present: null,
    future: [],
  });
  const [newStageLabel, setNewStageLabel] = useState("SOC Compliance Sign-Off");
  const [jitReason, setJitReason] = useState("Inspect OT Substation PLC firmware alert");

  useEffect(() => {
    const active = workflows.find((w) => w.id === selectedWfId) ?? workflows[0];
    if (active) {
      dispatch({ type: "LOAD", workflow: active });
    }
  }, [workflows, selectedWfId]);

  useEffect(() => {
    if (assets.length > 0 && !assets.some((a) => a.id === selectedAssetId)) {
      setSelectedAssetId(assets[0].id);
    }
  }, [assets, selectedAssetId]);

  const activeWf = history.present;
  const activeActor = principal?.authenticated ? principal.username : "admin";
  const selectedAsset = assets.find((a) => a.id === selectedAssetId);

  const flowNodes: Node[] = useMemo(
    () =>
      (activeWf?.nodes ?? []).map((n) => ({
        id: n.id,
        type: n.type || "airlockWorkflow",
        position: n.position,
        data: n.data,
      })),
    [activeWf]
  );

  const flowEdges: Edge[] = useMemo(
    () =>
      (activeWf?.edges ?? []).map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.label,
        animated: true,
        style: { stroke: "#E05A10", strokeWidth: 2 },
      })),
    [activeWf]
  );

  const mutationError = upsertWorkflow.error || submitJit.error || decideJit.error;

  const handleSubmitJit = () => {
    if (!activeWf) return;
    const payload = {
      requester: activeActor,
      asset_id: selectedAsset?.id || selectedAssetId,
      zone: selectedAsset?.zone || activeWf.zone,
      workflow_id: activeWf.id,
      reason: jitReason,
      ...(ticketRef.trim() ? { ticket_ref: ticketRef.trim() } : {}),
    };
    submitJit.mutate(payload);
  };

  return (
    <AirlockPanel
      icon={<Workflow className="size-4 text-dutchOrange" />}
      title="Visual JIT Approval Workflow Builder & ChatOps Queue"
      description="Design drag-and-drop multi-stage approvals (4-Eyes, TOTP step-up, Break-Glass auto-rotate) sharing @xyflow/react with undo/redo."
      badges={
        activeWf && (
          <Badge variant="accent">
            {activeWf.ttl_minutes}m TTL · {activeWf.chatops_channel}
          </Badge>
        )
      }
      toolbarExtra={
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="w-56">
            <Select value={selectedWfId} onValueChange={setSelectedWfId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {workflows.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={history.past.length === 0}
            onClick={() => dispatch({ type: "UNDO" })}
          >
            <Undo2 className="size-3.5" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={history.future.length === 0}
            onClick={() => dispatch({ type: "REDO" })}
          >
            <Redo2 className="size-3.5" />
          </Button>
        </div>
      }
    >
      {mutationError && (
        <Alert variant="destructive" className="mb-3">
          <AlertDescription>
            {mutationError instanceof Error
              ? mutationError.message
              : "Workflow or JIT action failed."}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-3 lg:col-span-7">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={newStageLabel}
              onChange={(e) => setNewStageLabel(e.target.value)}
              placeholder="New approval stage name..."
              className="max-w-xs"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                newStageLabel.trim() && dispatch({ type: "ADD_STAGE", label: newStageLabel.trim() })
              }
            >
              <Plus className="size-3.5" data-icon="inline-start" />
              Add Stage
            </Button>
            {activeWf && (
              <Button
                type="button"
                size="sm"
                disabled={upsertWorkflow.isPending}
                onClick={() => upsertWorkflow.mutate(activeWf)}
              >
                Save Workflow DAG
              </Button>
            )}
          </div>

          <DataState
            isLoading={workflowsQuery.isLoading}
            error={workflowsQuery.error}
            onRetry={() => workflowsQuery.refetch()}
          >
            <AirlockFlowCanvas
              nodes={flowNodes}
              edges={flowEdges}
              nodeTypes={WORKFLOW_NODE_TYPES}
              heightClassName="h-[300px]"
            />
          </DataState>
        </div>

        <div className="flex flex-col gap-3 lg:col-span-5">
          <Field>
            <FieldLabel>Request JIT Elevation (ChatOps Slack/Teams Trigger)</FieldLabel>
            <div className="grid gap-2 sm:grid-cols-2">
              <Select value={selectedAssetId} onValueChange={setSelectedAssetId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select Target Asset" />
                </SelectTrigger>
                <SelectContent>
                  {assets.map((asset) => (
                    <SelectItem key={asset.id} value={asset.id}>
                      {asset.name} ({asset.zone})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                value={ticketRef}
                onChange={(e) => setTicketRef(e.target.value)}
                placeholder="Ticket Ref (e.g. CHG-1042)"
              />
            </div>
            <div className="flex gap-2">
              <Input
                value={jitReason}
                onChange={(e) => setJitReason(e.target.value)}
                placeholder="Justification..."
              />
              <Button
                type="button"
                size="sm"
                disabled={submitJit.isPending || !activeWf}
                onClick={handleSubmitJit}
              >
                <GitPullRequest className="size-3.5" data-icon="inline-start" />
                Request JIT
              </Button>
            </div>
          </Field>

          <DataState
            isLoading={jitQuery.isLoading}
            error={jitQuery.error}
            onRetry={() => jitQuery.refetch()}
            isEmpty={(jitQuery.data ?? []).length === 0}
            emptyLabel="No JIT requests queued yet. Submit a request above to test 4-eyes approval."
          >
            <div className="flex max-h-[250px] flex-col gap-2 overflow-y-auto pr-1">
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
                    {req.ticket_ref ? ` · ticket=${req.ticket_ref}` : ""}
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
                          <Check className="size-3" data-icon="inline-start" />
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
                          <XCircle className="size-3" data-icon="inline-start" />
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
                        <ShieldOff className="size-3" data-icon="inline-start" />
                        Revoke &amp; Kill
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </DataState>
        </div>
      </div>
    </AirlockPanel>
  );
}
