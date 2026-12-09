"use client";

import React, { useEffect, useState } from "react";
import { Activity, Key, LockKeyhole, RefreshCw, Settings2, ShieldAlert, Trash2, Upload } from "lucide-react";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { AdminAiProvidersCard } from "@/components/admin/AdminAiProvidersCard";
import { AdminFipsCard } from "@/components/admin/AdminFipsCard";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  useAdminDiagnosticsQuery,
  useAdminSettingsQuery,
  useCaCertsQuery,
  useDeleteCaCertMutation,
  useHealthQuery,
  useRotateSshCaMutation,
  useRotateSshHostKeyMutation,
  useUpdateAdminSettingsMutation,
  useUploadCaCertMutation,
} from "@/hooks/useAirlockQueries";

function isSecretKey(key: string, maskedSecrets: string[]): boolean {
  if (maskedSecrets.includes(key)) return true;
  return /(_token|_api_key|_password|_shared_key|_signing_key)/i.test(key);
}

export function AdminSettingsPanel() {
  const settingsQuery = useAdminSettingsQuery();
  const updateSettings = useUpdateAdminSettingsMutation();
  const caCertsQuery = useCaCertsQuery();
  const healthQuery = useHealthQuery();
  const uploadCaCert = useUploadCaCertMutation();
  const deleteCaCert = useDeleteCaCertMutation();
  const diagnosticsQuery = useAdminDiagnosticsQuery();
  const rotateHostKey = useRotateSshHostKeyMutation();
  const rotateSshCa = useRotateSshCaMutation();

  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [dirtyKeys, setDirtyKeys] = useState<Record<string, boolean>>({});
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const [certName, setCertName] = useState("");
  const [certPem, setCertPem] = useState("");
  const [certNotice, setCertNotice] = useState<string | null>(null);
  const [certError, setCertError] = useState<string | null>(null);

  const [diagNotice, setDiagNotice] = useState<string | null>(null);
  const [diagError, setDiagError] = useState<string | null>(null);

  const categories = settingsQuery.data?.categories ?? {};
  const maskedSecrets = settingsQuery.data?.masked_secrets ?? [];
  const caCerts = caCertsQuery.data ?? [];
  const diag = diagnosticsQuery.data ?? null;
  const health = healthQuery.data ?? null;

  useEffect(() => {
    if (!settingsQuery.data?.categories) return;
    const flat: Record<string, string> = {};
    for (const entries of Object.values(settingsQuery.data.categories)) {
      for (const [k, v] of Object.entries(entries)) {
        if (Array.isArray(v)) {
          flat[k] = v.join(", ");
        } else if (v === null || v === undefined) {
          flat[k] = "";
        } else {
          flat[k] = String(v);
        }
      }
    }
    setDrafts(flat);
    setDirtyKeys({});
  }, [settingsQuery.data]);

  const handleFieldChange = (key: string, value: string) => {
    setDrafts((prev) => ({ ...prev, [key]: value }));
    setDirtyKeys((prev) => ({ ...prev, [key]: true }));
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsNotice(null);
    setSettingsError(null);

    const changed: Record<string, unknown> = {};
    for (const [key, isDirty] of Object.entries(dirtyKeys)) {
      if (!isDirty) continue;
      const val = drafts[key] ?? "";
      if (isSecretKey(key, maskedSecrets) && val === "***") continue;
      changed[key] = val;
    }

    if (Object.keys(changed).length === 0) {
      setSettingsNotice("No modified settings to save.");
      return;
    }

    try {
      const res = await updateSettings.mutateAsync(changed);
      setSettingsNotice(
        `Saved ${res.updated.length} setting(s). Hot-reloaded: ${
          res.hot_reloaded.length > 0 ? res.hot_reloaded.join(", ") : "persisted"
        }.`
      );
      setDirtyKeys({});
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : "Failed to save runtime settings.");
    }
  };

  const handleUploadCert = async (e: React.FormEvent) => {
    e.preventDefault();
    setCertNotice(null);
    setCertError(null);
    if (!certName.trim() || !certPem.includes("BEGIN CERTIFICATE")) {
      setCertError("Provide a certificate label and valid X.509 PEM bundle (BEGIN CERTIFICATE).");
      return;
    }
    try {
      const created = await uploadCaCert.mutateAsync({
        name: certName.trim(),
        pem_bundle: certPem.trim(),
        enabled: true,
      });
      setCertName("");
      setCertPem("");
      setCertNotice(`Installed CA certificate ${created.name} (sha256: ${created.sha256.slice(0, 12)}...).`);
    } catch (err) {
      setCertError(err instanceof Error ? err.message : "Failed to upload CA certificate.");
    }
  };

  const handleDeleteCert = async (certId: string) => {
    setCertNotice(null);
    setCertError(null);
    try {
      await deleteCaCert.mutateAsync(certId);
      setCertNotice(`Removed CA certificate ${certId}.`);
    } catch (err) {
      setCertError(err instanceof Error ? err.message : "Failed to delete CA certificate.");
    }
  };

  const handleRotateHostKey = async () => {
    setDiagNotice(null);
    setDiagError(null);
    try {
      const res = await rotateHostKey.mutateAsync();
      setDiagNotice(`Rotated SSH gateway Ed25519 host key: ${res.ssh_host_fingerprint}`);
    } catch (err) {
      setDiagError(err instanceof Error ? err.message : "Failed to rotate SSH host key.");
    }
  };

  const handleRotateSshCa = async () => {
    setDiagNotice(null);
    setDiagError(null);
    try {
      const res = await rotateSshCa.mutateAsync();
      setDiagNotice(`Rotated SSH User CA key (${res.ssh_ca_public_key.slice(0, 36)}...).`);
    } catch (err) {
      setDiagError(err instanceof Error ? err.message : "Failed to rotate SSH User CA.");
    }
  };

  return (
    <AirlockPanel
      icon={<Settings2 className="size-4 text-dutchOrange" />}
      title="Settings, Trusted Certificates & System Health"
      description="Configure platform integrations, AI providers, trusted certificates, and view infrastructure health."
      badges={<Badge variant={health?.status === "ok" ? "success" : "accent"}>Runtime Settings</Badge>}
    >
      <div className="flex flex-col gap-6">
        <Card id="system-health">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Activity className="size-4 text-dutchOrange" />
                System Health &amp; Key Custody
              </CardTitle>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={rotateHostKey.isPending}
                  onClick={() => void handleRotateHostKey()}
                >
                  <RefreshCw className="size-3.5" data-icon="inline-start" />
                  Rotate SSH Host Key
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={rotateSshCa.isPending}
                  onClick={() => void handleRotateSshCa()}
                >
                  <Key className="size-3.5" data-icon="inline-start" />
                  Rotate SSH User CA
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="gap-3">
            {diagError && (
              <Alert variant="destructive">
                <AlertDescription>{diagError}</AlertDescription>
              </Alert>
            )}
            {diagNotice && (
              <Alert variant="info">
                <AlertDescription>{diagNotice}</AlertDescription>
              </Alert>
            )}
            <DataState
              isLoading={diagnosticsQuery.isLoading}
              error={diagnosticsQuery.error}
              onRetry={() => diagnosticsQuery.refetch()}
            >
              {diag && (
                <div className="grid gap-3 md:grid-cols-4">
                  <div className="rounded border border-hairline bg-subtle p-3 text-xs">
                    <span className="text-muted">Release & SBOM</span>
                    <p className="mt-1 font-mono font-semibold text-primary">
                      v{diag.version} · {diag.sbom_components} pkgs
                    </p>
                    <p className="text-[11px] text-muted">
                      license_violations={diag.sbom_violations}
                    </p>
                  </div>
                  <div className="rounded border border-hairline bg-subtle p-3 text-xs">
                    <span className="text-muted">Live Telemetry &amp; Guards</span>
                    <p className="mt-1 font-mono font-semibold text-primary">
                      active={diag.active_sessions} · queue={diag.telemetry_queue_depth}
                    </p>
                    <p className="text-[11px] text-muted">
                      db={health?.postgres.healthy ? `${health.postgres.latency_ms}ms` : "pending"} ·
                      cache={health?.redis.healthy ? `${health.redis.latency_ms}ms` : "pending"}
                    </p>
                  </div>
                  <div className="rounded border border-hairline bg-subtle p-3 text-xs md:col-span-2">
                    <span className="text-muted">SSH Host Fingerprint & CA</span>
                    <p className="mt-1 truncate font-mono text-[11px] text-primary">
                      host={diag.ssh_host_fingerprint || "unavailable"}
                    </p>
                    <p className="truncate font-mono text-[11px] text-muted">
                      ca={diag.ssh_ca_public_key || "unavailable"}
                    </p>
                  </div>
                </div>
              )}
            </DataState>
          </CardContent>
        </Card>

        <AdminFipsCard />

        <AdminAiProvidersCard />

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <LockKeyhole className="size-4 text-dutchOrange" />
              Runtime Settings (Masked Secrets)
            </CardTitle>
          </CardHeader>
          <CardContent className="gap-4">
            <DataState
              isLoading={settingsQuery.isLoading}
              error={settingsQuery.error}
              isEmpty={Object.keys(categories).length === 0}
              emptyLabel="No runtime settings categories returned."
              onRetry={() => settingsQuery.refetch()}
            >
              <form onSubmit={handleSaveSettings} className="flex flex-col gap-5">
                {Object.entries(categories)
                  .filter(([category]) => category !== "ai")
                  .map(([category, fields]) => (
                  <div
                    key={category}
                    className="flex flex-col gap-3 rounded-md border border-hairline bg-subtle p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wide text-primary">
                        {category}
                      </span>
                      <Badge variant="default">{Object.keys(fields).length} keys</Badge>
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      {Object.entries(fields).map(([key, rawValue]) => {
                        const secret = isSecretKey(key, maskedSecrets);
                        const isBool = typeof rawValue === "boolean";
                        const currentStr = drafts[key] ?? "";
                        return (
                          <Field key={key}>
                            <FieldLabel className="font-mono text-[11px]">{key}</FieldLabel>
                            {isBool ? (
                              <Button
                                type="button"
                                size="sm"
                                variant={currentStr === "true" ? "default" : "outline"}
                                onClick={() =>
                                  handleFieldChange(key, currentStr === "true" ? "false" : "true")
                                }
                              >
                                {currentStr === "true" ? "Enabled (true)" : "Disabled (false)"}
                              </Button>
                            ) : (
                              <Input
                                type={secret ? "password" : "text"}
                                value={currentStr}
                                placeholder={secret ? "*** (unchanged)" : ""}
                                onChange={(e) => handleFieldChange(key, e.target.value)}
                              />
                            )}
                          </Field>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <div className="flex items-center gap-2">
                  <Button type="submit" disabled={updateSettings.isPending}>
                    Save & Hot-Reload Settings
                  </Button>
                </div>
              </form>
            </DataState>

            {settingsError && (
              <Alert variant="destructive">
                <AlertDescription>{settingsError}</AlertDescription>
              </Alert>
            )}
            {settingsNotice && (
              <Alert variant="info">
                <AlertDescription>{settingsNotice}</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <ShieldAlert className="size-4 text-dutchOrange" />
              Trusted CA Certificates
            </CardTitle>
          </CardHeader>
          <CardContent className="gap-4">
            <form onSubmit={handleUploadCert} className="flex flex-col gap-3">
              <div className="grid gap-3 md:grid-cols-3">
                <Field>
                  <FieldLabel>Certificate Bundle Label</FieldLabel>
                  <Input
                    placeholder="Eigenia Internal Root CA"
                    value={certName}
                    onChange={(e) => setCertName(e.target.value)}
                  />
                </Field>
                <Field className="md:col-span-2">
                  <FieldLabel>X.509 PEM Bundle</FieldLabel>
                  <Textarea
                    rows={3}
                    className="font-mono text-xs"
                    placeholder="-----BEGIN CERTIFICATE-----&#10;...&#10;-----END CERTIFICATE-----"
                    value={certPem}
                    onChange={(e) => setCertPem(e.target.value)}
                  />
                </Field>
              </div>
              <div>
                <Button type="submit" size="sm" disabled={uploadCaCert.isPending}>
                  <Upload className="size-3.5" data-icon="inline-start" />
                  Install CA Certificate
                </Button>
              </div>
            </form>

            {certError && (
              <Alert variant="destructive">
                <AlertDescription>{certError}</AlertDescription>
              </Alert>
            )}
            {certNotice && (
              <Alert variant="info">
                <AlertDescription>{certNotice}</AlertDescription>
              </Alert>
            )}

            <DataState
              isLoading={caCertsQuery.isLoading}
              error={caCertsQuery.error}
              isEmpty={caCerts.length === 0}
              emptyLabel="No custom enterprise CA certificates installed."
              onRetry={() => caCertsQuery.refetch()}
            >
              <div className="grid gap-2 md:grid-cols-2">
                {caCerts.map((cert) => (
                  <div
                    key={cert.id}
                    className="flex items-center justify-between gap-2 rounded border border-hairline bg-subtle p-3 text-xs"
                  >
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="font-semibold text-primary">{cert.name}</span>
                      <span className="truncate font-mono text-[10px] text-muted">
                        sha256: {cert.sha256}
                      </span>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={deleteCaCert.isPending}
                      onClick={() => void handleDeleteCert(cert.id)}
                    >
                      <Trash2 className="size-3.5" />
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
