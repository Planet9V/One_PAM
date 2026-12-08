"use client";

import React, { useState } from "react";
import { KeyRound, Pencil, Plus, Shield } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import {
  useAuthProvidersQuery,
  useUpsertAuthProviderMutation,
} from "@/hooks/useAirlockQueries";
import { AdminScimCard } from "./AdminScimCard";
import type { AuthProviderConfig } from "@/lib/api";

interface ProviderDraft {
  id: string;
  name: string;
  kind: AuthProviderConfig["kind"];
  enabled: boolean;
  verify_ssl: boolean;
  endpoint: string;
  failover_endpoint: string;
  client_id: string;
  group_role_map_json: string;
  mfa_challenge_enabled: boolean;
  issuer: string;
  token_endpoint: string;
  jwks_uri: string;
  idp_x509_cert_pem: string;
  radius_shared_secret: string;
}

const EMPTY_PROVIDER: ProviderDraft = {
  id: "",
  name: "",
  kind: "oidc",
  enabled: true,
  verify_ssl: true,
  endpoint: "",
  failover_endpoint: "",
  client_id: "",
  group_role_map_json: '{"PAM-Admins": "SystemAdmin", "OT-Engineers": "Operator"}',
  mfa_challenge_enabled: false,
  issuer: "",
  token_endpoint: "",
  jwks_uri: "",
  idp_x509_cert_pem: "",
  radius_shared_secret: "",
};

