"use client";

import React, { useState } from "react";
import { Network, Plus, RefreshCw, ShieldAlert, Trash2 } from "lucide-react";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  useCreateEdgeNodeMutation,
  useDeleteEdgeNodeMutation,
  useEdgeNodesQuery,
  useRevokeEdgeNodeMutation,
  useRotateEdgeNodeTokenMutation,
} from "@/hooks/useAirlockQueries";
import type { EdgeNodeEnrolledResponse } from "@/lib/api";

function edgeStatusVariant(status: string): "success" | "warning" | "danger" | "default" {
  switch (status) {
    case "online":
      return "success";
    case "enrolled":
      return "warning";
    case "revoked":
      return "danger";
    default:
      return "default";
  }
}

export function AdminEdgeConnectorsCard() {
  const { data: nodes = [], isLoading, error } = useEdgeNodesQuery();
  const createEdgeNode = useCreateEdgeNodeMutation();
  const rotateToken = useRotateEdgeNodeTokenMutation();
  const revokeEdgeNode = useRevokeEdgeNodeMutation();
  const deleteEdgeNode = useDeleteEdgeNodeMutation();

  const [name, setName] = useState("");
  const [zone, setZone] = useState("ot-substation");
  const [ltreePrefix, setLtreePrefix] = useState("eigenia.ot");
  const [allowedCidrsText, setAllowedCidrsText] = useState("");
  const [latestEnrollment, setLatestEnrollment] = useState<EdgeNodeEnrolledResponse | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  async function handleEnroll(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");
    setStatusMsg("");
    const allowed_cidrs = allowedCidrsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      const enrolled = await createEdgeNode.mutateAsync({
        name: name.trim(),
        zone: zone.trim(),
        ltree_prefix: ltreePrefix.trim() || "eigenia",
        allowed_cidrs,
      });
      setLatestEnrollment(enrolled);
      setStatusMsg(`Enrolled outbound airlock-edge connector '${enrolled.node.name}'.`);
      setName("");
      setAllowedCidrsText("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleRotate(nodeId: string) {
    setErrorMsg("");
    setStatusMsg("");
    try {
      const rotated = await rotateToken.mutateAsync(nodeId);
      setLatestEnrollment(rotated);
      setStatusMsg(`Rotated token for edge connector '${rotated.node.name}'. Previous tunnel severed.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleRevoke(nodeId: string) {
    setErrorMsg("");
    setStatusMsg("");
    try {
      const revoked = await revokeEdgeNode.mutateAsync(nodeId);
      setStatusMsg(`Revoked edge connector '${revoked.name}' and closed active streams.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleDelete(nodeId: string) {
    setErrorMsg("");
    setStatusMsg("");
    try {
      await deleteEdgeNode.mutateAsync(nodeId);
      setStatusMsg(`Deleted edge connector '${nodeId}'.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <Card className="border-hairline bg-surface">
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
        <div className="flex items-center gap-2">
          <Network className="size-4 text-accent" />
          <CardTitle className="text-sm font-semibold">
            Outbound airlock-edge OT Connectors ({nodes.length})
          </CardTitle>
        </div>
        <Badge variant="accent">TLS/443 Zero-Inbound-Port</Badge>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-xs text-muted">
          Deploy inside air-gapped substations or Purdues L0-L3 DMZs. Connectors dial outbound over
          WebSocket TLS/443 with no inbound firewall rules required.
        </p>

        {errorMsg && (
          <Alert variant="destructive">
            <AlertDescription>{errorMsg}</AlertDescription>
          </Alert>
        )}
        {statusMsg && (
          <Alert>
            <AlertDescription>{statusMsg}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={(e) => void handleEnroll(e)} className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <Field>
            <FieldLabel>Connector Name</FieldLabel>
            <Input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Substation Bravo Edge"
            />
          </Field>
          <Field>
            <FieldLabel>Security Zone</FieldLabel>
            <Select value={zone} onValueChange={setZone}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ot-scada">ot-scada</SelectItem>
                <SelectItem value="ot-substation">ot-substation</SelectItem>
                <SelectItem value="ot-safety">ot-safety</SelectItem>
                <SelectItem value="cloud">cloud</SelectItem>
                <SelectItem value="corp">corp</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel>ltree Scope Prefix</FieldLabel>
            <Input
              value={ltreePrefix}
              onChange={(e) => setLtreePrefix(e.target.value)}
              placeholder="eigenia.ot.substation_b"
            />
          </Field>
          <Field>
            <FieldLabel>Allowed OT CIDRs (optional CSV)</FieldLabel>
            <Input
              value={allowedCidrsText}
              onChange={(e) => setAllowedCidrsText(e.target.value)}
              placeholder="10.20.0.0/16, 172.16.4.12"
            />
          </Field>
          <div className="md:col-span-2 lg:col-span-4 flex justify-end">
            <Button type="submit" disabled={createEdgeNode.isPending}>
              <Plus className="size-3.5" data-icon="inline-start" />
              {createEdgeNode.isPending ? "Enrolling..." : "Enroll Outbound Edge Connector"}
            </Button>
          </div>
        </form>

        {latestEnrollment && (
          <div className="flex flex-col gap-2 rounded-lg border border-accent/40 bg-panel p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-primary">
                One-Time Enrollment Secret ({latestEnrollment.node.id})
              </span>
              <Badge variant="warning">Shown Once</Badge>
            </div>
            <div className="rounded border border-hairline bg-surface p-2 font-mono text-[11px] break-all">
              AIRLOCK_EDGE_TOKEN={latestEnrollment.enrollment_token}
            </div>
            <div className="rounded border border-hairline bg-surface p-2 font-mono text-[11px] break-all">
              {latestEnrollment.docker_command}
            </div>
            <div className="rounded border border-hairline bg-surface p-2 font-mono text-[11px] break-all">
              {latestEnrollment.cli_command}
            </div>
          </div>
        )}

        <DataState
          isLoading={isLoading}
          error={error}
          isEmpty={nodes.length === 0}
          emptyLabel="No outbound airlock-edge connectors enrolled yet."
        >
          <div className="grid gap-3 md:grid-cols-2">
            {nodes.map((node) => (
              <div
                key={node.id}
                className="flex flex-col gap-2 rounded-lg border border-hairline bg-panel p-3 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-primary">{node.name}</p>
                    <p className="font-mono text-[11px] text-muted">{node.id}</p>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <Badge variant={edgeStatusVariant(node.status)}>{node.status}</Badge>
                    <Badge variant="default">{node.zone}</Badge>
                    <Badge variant="accent">{node.active_streams} streams</Badge>
                  </div>
                </div>
                <div className="flex flex-wrap gap-3 font-mono text-[11px] text-muted">
                  <span>prefix={node.ltree_prefix}</span>
                  {node.remote_addr && <span>peer={node.remote_addr}</span>}
                  {node.agent_version && <span>v{node.agent_version}</span>}
                </div>
                {node.allowed_cidrs.length > 0 && (
                  <p className="font-mono text-[11px] text-muted">
                    allow={node.allowed_cidrs.join(", ")}
                  </p>
                )}
                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={rotateToken.isPending}
                    onClick={() => void handleRotate(node.id)}
                  >
                    <RefreshCw className="size-3.5" data-icon="inline-start" />
                    Rotate Token
                  </Button>
                  {node.status !== "revoked" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={revokeEdgeNode.isPending}
                      onClick={() => void handleRevoke(node.id)}
                    >
                      <ShieldAlert className="size-3.5" data-icon="inline-start" />
                      Revoke
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={deleteEdgeNode.isPending}
                    onClick={() => void handleDelete(node.id)}
                  >
                    <Trash2 className="size-3.5" data-icon="inline-start" />
                    Delete
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </DataState>
      </CardContent>
    </Card>
  );
}
