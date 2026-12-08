"use client";

import React, { useState } from "react";
import { Building2, Plus, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  useCreateFleetNodeMutation,
  useDeleteFleetNodeMutation,
  useFleetSummaryQuery,
  usePollAllFleetNodesMutation,
  usePollFleetNodeMutation,
} from "@/hooks/useAirlockQueries";

function fleetStatusVariant(status: string): "success" | "warning" | "danger" | "default" {
  switch (status) {
    case "healthy":
      return "success";
    case "degraded":
      return "warning";
    case "unreachable":
      return "danger";
    default:
      return "default";
  }
}

export function FleetDashboardPanel() {
  const summaryQuery = useFleetSummaryQuery();
  const createNode = useCreateFleetNodeMutation();
  const deleteNode = useDeleteFleetNodeMutation();
  const pollOne = usePollFleetNodeMutation();
  const pollAll = usePollAllFleetNodesMutation();

  const [name, setName] = useState("");
  const [region, setRegion] = useState("us-central");
  const [sector, setSector] = useState("electric_coop");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiToken, setApiToken] = useState("");
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const summary = summaryQuery.data;
  const nodes = summary?.nodes ?? [];

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setNotice("");
    setErrorMsg("");
    try {
      const created = await createNode.mutateAsync({
        name: name.trim(),
        region: region.trim() || "us-central",
        sector: sector.trim() || "electric_coop",
        base_url: baseUrl.trim(),
        api_token: apiToken.trim(),
      });
      setNotice(`Registered member co-op / site '${created.name}'.`);
      setName("");
      setBaseUrl("");
      setApiToken("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  async function handlePollAll() {
    setNotice("");
    setErrorMsg("");
    try {
      const res = await pollAll.mutateAsync();
      setNotice(
        `Polled ${res.total_nodes} Airlock sites: ${res.healthy_nodes} healthy, ${res.fips_compliant_nodes} FIPS compliant.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <AirlockPanel
      icon={<Building2 className="size-4 text-dutchOrange" />}
      title="G&T Co-op & MSSP Multi-Node Fleet Dashboard"
      description="Monitor 10-50 isolated single-tenant Eigenia Airlock deployments across member cooperatives or MSSP customers from one read-only fleet plane."
      badges={
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="accent">{summary?.total_nodes ?? 0} Sites</Badge>
          <Badge variant="success">{summary?.healthy_nodes ?? 0} Healthy</Badge>
          <Badge variant="info">{summary?.fips_compliant_nodes ?? 0} FIPS 140-3</Badge>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pollAll.isPending}
            onClick={() => void handlePollAll()}
          >
            <RefreshCw className="size-3.5" data-icon="inline-start" />
            {pollAll.isPending ? "Polling Fleet..." : "Poll All Sites"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="rounded border border-hairline bg-subtle p-3 text-xs">
            <span className="text-muted">Managed Sites</span>
            <p className="mt-1 font-mono text-base font-semibold text-primary">
              {summary?.total_nodes ?? 0}
            </p>
          </div>
          <div className="rounded border border-hairline bg-subtle p-3 text-xs">
            <span className="text-muted">Healthy / Unreachable</span>
            <p className="mt-1 font-mono text-base font-semibold text-primary">
              {summary?.healthy_nodes ?? 0} / {summary?.unreachable_nodes ?? 0}
            </p>
          </div>
          <div className="rounded border border-hairline bg-subtle p-3 text-xs">
            <span className="text-muted">Active Sessions Across Fleet</span>
            <p className="mt-1 font-mono text-base font-semibold text-primary">
              {summary?.total_active_sessions ?? 0}
            </p>
          </div>
          <div className="rounded border border-hairline bg-subtle p-3 text-xs">
            <span className="text-muted">Online airlock-edge Nodes</span>
            <p className="mt-1 font-mono text-base font-semibold text-primary">
              {summary?.total_edge_nodes_online ?? 0}
            </p>
          </div>
        </div>

        {errorMsg && (
          <Alert variant="destructive">
            <AlertDescription>{errorMsg}</AlertDescription>
          </Alert>
        )}
        {notice && (
          <Alert>
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Plus className="size-4 text-dutchOrange" />
              Register Isolated Single-Tenant Site
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleRegister(e)} className="grid gap-3 md:grid-cols-5">
              <Field>
                <FieldLabel>Site / Co-op Name</FieldLabel>
                <Input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Valley Electric Co-op"
                />
              </Field>
              <Field>
                <FieldLabel>Region</FieldLabel>
                <Input
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  placeholder="us-central"
                />
              </Field>
              <Field>
                <FieldLabel>Sector</FieldLabel>
                <Input
                  value={sector}
                  onChange={(e) => setSector(e.target.value)}
                  placeholder="electric_coop"
                />
              </Field>
              <Field>
                <FieldLabel>Control Plane Base URL</FieldLabel>
                <Input
                  required
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="https://valley-airlock.coop.local"
                />
              </Field>
              <Field>
                <FieldLabel>Read-Only Token (AES-GCM Sealed)</FieldLabel>
                <Input
                  type="password"
                  value={apiToken}
                  onChange={(e) => setApiToken(e.target.value)}
                  placeholder="Optional viewer JWT"
                />
              </Field>
              <div className="md:col-span-5 flex justify-end">
                <Button type="submit" disabled={createNode.isPending}>
                  <Plus className="size-3.5" data-icon="inline-start" />
                  {createNode.isPending ? "Registering..." : "Add Fleet Site"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <DataState
          isLoading={summaryQuery.isLoading}
          error={summaryQuery.error}
          isEmpty={nodes.length === 0}
          emptyLabel="No member cooperative or MSSP sites registered yet."
          onRetry={() => summaryQuery.refetch()}
        >
          <div className="grid gap-3 md:grid-cols-2">
            {nodes.map((node) => (
              <div
                key={node.id}
                className="flex flex-col gap-2 rounded-lg border border-hairline bg-subtle p-3 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-primary">{node.name}</p>
                    <p className="font-mono text-[11px] text-muted">{node.base_url}</p>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <Badge variant={fleetStatusVariant(node.status)}>{node.status}</Badge>
                    {node.fips_enabled && (
                      <Badge variant="success">
                        <ShieldCheck className="mr-1 size-3" />
                        FIPS
                      </Badge>
                    )}
                    {node.version && <Badge variant="default">v{node.version}</Badge>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-3 font-mono text-[11px] text-muted">
                  <span>region={node.region}</span>
                  <span>sector={node.sector}</span>
                  <span>sessions={node.active_sessions}</span>
                  <span>edge={node.edge_nodes_online}</span>
                </div>
                {node.last_error && (
                  <p className="font-mono text-[11px] text-amber-500">{node.last_error}</p>
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pollOne.isPending}
                    onClick={() => void pollOne.mutateAsync(node.id)}
                  >
                    <RefreshCw className="size-3.5" data-icon="inline-start" />
                    Poll Site
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={deleteNode.isPending}
                    onClick={() => void deleteNode.mutateAsync(node.id)}
                  >
                    <Trash2 className="size-3.5" data-icon="inline-start" />
                    Remove
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </DataState>
      </div>
    </AirlockPanel>
  );
}