export function AdminIdentityPanel() {
  const providersQuery = useAuthProvidersQuery();
  const upsertProvider = useUpsertAuthProviderMutation();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ProviderDraft>(EMPTY_PROVIDER);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const providers = providersQuery.data ?? [];

  const resetForm = () => {
    setEditingId(null);
    setDraft(EMPTY_PROVIDER);
  };

  const handleEdit = (p: AuthProviderConfig) => {
    setEditingId(p.id);
    setDraft({
      id: p.id,
      name: p.name,
      kind: p.kind,
      enabled: p.enabled,
      verify_ssl: p.verify_ssl,
      endpoint: p.endpoint,
      failover_endpoint: p.failover_endpoint,
      client_id: p.client_id,
      group_role_map_json: JSON.stringify(p.group_role_map ?? {}, null, 2),
      mfa_challenge_enabled: p.mfa_challenge_enabled,
      issuer: p.issuer ?? "",
      token_endpoint: p.token_endpoint ?? "",
      jwks_uri: p.jwks_uri ?? "",
      idp_x509_cert_pem: p.idp_x509_cert_pem ?? "",
      radius_shared_secret: p.radius_shared_secret ?? "",
    });
    setNotice(null);
    setErrorMsg(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);

    if (!draft.name.trim() || !draft.endpoint.trim()) {
      setErrorMsg("Provider name and primary endpoint are required.");
      return;
    }

    let groupRoleMap: Record<string, string> = {};
    try {
      const raw = draft.group_role_map_json.trim();
      groupRoleMap = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    } catch {
      setErrorMsg("Group-to-Role Map must be valid JSON.");
      return;
    }

    const finalId = editingId || draft.id.trim() || `idp-${draft.kind}-${Date.now()}`;
    try {
      await upsertProvider.mutateAsync({
        id: finalId,
        name: draft.name.trim(),
        kind: draft.kind,
        enabled: draft.enabled,
        verify_ssl: draft.verify_ssl,
        endpoint: draft.endpoint.trim(),
        failover_endpoint: draft.failover_endpoint.trim(),
        client_id: draft.client_id.trim(),
        group_role_map: groupRoleMap,
        mfa_challenge_enabled: draft.mfa_challenge_enabled,
        issuer: draft.issuer.trim(),
        token_endpoint: draft.token_endpoint.trim(),
        jwks_uri: draft.jwks_uri.trim(),
        idp_x509_cert_pem: draft.idp_x509_cert_pem.trim(),
        radius_shared_secret: draft.radius_shared_secret.trim(),
      });
      setNotice(`Saved ${draft.kind.toUpperCase()} provider ${finalId}.`);
      resetForm();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save identity provider.");
    }
  };

  return (
    <AirlockPanel
      icon={<Shield className="size-4 text-dutchOrange" />}
      title="Enterprise Identity Providers (OIDC, SAML 2.0, LDAPS, RADIUS, CAS)"
      description="Configure and pin enterprise IdP endpoints, TLS verification, group-to-RBAC mapping, X.509 SAML certs, and RADIUS MFA secrets."
      badges={<Badge variant="info">{providers.length} IdP Connectors</Badge>}
    >
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <KeyRound className="size-4 text-dutchOrange" />
                {editingId ? `Edit IdP: ${editingId}` : "Add / Update Enterprise IdP"}
              </CardTitle>
              <div className="flex items-center gap-2">
                <a
                  href="/api/backend/api/v1/auth/saml/metadata"
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-medium text-link underline"
                >
                  View SAML SP Metadata
                </a>
                {editingId && (
                  <Button type="button" size="sm" variant="outline" onClick={resetForm}>
                    Cancel Edit
                  </Button>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent className="gap-4">
            <form onSubmit={handleSave} className="grid gap-3 md:grid-cols-3">
              <Field>
                <FieldLabel>Provider ID</FieldLabel>
                <Input
                  placeholder="idp-entra-oidc"
                  value={draft.id}
                  disabled={Boolean(editingId)}
                  onChange={(e) => setDraft({ ...draft, id: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel>Display Name</FieldLabel>
                <Input
                  placeholder="Microsoft Entra ID (OIDC)"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel>Protocol Kind</FieldLabel>
                <Select
                  value={draft.kind}
                  onValueChange={(val) =>
                    setDraft({ ...draft, kind: val as AuthProviderConfig["kind"] })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="oidc">OIDC PKCE</SelectItem>
                    <SelectItem value="saml">SAML 2.0</SelectItem>
                    <SelectItem value="ldap">LDAPS / Active Directory</SelectItem>
                    <SelectItem value="radius">RADIUS Challenge MFA</SelectItem>
                    <SelectItem value="cas">CAS 2.0 / 3.0</SelectItem>
                  </SelectContent>
                </Select>
              </Field>

              <Field>
                <FieldLabel>Primary Endpoint / Host</FieldLabel>
                <Input
                  placeholder="https://login.microsoftonline.com/tenant/v2.0"
                  value={draft.endpoint}
                  onChange={(e) => setDraft({ ...draft, endpoint: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel>Failover Endpoint (optional)</FieldLabel>
                <Input
                  placeholder="ldaps://dc2.eigenia.local:636"
                  value={draft.failover_endpoint}
                  onChange={(e) => setDraft({ ...draft, failover_endpoint: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel>Client ID / Base DN</FieldLabel>
                <Input
                  placeholder="airlock-control-plane"
                  value={draft.client_id}
                  onChange={(e) => setDraft({ ...draft, client_id: e.target.value })}
                />
              </Field>

              <Field>
                <FieldLabel>OIDC / SAML Issuer</FieldLabel>
                <Input
                  placeholder="https://sso.eigenia.internal"
                  value={draft.issuer}
                  onChange={(e) => setDraft({ ...draft, issuer: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel>OIDC Token Endpoint</FieldLabel>
                <Input
                  placeholder="https://.../oauth2/v2.0/token"
                  value={draft.token_endpoint}
                  onChange={(e) => setDraft({ ...draft, token_endpoint: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel>OIDC JWKS URI</FieldLabel>
                <Input
                  placeholder="https://.../discovery/v2.0/keys"
                  value={draft.jwks_uri}
                  onChange={(e) => setDraft({ ...draft, jwks_uri: e.target.value })}
                />
              </Field>

              <Field>
                <FieldLabel>RADIUS Shared Secret (if RADIUS)</FieldLabel>
                <Input
                  type="password"
                  placeholder="Optional shared secret"
                  value={draft.radius_shared_secret}
                  onChange={(e) => setDraft({ ...draft, radius_shared_secret: e.target.value })}
                />
              </Field>
              <Field className="md:col-span-2">
                <FieldLabel>Group-to-Role Map JSON</FieldLabel>
                <Input
                  className="font-mono text-xs"
                  value={draft.group_role_map_json}
                  onChange={(e) => setDraft({ ...draft, group_role_map_json: e.target.value })}
                />
              </Field>

              <Field className="md:col-span-3">
                <FieldLabel>Pinned SAML IdP X.509 Certificate PEM (optional)</FieldLabel>
                <Textarea
                  rows={2}
                  className="font-mono text-xs"
                  placeholder="-----BEGIN CERTIFICATE-----"
                  value={draft.idp_x509_cert_pem}
                  onChange={(e) => setDraft({ ...draft, idp_x509_cert_pem: e.target.value })}
                />
              </Field>

              <div className="flex flex-wrap items-center gap-2 md:col-span-3">
                <Button
                  type="button"
                  size="sm"
                  variant={draft.enabled ? "default" : "outline"}
                  onClick={() => setDraft({ ...draft, enabled: !draft.enabled })}
                >
                  {draft.enabled ? "Enabled" : "Disabled"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={draft.verify_ssl ? "default" : "destructive"}
                  onClick={() => setDraft({ ...draft, verify_ssl: !draft.verify_ssl })}
                >
                  {draft.verify_ssl ? "Strict TLS Verify" : "TLS Verification Off"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={draft.mfa_challenge_enabled ? "default" : "outline"}
                  onClick={() =>
                    setDraft({ ...draft, mfa_challenge_enabled: !draft.mfa_challenge_enabled })
                  }
                >
                  {draft.mfa_challenge_enabled ? "Challenge MFA On" : "Challenge MFA Off"}
                </Button>
                <Button type="submit" size="sm" disabled={upsertProvider.isPending}>
                  <Plus className="size-3.5" data-icon="inline-start" />
                  {editingId ? "Update Provider" : "Save Provider"}
                </Button>
              </div>
            </form>

            {errorMsg && (
              <Alert variant="destructive">
                <AlertDescription>{errorMsg}</AlertDescription>
              </Alert>
            )}
            {notice && (
              <Alert variant="info">
                <AlertDescription>{notice}</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>

        <DataState
          isLoading={providersQuery.isLoading}
          error={providersQuery.error}
          isEmpty={providers.length === 0}
          emptyLabel="No enterprise identity providers configured."
          onRetry={() => providersQuery.refetch()}
        >
          <div className="grid gap-3 md:grid-cols-2">
            {providers.map((prov) => (
              <div
                key={prov.id}
                className="flex flex-col gap-2 rounded-md border border-hairline bg-subtle p-4 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-col gap-0.5">
                    <span className="font-semibold text-primary">{prov.name}</span>
                    <span className="font-mono text-[11px] text-muted">{prov.id}</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <Badge variant="accent">{prov.kind.toUpperCase()}</Badge>
                    <Badge variant={prov.enabled ? "success" : "danger"}>
                      {prov.enabled ? "enabled" : "disabled"}
                    </Badge>
                  </div>
                </div>
                <p className="truncate font-mono text-[11px] text-muted">{prov.endpoint}</p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1">
                    <Badge variant={prov.verify_ssl ? "success" : "danger"}>
                      {prov.verify_ssl ? "TLS Verified" : "TLS Disabled"}
                    </Badge>
                    {prov.mfa_challenge_enabled && (
                      <Badge variant="warning">MFA Challenge</Badge>
                    )}
                    {prov.failover_endpoint && <Badge variant="default">Failover Configured</Badge>}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleEdit(prov)}
                  >
                    <Pencil className="size-3.5" data-icon="inline-start" />
                    Edit
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </DataState>

        <AdminScimCard />
      </div>
    </AirlockPanel>
  );
}
