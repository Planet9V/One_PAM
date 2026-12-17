"use client";

import React, { useEffect, useState } from "react";
import {
  Activity,
  Bell,
  Key,
  LockKeyhole,
  Mail,
  RefreshCw,
  Send,
  Settings2,
  ShieldAlert,
  Smartphone,
  Ticket,
  Trash2,
  Upload,
} from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  useAdminDiagnosticsQuery,
  useAdminSettingsQuery,
  useCaCertsQuery,
  useDeleteCaCertMutation,
  useHealthQuery,
  useNotificationDeliveriesQuery,
  useRotateSshCaMutation,
  useRotateSshHostKeyMutation,
  useSendTestEmailMutation,
  useSendTestNtfyMutation,
  useTestItsmMutation,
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

  const deliveriesQuery = useNotificationDeliveriesQuery();
  const sendTestEmail = useSendTestEmailMutation();
  const sendTestNtfy = useSendTestNtfyMutation();
  const testItsm = useTestItsmMutation();
  const [testRecipient, setTestRecipient] = useState("");
  const [mailNotice, setMailNotice] = useState<string | null>(null);
  const [mailError, setMailError] = useState<string | null>(null);
  const [ntfyNotice, setNtfyNotice] = useState<string | null>(null);
  const [ntfyError, setNtfyError] = useState<string | null>(null);
  const [itsmResult, setItsmResult] = useState<{ ok: boolean; detail: string; provider: string } | null>(null);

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
                  .filter(([category]) => category !== "ai" && category !== "notifications")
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
              <Mail className="size-4 text-dutchOrange" />
              Email Delivery &amp; Ticketing Integration
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 md:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="mail-provider">Email Provider</FieldLabel>
                <Select
                  value={drafts.email_provider ?? "disabled"}
                  onValueChange={(val) => {
                    setDrafts((prev) => ({ ...prev, email_provider: val }));
                    setDirtyKeys((prev) => ({ ...prev, email_provider: true }));
                  }}
                >
                  <SelectTrigger id="mail-provider" aria-label="Email Provider">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="disabled">Disabled (record locally only)</SelectItem>
                    <SelectItem value="smtp">SMTP Server (STARTTLS / SSL)</SelectItem>
                    <SelectItem value="resend">Resend HTTPS API</SelectItem>
                    <SelectItem value="sendgrid">SendGrid HTTPS API</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="mail-from">From Address</FieldLabel>
                <Input
                  id="mail-from"
                  value={drafts.email_from ?? "airlock@eigenia.nl"}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDrafts((prev) => ({ ...prev, email_from: val }));
                    setDirtyKeys((prev) => ({ ...prev, email_from: true }));
                  }}
                  placeholder="airlock@eigenia.nl"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="mail-smtp-host">SMTP Host</FieldLabel>
                <Input
                  id="mail-smtp-host"
                  value={drafts.smtp_host ?? ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDrafts((prev) => ({ ...prev, smtp_host: val }));
                    setDirtyKeys((prev) => ({ ...prev, smtp_host: true }));
                  }}
                  placeholder="smtp.example.com"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="mail-smtp-port">SMTP Port</FieldLabel>
                <Input
                  id="mail-smtp-port"
                  value={drafts.smtp_port ?? "587"}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDrafts((prev) => ({ ...prev, smtp_port: val }));
                    setDirtyKeys((prev) => ({ ...prev, smtp_port: true }));
                  }}
                  placeholder="587"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="mail-smtp-user">SMTP Username</FieldLabel>
                <Input
                  id="mail-smtp-user"
                  value={drafts.smtp_username ?? ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDrafts((prev) => ({ ...prev, smtp_username: val }));
                    setDirtyKeys((prev) => ({ ...prev, smtp_username: true }));
                  }}
                  placeholder="apikey or username"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="mail-secret">
                  {(drafts.email_provider ?? "disabled") === "smtp" ? "SMTP Password" : "Email API Key"}
                </FieldLabel>
                <Input
                  id="mail-secret"
                  type="password"
                  value={
                    (drafts.email_provider ?? "disabled") === "smtp"
                      ? drafts.smtp_password ?? ""
                      : drafts.email_api_key ?? ""
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    const targetKey =
                      (drafts.email_provider ?? "disabled") === "smtp" ? "smtp_password" : "email_api_key";
                    setDrafts((prev) => ({ ...prev, [targetKey]: val }));
                    setDirtyKeys((prev) => ({ ...prev, [targetKey]: true }));
                  }}
                  placeholder="Leave blank to keep existing secret"
                />
              </Field>
            </div>

            <div className="flex flex-wrap items-end gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={updateSettings.isPending}
                onClick={async () => {
                  setMailNotice(null);
                  setMailError(null);
                  try {
                    const payload: Record<string, string> = {
                      email_provider: drafts.email_provider ?? "disabled",
                      email_from: drafts.email_from ?? "airlock@eigenia.nl",
                      smtp_host: drafts.smtp_host ?? "",
                      smtp_port: drafts.smtp_port ?? "587",
                      smtp_username: drafts.smtp_username ?? "",
                    };
                    if (dirtyKeys.smtp_password && drafts.smtp_password) {
                      payload.smtp_password = drafts.smtp_password;
                    }
                    if (dirtyKeys.email_api_key && drafts.email_api_key) {
                      payload.email_api_key = drafts.email_api_key;
                    }
                    await updateSettings.mutateAsync(payload);
                    setMailNotice("Saved email delivery settings and reloaded outbound notification service.");
                  } catch (err) {
                    setMailError(err instanceof Error ? err.message : "Failed to save email settings.");
                  }
                }}
              >
                Save Mail Settings
              </Button>

              <div className="flex flex-1 min-w-[220px] items-center gap-2">
                <Input
                  value={testRecipient}
                  onChange={(e) => setTestRecipient(e.target.value)}
                  placeholder="recipient@plant.example"
                  aria-label="Test email recipient"
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={sendTestEmail.isPending || !testRecipient.trim()}
                  onClick={async () => {
                    setMailNotice(null);
                    setMailError(null);
                    try {
                      const res = await sendTestEmail.mutateAsync(testRecipient.trim());
                      setMailNotice(`Test email (${res.provider}): ${res.status} — ${res.detail}`);
                    } catch (err) {
                      setMailError(err instanceof Error ? err.message : "Failed to send test email.");
                    }
                  }}
                >
                  <Send className="mr-1.5 size-3.5" />
                  Send Test Email
                </Button>
              </div>

              <Button
                type="button"
                variant="outline"
                disabled={testItsm.isPending}
                onClick={async () => {
                  setItsmResult(null);
                  try {
                    const res = await testItsm.mutateAsync();
                    setItsmResult({ ok: res.ok, detail: res.detail, provider: res.provider });
                  } catch (err) {
                    setItsmResult({
                      ok: false,
                      provider: drafts.ticket_provider ?? "airlock_builtin",
                      detail: err instanceof Error ? err.message : "Ticketing provider check failed.",
                    });
                  }
                }}
              >
                <Ticket className="mr-1.5 size-3.5" />
                Test Ticketing Provider
              </Button>
            </div>

            {mailError && (
              <Alert variant="destructive">
                <AlertDescription>{mailError}</AlertDescription>
              </Alert>
            )}
            {mailNotice && (
              <Alert variant="info">
                <AlertDescription>{mailNotice}</AlertDescription>
              </Alert>
            )}
            {itsmResult && (
              <Alert variant={itsmResult.ok ? "info" : "destructive"}>
                <AlertDescription>
                  Ticketing ({itsmResult.provider}): {itsmResult.detail}
                </AlertDescription>
              </Alert>
            )}

            <div className="space-y-2 border-t border-hairline pt-3">
              <div className="text-xs font-medium text-muted">Recent Outbound Notification Deliveries</div>
              {deliveriesQuery.data && deliveriesQuery.data.length > 0 ? (
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {deliveriesQuery.data.slice(0, 8).map((item) => (
                    <div
                      key={item.delivery_id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-hairline bg-subtle px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-medium text-primary">{item.subject}</span>
                        <span className="ml-2 text-secondary">to {item.recipient}</span>
                        <p className="truncate text-[11px] text-muted">{item.detail}</p>
                      </div>
                      <Badge
                        variant={
                          item.status === "sent"
                            ? "success"
                            : item.status === "not_configured"
                              ? "warning"
                              : "danger"
                        }
                      >
                        {item.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted">No email or notification attempts recorded yet.</p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Self-Hosted Mobile Push (ntfy Docker Container — Android & iOS, Zero Cloud) */}
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="flex items-center gap-2">
                <Smartphone className="size-4 text-dutchOrange" />
                Self-Hosted Mobile Push (`ntfy` Android / iOS — Zero Cloud)
              </span>
              <Badge variant={drafts.ntfy_enabled === "true" ? "success" : "default"}>
                {drafts.ntfy_enabled === "true" ? "Active · PG18 Stored" : "Disabled"}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="gap-4">
            <p className="text-xs text-secondary">
              Send instant high-priority approval alerts, vendor pass notifications, and urgent
              OT-Safe Soft-Freeze alarms straight to the free <strong>ntfy</strong> Android/iOS app
              via your local Docker container (<code>onepam-ntfy</code> on port{" "}
              <code>8095</code>) — zero Twilio, zero cloud relay, encrypted in PostgreSQL.
            </p>

            <div className="grid gap-3 md:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="ntfy-enabled">Push Delivery</FieldLabel>
                <Select
                  value={drafts.ntfy_enabled === "true" ? "true" : "false"}
                  onValueChange={(val) => {
                    setDrafts((prev) => ({ ...prev, ntfy_enabled: val }));
                    setDirtyKeys((prev) => ({ ...prev, ntfy_enabled: true }));
                  }}
                >
                  <SelectTrigger id="ntfy-enabled" aria-label="Self-Hosted ntfy Enabled">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">Enabled (Push to Local ntfy)</SelectItem>
                    <SelectItem value="false">Disabled</SelectItem>
                  </SelectContent>
                </Select>
              </Field>

              <Field>
                <FieldLabel htmlFor="ntfy-url">Internal Server URL</FieldLabel>
                <Input
                  id="ntfy-url"
                  value={drafts.ntfy_url ?? "http://ntfy:80"}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDrafts((prev) => ({ ...prev, ntfy_url: val }));
                    setDirtyKeys((prev) => ({ ...prev, ntfy_url: true }));
                  }}
                  placeholder="http://ntfy:80"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="ntfy-topic">Topic Name</FieldLabel>
                <Input
                  id="ntfy-topic"
                  value={drafts.ntfy_topic ?? "airlock-ops"}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDrafts((prev) => ({ ...prev, ntfy_topic: val }));
                    setDirtyKeys((prev) => ({ ...prev, ntfy_topic: true }));
                  }}
                  placeholder="airlock-ops"
                />
              </Field>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="ntfy-priority">Default Alert Priority</FieldLabel>
                <Select
                  value={drafts.ntfy_priority || "high"}
                  onValueChange={(val) => {
                    setDrafts((prev) => ({ ...prev, ntfy_priority: val }));
                    setDirtyKeys((prev) => ({ ...prev, ntfy_priority: true }));
                  }}
                >
                  <SelectTrigger id="ntfy-priority" aria-label="ntfy Priority">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="urgent">Urgent (5 — Overrides DND / Alarm)</SelectItem>
                    <SelectItem value="high">High (4 — Loud Chime)</SelectItem>
                    <SelectItem value="default">Default (3 — Standard)</SelectItem>
                    <SelectItem value="low">Low (2 — Silent)</SelectItem>
                  </SelectContent>
                </Select>
              </Field>

              <Field>
                <FieldLabel htmlFor="ntfy-token">Access Token (Optional · Encrypted in PG18)</FieldLabel>
                <Input
                  id="ntfy-token"
                  type="password"
                  value={drafts.ntfy_token ?? ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDrafts((prev) => ({ ...prev, ntfy_token: val }));
                    setDirtyKeys((prev) => ({ ...prev, ntfy_token: true }));
                  }}
                  placeholder={maskedSecrets.includes("ntfy_token") ? "***" : "Optional tk_... bearer token"}
                />
              </Field>
            </div>

            <div className="rounded-lg border border-hairline bg-subtle/70 p-3 text-xs text-secondary">
              <div className="font-semibold text-primary">Android Phone Setup (30 Seconds):</div>
              <ol className="mt-1 list-decimal space-y-0.5 pl-4">
                <li>
                  Install the free open-source <strong>ntfy</strong> app from Google Play or F-Droid.
                </li>
                <li>
                  Tap <strong>+ Subscribe</strong> → enable <strong>Use another server</strong> →
                  enter <code className="text-dutchOrange">http://&lt;YOUR-PC-LAN-IP&gt;:8095</code>{" "}
                  and topic <code className="text-dutchOrange">{drafts.ntfy_topic || "airlock-ops"}</code>.
                </li>
                <li>
                  Click <strong>Send Test Push to Phone</strong> below — your phone chimes immediately.
                </li>
              </ol>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                disabled={updateSettings.isPending}
                onClick={async () => {
                  setNtfyNotice(null);
                  setNtfyError(null);
                  try {
                    const payload: Record<string, string | boolean> = {
                      ntfy_enabled: drafts.ntfy_enabled === "true",
                      ntfy_url: (drafts.ntfy_url ?? "http://ntfy:80").trim(),
                      ntfy_topic: (drafts.ntfy_topic ?? "airlock-ops").trim() || "airlock-ops",
                      ntfy_priority: drafts.ntfy_priority || "high",
                    };
                    if (dirtyKeys.ntfy_token && drafts.ntfy_token !== "***") {
                      payload.ntfy_token = drafts.ntfy_token;
                    }
                    await updateSettings.mutateAsync(payload);
                    setNtfyNotice("Saved self-hosted ntfy settings to PostgreSQL and hot-reloaded push bus.");
                  } catch (err) {
                    setNtfyError(err instanceof Error ? err.message : "Failed to save ntfy settings.");
                  }
                }}
              >
                Save Mobile Push Settings
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={sendTestNtfy.isPending}
                onClick={async () => {
                  setNtfyNotice(null);
                  setNtfyError(null);
                  try {
                    const res = await sendTestNtfy.mutateAsync({
                      topic: (drafts.ntfy_topic ?? "airlock-ops").trim() || "airlock-ops",
                    });
                    setNtfyNotice(`Test push (${res.recipient}): ${res.status} — ${res.detail}`);
                  } catch (err) {
                    setNtfyError(err instanceof Error ? err.message : "Failed to send test push.");
                  }
                }}
              >
                <Bell className="mr-1.5 size-3.5 text-dutchOrange" />
                Send Test Push to Phone
              </Button>
            </div>

            {ntfyError && (
              <Alert variant="destructive">
                <AlertDescription>{ntfyError}</AlertDescription>
              </Alert>
            )}
            {ntfyNotice && (
              <Alert variant="info">
                <AlertDescription>{ntfyNotice}</AlertDescription>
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
