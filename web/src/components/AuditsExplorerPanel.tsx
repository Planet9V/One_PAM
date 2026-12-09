"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, Download, FileArchive, ShieldCheck } from "lucide-react";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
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
  useAuditEventsQuery,
  useAuditVerifyQuery,
  useStorageFilesQuery,
} from "@/hooks/useAirlockQueries";
import {
  ComplianceFramework,
  downloadAuditExportUrl,
  exportComplianceBundle,
  storageFileDownloadUrl,
} from "@/lib/api";

const FRAMEWORKS: ComplianceFramework[] = [
  "NIS2",
  "ISO27001",
  "SOC2",
  "NERC_CIP",
  "IEC62443",
  "AWIA_EPA",
];

export function AuditsExplorerPanel() {
  const verifyQuery = useAuditVerifyQuery();
  const eventsQuery = useAuditEventsQuery();
  const filesQuery = useStorageFilesQuery();

  const [framework, setFramework] = useState<ComplianceFramework>("NIS2");
  const [searchText, setSearchText] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("__all__");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [previewBundle, setPreviewBundle] = useState<Record<string, unknown> | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportLoading, setExportLoading] = useState(false);

  const events = eventsQuery.data ?? [];
  const files = filesQuery.data ?? [];
  const chainStatus = verifyQuery.data ?? null;

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const ev of events) {
      if (ev.event_category) set.add(ev.event_category);
    }
    return Array.from(set).sort();
  }, [events]);

  const filteredEvents = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return events.filter((ev) => {
      if (categoryFilter !== "__all__" && ev.event_category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        ev.action.toLowerCase().includes(q) ||
        ev.actor.toLowerCase().includes(q) ||
        ev.target.toLowerCase().includes(q) ||
        ev.zone.toLowerCase().includes(q) ||
        ev.event_hash.toLowerCase().includes(q)
      );
    });
  }, [events, categoryFilter, searchText]);

  const handlePreviewBundle = async () => {
    setExportError(null);
    setExportLoading(true);
    try {
      const bundle = await exportComplianceBundle(framework);
      setPreviewBundle(bundle);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Failed to generate compliance bundle.");
    } finally {
      setExportLoading(false);
    }
  };

  return (
    <AirlockPanel
      icon={<ShieldCheck className="size-4 text-dutchOrange" />}
      title="Audit Chain Explorer, Compliance Exports & Encrypted Artifacts"
      description="Inspect HMAC/SHA-256 hash-chained audit events, export signed NIS2/NERC CIP/IEC 62443 bundles, and download verified session recordings."
      badges={
        chainStatus ? (
          <Badge variant={chainStatus.valid ? "success" : "danger"}>
            {chainStatus.valid ? "Chain Valid" : "Chain Tampered"} · {chainStatus.total_events} events
          </Badge>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Signed Compliance Evidence Export</CardTitle>
          </CardHeader>
          <CardContent className="gap-4">
            <div className="flex flex-wrap items-end gap-3">
              <Field className="w-56">
                <FieldLabel>Compliance Framework</FieldLabel>
                <Select
                  value={framework}
                  onValueChange={(v) => setFramework(v as ComplianceFramework)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FRAMEWORKS.map((fw) => (
                      <SelectItem key={fw} value={fw}>
                        {fw}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={exportLoading}
                onClick={() => void handlePreviewBundle()}
              >
                Preview Signed Bundle
              </Button>
              <Button asChild type="button" size="sm">
                <a href={downloadAuditExportUrl(framework, "json")} download>
                  <Download className="size-3.5" data-icon="inline-start" />
                  Download Signed JSON
                </a>
              </Button>
            </div>

            {chainStatus && (
              <div className="flex flex-wrap items-center gap-2 rounded border border-hairline bg-subtle p-3 text-xs">
                <CheckCircle2 className="size-4 text-success" />
                <span className="text-secondary">
                  Audit chain verified · Latest seal:{" "}
                  <span className="font-mono text-primary">
                    {chainStatus.head_hash.slice(0, 16)}…
                  </span>
                </span>
              </div>
            )}

            {exportError && (
              <Alert variant="destructive">
                <AlertDescription>{exportError}</AlertDescription>
              </Alert>
            )}

            {previewBundle && (
              <pre className="max-h-56 overflow-auto rounded border border-hairline bg-subtle p-3 font-mono text-[11px] text-secondary">
                {JSON.stringify(previewBundle, null, 2)}
              </pre>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">
              Hash-Chained Audit Ledger ({filteredEvents.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="gap-4">
            <div className="grid gap-3 md:grid-cols-3">
              <Input
                placeholder="Filter by actor, action, zone, target, or hash..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                className="md:col-span-2"
              />
              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger>
                  <SelectValue placeholder="All Categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">All Categories</SelectItem>
                  {categories.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <DataState
              isLoading={eventsQuery.isLoading}
              error={eventsQuery.error}
              isEmpty={filteredEvents.length === 0}
              emptyLabel="No matching audit events recorded."
              onRetry={() => eventsQuery.refetch()}
            >
              <div className="flex flex-col gap-2">
                {filteredEvents.slice(0, 50).map((ev) => {
                  const isOpen = expandedId === ev.id;
                  return (
                    <div
                      key={ev.id}
                      className="flex flex-col gap-2 rounded border border-hairline bg-subtle p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="accent">{ev.event_category}</Badge>
                          <span className="font-mono font-semibold text-primary">{ev.action}</span>
                          <span className="text-muted">
                            actor={ev.actor} · target={ev.target} · zone={ev.zone}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] text-muted">{ev.occurred_at}</span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setExpandedId(isOpen ? null : ev.id)}
                          >
                            {isOpen ? (
                              <ChevronDown className="size-3.5" />
                            ) : (
                              <ChevronRight className="size-3.5" />
                            )}
                            Payload
                          </Button>
                        </div>
                      </div>
                      <span className="truncate font-mono text-[10px] text-muted">
                        prev={ev.prev_hash.slice(0, 14)} → hash={ev.event_hash}
                      </span>
                      {isOpen && (
                        <pre className="overflow-auto rounded border border-hairline bg-surface p-2 font-mono text-[11px] text-secondary">
                          {JSON.stringify(ev.payload, null, 2)}
                        </pre>
                      )}
                    </div>
                  );
                })}
              </div>
            </DataState>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <FileArchive className="size-4 text-dutchOrange" />
              Encrypted Storage Artifacts & Quarantine ({files.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <DataState
              isLoading={filesQuery.isLoading}
              error={filesQuery.error}
              isEmpty={files.length === 0}
              emptyLabel="No encrypted recordings or SFTP artifacts stored yet."
              onRetry={() => filesQuery.refetch()}
            >
              <div className="grid gap-2 md:grid-cols-2">
                {files.map((f) => (
                  <div
                    key={f.id}
                    className="flex items-center justify-between gap-2 rounded border border-hairline bg-subtle p-3 text-xs"
                  >
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate font-mono font-semibold text-primary">
                        {f.object_key}
                      </span>
                      <span className="truncate font-mono text-[10px] text-muted">
                        {f.size_bytes}B · sha256={f.sha256.slice(0, 16)}...
                      </span>
                    </div>
                    <Button asChild type="button" size="sm" variant="outline">
                      <a href={storageFileDownloadUrl(f.object_key)} download>
                        <Download className="size-3.5" data-icon="inline-start" />
                        Download
                      </a>
                    </Button>
                  </div>
                ))}
              </div>
            </DataState>
          </CardContent>
        </Card>
      </div>
    </AirlockPanel>
  );
}
