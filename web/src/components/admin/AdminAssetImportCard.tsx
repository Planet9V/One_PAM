"use client";

import React, { useState } from "react";
import { CheckCircle2, DatabaseBackup, Eye, UploadCloud } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import {
  useCommitAssetImportMutation,
  useImporterSourcesQuery,
  useImportRunsQuery,
  usePreviewAssetImportMutation,
} from "@/hooks/useAirlockQueries";
import type { ImportPreviewRequestPayload, ImportPreviewResult, ImportSourceKind } from "@/lib/api";

export function AdminAssetImportCard() {
  const { data: sources = [] } = useImporterSourcesQuery();
  const { data: runs = [] } = useImportRunsQuery();
  const previewImport = usePreviewAssetImportMutation();
  const commitImport = useCommitAssetImportMutation();

  const [source, setSource] = useState<ImportSourceKind>("claroty");
  const [endpointUrl, setEndpointUrl] = useState("");
  const [apiToken, setApiToken] = useState("");
  const [defaultZone, setDefaultZone] = useState("ot-scada");
  const [defaultGateway, setDefaultGateway] = useState("native-ssh-gateway");
  const [rawInput, setRawInput] = useState("");
  const [previewResult, setPreviewResult] = useState<ImportPreviewResult | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const activePreset = sources.find((s) => s.id === source);

  function buildRequestPayload(): ImportPreviewRequestPayload {
    const base: ImportPreviewRequestPayload = {
      source,
      default_zone: defaultZone.trim() || "ot-scada",
      default_gateway: defaultGateway.trim() || "native-ssh-gateway",
    };
    if (endpointUrl.trim()) {
      base.endpoint_url = endpointUrl.trim();
      if (apiToken.trim()) {
        base.api_token = apiToken.trim();
      }
      return base;
    }
    const trimmed = rawInput.trim();
    if (source === "csv") {
      base.csv_text = trimmed;
      return base;
    }
    if (trimmed) {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        base.payload = parsed as Record<string, unknown>[];
      } else if (parsed && typeof parsed === "object") {
        base.payload = parsed as Record<string, unknown>;
      } else {
        throw new Error("Payload must be a JSON object or array.");
      }
    }
    return base;
  }

  async function handlePreview() {
    setErrorMsg("");
    setStatusMsg("");
    try {
      const req = buildRequestPayload();
      const res = await previewImport.mutateAsync(req);
      setPreviewResult(res);
      setStatusMsg(
        `Dry-run preview: ${res.created_count} new, ${res.updated_count} updates, ${res.nodes_to_create.length} new hierarchy nodes.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleCommit() {
    setErrorMsg("");
    setStatusMsg("");
    try {
      const req = buildRequestPayload();
      const res = await commitImport.mutateAsync(req);
      setPreviewResult(res);
      setStatusMsg(
        `Committed ${res.source} import: ${res.created_count} created, ${res.updated_count} updated into AssetStore.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <Card className="border-hairline bg-surface">
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
        <div className="flex items-center gap-2">
          <DatabaseBackup className="size-4 text-accent" />
          <CardTitle className="text-sm font-semibold">
            Read-Only OT Discovery &amp; CMDB Importers
          </CardTitle>
        </div>
        <Badge variant="success">Zero Active Network Scanning</Badge>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-xs text-muted">
          Ingest inventory passively from Claroty, Dragos, Nozomi, NetBox, ServiceNow CMDB, CSV, or
          JSON with dry-run diff preview before writing to the ltree hierarchy.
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

        <div className="grid gap-3 md:grid-cols-3">
          <Field>
            <FieldLabel>Inventory Source</FieldLabel>
            <Select value={source} onValueChange={(v) => setSource(v as ImportSourceKind)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="claroty">Claroty CTD / xDome</SelectItem>
                <SelectItem value="dragos">Dragos Platform</SelectItem>
                <SelectItem value="nozomi">Nozomi Vantage / Guardian</SelectItem>
                <SelectItem value="netbox">NetBox DCIM / IPAM</SelectItem>
                <SelectItem value="servicenow">ServiceNow CMDB</SelectItem>
                <SelectItem value="csv">CSV Asset Export</SelectItem>
                <SelectItem value="json">JSON Asset Export</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel>Default Zone</FieldLabel>
            <Input
              value={defaultZone}
              onChange={(e) => setDefaultZone(e.target.value)}
              placeholder="ot-scada"
            />
          </Field>
          <Field>
            <FieldLabel>Default Gateway</FieldLabel>
            <Input
              value={defaultGateway}
              onChange={(e) => setDefaultGateway(e.target.value)}
              placeholder="native-ssh-gateway"
            />
          </Field>
        </div>

        {activePreset && (
          <div className="rounded border border-hairline bg-panel px-3 py-2 text-[11px] text-muted">
            <span className="font-semibold text-primary">{activePreset.label}:</span>{" "}
            {activePreset.notes} ({activePreset.default_endpoint_hint})
          </div>
        )}

        {source !== "csv" && source !== "json" && (
          <div className="grid gap-3 md:grid-cols-2">
            <Field>
              <FieldLabel>Read-Only API Endpoint URL (optional for HTTPS pull)</FieldLabel>
              <Input
                value={endpointUrl}
                onChange={(e) => setEndpointUrl(e.target.value)}
                placeholder={activePreset?.default_endpoint_hint ?? "https://..."}
              />
            </Field>
            <Field>
              <FieldLabel>Read-Only API Token (not persisted)</FieldLabel>
              <Input
                type="password"
                value={apiToken}
                onChange={(e) => setApiToken(e.target.value)}
                placeholder={activePreset?.auth_header_hint ?? "Bearer ..."}
              />
            </Field>
          </div>
        )}

        <Field>
          <FieldLabel>
            {source === "csv"
              ? "Paste CSV Rows (name,address,zone,protocols,site,platform)"
              : "Or Paste Export JSON Payload"}
          </FieldLabel>
          <Textarea
            rows={4}
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            placeholder={
              source === "csv"
                ? "name,address,zone,protocols,site,platform\nSubstation-PLC-1,10.20.1.15,ot-substation,ssh|modbus,substation_a,SEL-451"
                : '{"assets": [{"name": "HMI-Primary", "ip": "10.20.2.10", "site": "plant_north", "ports": [443, 22]}]}'
            }
            className="font-mono text-xs"
          />
        </Field>

        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={previewImport.isPending || commitImport.isPending}
            onClick={() => void handlePreview()}
          >
            <Eye className="size-3.5" data-icon="inline-start" />
            {previewImport.isPending ? "Previewing..." : "Dry-Run Preview"}
          </Button>
          <Button
            type="button"
            disabled={commitImport.isPending || previewImport.isPending}
            onClick={() => void handleCommit()}
          >
            <UploadCloud className="size-3.5" data-icon="inline-start" />
            {commitImport.isPending ? "Importing..." : "Commit Import"}
          </Button>
        </div>

        {previewResult && (
          <div className="flex flex-col gap-2 rounded-lg border border-hairline bg-panel p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-primary">
                <CheckCircle2 className="size-4 text-accent" />
                <span>
                  {previewResult.dry_run ? "Dry-Run Preview" : "Committed"} ({previewResult.source})
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                <Badge variant="success">{previewResult.created_count} create</Badge>
                <Badge variant="warning">{previewResult.updated_count} update</Badge>
                <Badge variant="accent">{previewResult.nodes_to_create.length} new nodes</Badge>
              </div>
            </div>
            {previewResult.warnings.length > 0 && (
              <p className="text-[11px] text-amber-500">
                Warnings: {previewResult.warnings.join(" | ")}
              </p>
            )}
            <div className="max-h-48 overflow-y-auto divide-y divide-hairline">
              {previewResult.assets.map((item) => (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <div>
                    <span className="font-semibold text-primary">{item.name}</span>{" "}
                    <span className="font-mono text-[11px] text-muted">
                      ({item.address}) · {item.node_path}
                    </span>
                  </div>
                  <div className="flex gap-1">
                    <Badge variant={item.action === "create" ? "success" : "warning"}>
                      {item.action}
                    </Badge>
                    <Badge variant="default">{item.zone}</Badge>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {runs.length > 0 && (
          <div className="flex flex-col gap-1.5 border-t border-hairline pt-3 text-xs">
            <p className="font-semibold text-primary">Recent Import Runs ({runs.length})</p>
            <div className="grid gap-1.5">
              {runs.slice(0, 5).map((run) => (
                <div
                  key={run.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-hairline bg-panel px-2.5 py-1.5 text-[11px]"
                >
                  <span className="font-mono text-primary">
                    {run.source} ({run.mode}) by {run.actor}
                  </span>
                  <div className="flex flex-wrap gap-1">
                    <Badge variant={run.dry_run ? "warning" : "success"}>
                      {run.dry_run ? "dry-run" : "committed"}
                    </Badge>
                    <Badge variant="default">
                      +{run.created_count} / ~{run.updated_count}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
