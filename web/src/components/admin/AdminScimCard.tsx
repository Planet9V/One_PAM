"use client";

import React, { useState } from "react";
import { KeyRound, Plus, ShieldOff, Trash2, Users } from "lucide-react";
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
  useCreateScimTokenMutation,
  useDeleteScimGroupMutation,
  useDeleteScimTokenMutation,
  useScimGroupsQuery,
  useScimTokensQuery,
  useTriggerInstantOffboardMutation,
  useUpsertScimGroupMutation,
} from "@/hooks/useAirlockQueries";
import type { ScimTokenCreatedResponse } from "@/lib/api";

export function AdminScimCard() {
  const { data: tokens = [], isLoading: tokensLoading } = useScimTokensQuery();
  const { data: groups = [], isLoading: groupsLoading } = useScimGroupsQuery();

  const createToken = useCreateScimTokenMutation();
  const deleteToken = useDeleteScimTokenMutation();
  const upsertGroup = useUpsertScimGroupMutation();
  const deleteGroup = useDeleteScimGroupMutation();
  const triggerOffboard = useTriggerInstantOffboardMutation();

  const [tokenLabel, setTokenLabel] = useState("Entra ID SCIM");
  const [mintedToken, setMintedToken] = useState<ScimTokenCreatedResponse | null>(null);

  const [groupName, setGroupName] = useState("");
  const [mappedRole, setMappedRole] = useState("Operator");
  const [mappedZonesText, setMappedZonesText] = useState("ot-scada");
  const [membersText, setMembersText] = useState("");

  const [offboardUsername, setOffboardUsername] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  async function handleMintToken(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");
    setStatusMsg("");
    try {
      const created = await createToken.mutateAsync(tokenLabel.trim() || "Entra ID SCIM");
      setMintedToken(created);
      setStatusMsg(`Minted SCIM 2.0 bearer token '${created.token.label}'.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleDeleteToken(id: string) {
    setErrorMsg("");
    setStatusMsg("");
    try {
      await deleteToken.mutateAsync(id);
      setStatusMsg(`Revoked SCIM token '${id}'.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleUpsertGroup(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");
    setStatusMsg("");
    const mapped_zones = mappedZonesText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const members = membersText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      const grp = await upsertGroup.mutateAsync({
        display_name: groupName.trim(),
        mapped_role: mappedRole,
        mapped_zones: mapped_zones.length > 0 ? mapped_zones : ["ot-scada"],
        members,
      });
      setStatusMsg(`Saved SCIM group mapping '${grp.display_name}' -> ${grp.mapped_role}.`);
      setGroupName("");
      setMembersText("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleDeleteGroup(id: string) {
    setErrorMsg("");
    setStatusMsg("");
    try {
      await deleteGroup.mutateAsync(id);
      setStatusMsg(`Removed SCIM group mapping '${id}'.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleOffboard(e: React.FormEvent) {
    e.preventDefault();
    if (!offboardUsername.trim()) return;
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await triggerOffboard.mutateAsync(offboardUsername.trim());
      setStatusMsg(
        `Instant offboarding complete for '${res.username}': ${res.revoked_grants} JIT grants revoked, ${res.terminated_sessions} sessions killed.`
      );
      setOffboardUsername("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <Card className="border-hairline bg-surface">
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
        <div className="flex items-center gap-2">
          <Users className="size-4 text-accent" />
          <CardTitle className="text-sm font-semibold">
            SCIM 2.0 Lifecycle &amp; Instant Offboarding Kill-Switch
          </CardTitle>
        </div>
        <Badge variant="accent">RFC 7644 /scim/v2</Badge>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <p className="text-xs text-muted">
          Connect Microsoft Entra ID, Okta, or Ping via SCIM 2.0 for automated role/zone group
          sync and sub-second session + token termination when an employee leaves.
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

        {/* 1. SCIM Bearer Tokens */}
        <div className="flex flex-col gap-3 rounded-lg border border-hairline bg-panel p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-primary">
              <KeyRound className="size-3.5 text-accent" />
              SCIM Bearer Tokens ({tokens.length})
            </span>
          </div>
          <form onSubmit={(e) => void handleMintToken(e)} className="flex flex-wrap items-end gap-2">
            <div className="min-w-52 flex-1">
              <Field>
                <FieldLabel>Provisioning Label</FieldLabel>
                <Input
                  value={tokenLabel}
                  onChange={(e) => setTokenLabel(e.target.value)}
                  placeholder="Okta Workforce SCIM"
                />
              </Field>
            </div>
            <Button type="submit" disabled={createToken.isPending}>
              <Plus className="size-3.5" data-icon="inline-start" />
              {createToken.isPending ? "Minting..." : "Mint SCIM Token"}
            </Button>
          </form>

          {mintedToken && (
            <div className="flex flex-col gap-1.5 rounded border border-accent/40 bg-surface p-2.5 font-mono text-[11px]">
              <div className="flex items-center justify-between">
                <span className="font-sans font-semibold text-primary">
                  Tenant SCIM Endpoint &amp; Secret (Shown Once)
                </span>
                <Badge variant="warning">Copy Now</Badge>
              </div>
              <span className="break-all text-muted">URL: {mintedToken.scim_base_url}</span>
              <span className="break-all text-primary">Bearer: {mintedToken.bearer_token}</span>
            </div>
          )}

          <DataState
            isLoading={tokensLoading}
            error={null}
            isEmpty={tokens.length === 0}
            emptyLabel="No SCIM tokens issued yet."
          >
            <div className="flex flex-col gap-1.5">
              {tokens.map((tok) => (
                <div
                  key={tok.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-hairline bg-surface px-2.5 py-1.5 text-xs"
                >
                  <div>
                    <span className="font-semibold text-primary">{tok.label}</span>{" "}
                    <span className="font-mono text-[11px] text-muted">({tok.id})</span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={deleteToken.isPending}
                    onClick={() => void handleDeleteToken(tok.id)}
                  >
                    <Trash2 className="size-3.5" data-icon="inline-start" />
                    Revoke
                  </Button>
                </div>
              ))}
            </div>
          </DataState>
        </div>

        {/* 2. SCIM Group-to-Role Mappings */}
        <div className="flex flex-col gap-3 rounded-lg border border-hairline bg-panel p-3">
          <span className="text-xs font-semibold text-primary">
            SCIM Group-to-Role &amp; Zone Mappings ({groups.length})
          </span>
          <form onSubmit={(e) => void handleUpsertGroup(e)} className="grid gap-3 md:grid-cols-4">
            <Field>
              <FieldLabel>IdP Group Display Name</FieldLabel>
              <Input
                required
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="OT-Relay-Engineers"
              />
            </Field>
            <Field>
              <FieldLabel>Mapped Airlock Role</FieldLabel>
              <Select value={mappedRole} onValueChange={setMappedRole}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ReadOnly">ReadOnly</SelectItem>
                  <SelectItem value="Operator">Operator</SelectItem>
                  <SelectItem value="Approver">Approver</SelectItem>
                  <SelectItem value="SecurityAuditor">SecurityAuditor</SelectItem>
                  <SelectItem value="SystemAdmin">SystemAdmin</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>Mapped Zones (CSV)</FieldLabel>
              <Input
                value={mappedZonesText}
                onChange={(e) => setMappedZonesText(e.target.value)}
                placeholder="ot-scada, ot-substation"
              />
            </Field>
            <Field>
              <FieldLabel>Members (CSV usernames)</FieldLabel>
              <Input
                value={membersText}
                onChange={(e) => setMembersText(e.target.value)}
                placeholder="j.smith, e.chen"
              />
            </Field>
            <div className="md:col-span-4 flex justify-end">
              <Button type="submit" disabled={upsertGroup.isPending}>
                <Plus className="size-3.5" data-icon="inline-start" />
                {upsertGroup.isPending ? "Saving..." : "Save Group Mapping"}
              </Button>
            </div>
          </form>

          <DataState
            isLoading={groupsLoading}
            error={null}
            isEmpty={groups.length === 0}
            emptyLabel="No SCIM group mappings configured yet."
          >
            <div className="grid gap-2 md:grid-cols-2">
              {groups.map((grp) => (
                <div
                  key={grp.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-hairline bg-surface p-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-primary">{grp.display_name}</p>
                    <p className="font-mono text-[11px] text-muted">
                      role={grp.mapped_role} · zones={grp.mapped_zones.join(",")} · members=
                      {grp.members.length}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={deleteGroup.isPending}
                    onClick={() => void handleDeleteGroup(grp.id)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </DataState>
        </div>

        {/* 3. Manual Instant Offboarding Kill-Switch */}
        <form
          onSubmit={(e) => void handleOffboard(e)}
          className="flex flex-wrap items-end gap-2 rounded-lg border border-danger/30 bg-panel p-3"
        >
          <div className="min-w-52 flex-1">
            <Field>
              <FieldLabel>Manual Instant Offboarding Kill-Switch (Username)</FieldLabel>
              <Input
                value={offboardUsername}
                onChange={(e) => setOffboardUsername(e.target.value)}
                placeholder="terminated.contractor"
              />
            </Field>
          </div>
          <Button type="submit" variant="destructive" disabled={triggerOffboard.isPending}>
            <ShieldOff className="size-3.5" data-icon="inline-start" />
            {triggerOffboard.isPending ? "Terminating..." : "Revoke All & Kill Sessions"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
