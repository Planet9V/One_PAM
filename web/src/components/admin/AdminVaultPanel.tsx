"use client";

import React, { useState } from "react";
import { Database, KeyRound, Pencil, Plus, RefreshCw, RotateCw, Trash2 } from "lucide-react";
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
  useAssetsQuery,
  useCreateVaultAccountMutation,
  useDeleteVaultAccountMutation,
  useDrainRotationsMutation,
  useIssueDynamicDbLeaseMutation,
  useRotateVaultAccountMutation,
  useRotationJobsQuery,
  useUpdateVaultAccountMutation,
  useVaultAccountsQuery,
} from "@/hooks/useAirlockQueries";
import type { AccountItem } from "@/lib/api";

export function AdminVaultPanel() {
  const assetsQuery = useAssetsQuery();
  const accountsQuery = useVaultAccountsQuery();
  const rotationsQuery = useRotationJobsQuery();

  const createAccount = useCreateVaultAccountMutation();
  const updateAccount = useUpdateVaultAccountMutation();
  const deleteAccount = useDeleteVaultAccountMutation();
  const rotateAccount = useRotateVaultAccountMutation();
  const drainRotations = useDrainRotationsMutation();
  const issueDbLease = useIssueDynamicDbLeaseMutation();

  const assets = assetsQuery.data ?? [];
  const accounts = accountsQuery.data ?? [];
  const jobs = rotationsQuery.data ?? [];

  const [editingId, setEditingId] = useState<string | null>(null);
  const [assetId, setAssetId] = useState("ast:pg-core");
  const [username, setUsername] = useState("");
  const [secret, setSecret] = useState("");
  const [privileged, setPrivileged] = useState(true);
  const [autoRotate, setAutoRotate] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [dbRole, setDbRole] = useState("airlock-readonly");
  const [dbTtl, setDbTtl] = useState("1800");
  const [dbLeaseResult, setDbLeaseResult] = useState<string | null>(null);
  const [dbLeaseError, setDbLeaseError] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setAssetId(assets[0]?.id || "ast:pg-core");
    setUsername("");
    setSecret("");
    setPrivileged(true);
    setAutoRotate(true);
  };

  const handleEdit = (acc: AccountItem) => {
    setEditingId(acc.id);
    setAssetId(acc.asset_id);
    setUsername(acc.username);
    setSecret("");
    setPrivileged(acc.privileged);
    setAutoRotate(acc.auto_rotate_after_use);
    setErrorMsg(null);
    setNotice(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);

    if (!username.trim()) {
      setErrorMsg("Target account username is required.");
      return;
    }
    if (!editingId && !secret) {
      setErrorMsg("Initial credential secret is required when creating a vaulted account.");
      return;
    }

    try {
      if (editingId) {
        await updateAccount.mutateAsync({
          accountId: editingId,
          payload: {
            ...(secret ? { secret } : {}),
            privileged,
            auto_rotate_after_use: autoRotate,
          },
        });
        setNotice(`Updated vaulted account ${editingId}.`);
      } else {
        await createAccount.mutateAsync({
          asset_id: assetId,
          username: username.trim(),
          secret,
          privileged,
          auto_rotate_after_use: autoRotate,
        });
        setNotice(`Vaulted new credential for ${username.trim()} on ${assetId}.`);
      }
      resetForm();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Vault operation failed.");
    }
  };

  const handleRotate = async (id: string) => {
    setErrorMsg(null);
    setNotice(null);
    try {
      const job = await rotateAccount.mutateAsync(id);
      setNotice(`Queued rotation job ${job.job_id} (${job.status}) for account ${id}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to trigger account rotation.");
    }
  };

  const handleDelete = async (id: string) => {
    setErrorMsg(null);
    setNotice(null);
    try {
      await deleteAccount.mutateAsync(id);
      if (editingId === id) resetForm();
      setNotice(`Deleted vaulted account ${id}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to delete vaulted account.");
    }
  };

  const handleDrain = async () => {
    setErrorMsg(null);
    setNotice(null);
    try {
      const drained = await drainRotations.mutateAsync();
      setNotice(`Processed ${drained.length} rotation queue job(s).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to drain rotation queue.");
    }
  };

  const handleMintLease = async (e: React.FormEvent) => {
    e.preventDefault();
    setDbLeaseError(null);
    setDbLeaseResult(null);
    if (!dbRole.trim()) {
      setDbLeaseError("OpenBao database role is required.");
      return;
    }
    try {
      const res = await issueDbLease.mutateAsync({
        role: dbRole.trim(),
        ttlSeconds: Number(dbTtl) || 1800,
      });
      setDbLeaseResult(JSON.stringify(res));
    } catch (err) {
      setDbLeaseError(err instanceof Error ? err.message : "Failed to mint dynamic DB lease.");
    }
  };

  return (
    <AirlockPanel
      icon={<KeyRound className="size-4 text-dutchOrange" />}
      title="Credential Vault & Rotation Administration"
      description="Create, update, rotate, and retire AES-256-GCM / OpenBao vaulted target accounts without exposing plaintext secrets."
      badges={<Badge variant="success">{accounts.length} Vaulted Accounts</Badge>}
    >
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-sm">
                {editingId ? `Update Account: ${editingId}` : "Add Vaulted Target Account"}
              </CardTitle>
              {editingId && (
                <Button type="button" size="sm" variant="outline" onClick={resetForm}>
                  Cancel Edit
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="gap-4">
            <form onSubmit={handleSubmit} className="grid gap-3 md:grid-cols-4">
              <Field>
                <FieldLabel>Target Asset</FieldLabel>
                <Select
                  value={assetId}
                  onValueChange={setAssetId}
                  disabled={Boolean(editingId)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select asset" />
                  </SelectTrigger>
                  <SelectContent>
                    {assets.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name} ({a.id})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>Target Username</FieldLabel>
                <Input
                  placeholder="pg_sre_jit"
                  value={username}
                  disabled={Boolean(editingId)}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>
                  {editingId ? "New Secret (leave blank to keep)" : "Secret / Password / Key"}
                </FieldLabel>
                <Input
                  type="password"
                  placeholder="••••••••••••"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                />
              </Field>
              <div className="flex flex-col justify-end gap-2">
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={privileged ? "default" : "outline"}
                    onClick={() => setPrivileged((prev) => !prev)}
                  >
                    {privileged ? "Privileged" : "Standard"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={autoRotate ? "default" : "outline"}
                    onClick={() => setAutoRotate((prev) => !prev)}
                  >
                    {autoRotate ? "Auto-Rotate" : "Manual"}
                  </Button>
                </div>
                <Button
                  type="submit"
                  size="sm"
                  disabled={createAccount.isPending || updateAccount.isPending}
                >
                  <Plus className="size-3.5" data-icon="inline-start" />
                  {editingId ? "Save Account" : "Vault Account"}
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
          isLoading={accountsQuery.isLoading}
          error={accountsQuery.error}
          isEmpty={accounts.length === 0}
          emptyLabel="No vaulted accounts found."
          onRetry={() => accountsQuery.refetch()}
        >
          <div className="grid gap-3 md:grid-cols-2">
            {accounts.map((acc) => (
              <div
                key={acc.id}
                className="flex flex-col gap-2 rounded-md border border-hairline bg-subtle p-4 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-col gap-0.5">
                    <span className="font-semibold text-primary">{acc.username}</span>
                    <span className="font-mono text-[11px] text-muted">
                      {acc.id} → {acc.asset_id}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <Badge variant="default">{acc.vault_backend}</Badge>
                    {acc.privileged && <Badge variant="accent">privileged</Badge>}
                    {acc.rotation_pending && <Badge variant="warning">rotation_pending</Badge>}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-muted">
                    auto_rotate={String(acc.auto_rotate_after_use)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={rotateAccount.isPending}
                      onClick={() => void handleRotate(acc.id)}
                    >
                      <RotateCw className="size-3.5" data-icon="inline-start" />
                      Rotate
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleEdit(acc)}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={deleteAccount.isPending}
                      onClick={() => void handleDelete(acc.id)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </DataState>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <RefreshCw className="size-4 text-dutchOrange" />
                  Rotation Queue ({jobs.length})
                </CardTitle>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={drainRotations.isPending}
                  onClick={() => void handleDrain()}
                >
                  Drain Queue
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <DataState
                isLoading={rotationsQuery.isLoading}
                error={rotationsQuery.error}
                isEmpty={jobs.length === 0}
                emptyLabel="No rotation jobs recorded."
                onRetry={() => rotationsQuery.refetch()}
              >
                <div className="flex flex-col gap-2">
                  {jobs.slice(0, 8).map((job) => (
                    <div
                      key={job.job_id}
                      className="flex flex-col gap-1 rounded border border-hairline bg-subtle p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-primary">
                          {job.account_id} ({job.asset_id})
                        </span>
                        <Badge
                          variant={
                            job.status === "completed"
                              ? "success"
                              : job.status === "failed"
                              ? "danger"
                              : "warning"
                          }
                        >
                          {job.status} · attempts={job.attempts}
                        </Badge>
                      </div>
                      {job.last_error && (
                        <span className="font-mono text-[11px] text-danger">{job.last_error}</span>
                      )}
                    </div>
                  ))}
                </div>
              </DataState>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Database className="size-4 text-dutchOrange" />
                OpenBao Dynamic DB Lease
              </CardTitle>
            </CardHeader>
            <CardContent className="gap-3">
              <form onSubmit={handleMintLease} className="flex flex-wrap items-end gap-2">
                <Field className="flex-1">
                  <FieldLabel>OpenBao DB Role</FieldLabel>
                  <Input value={dbRole} onChange={(e) => setDbRole(e.target.value)} />
                </Field>
                <Field className="w-28">
                  <FieldLabel>TTL (s)</FieldLabel>
                  <Input value={dbTtl} onChange={(e) => setDbTtl(e.target.value)} />
                </Field>
                <Button type="submit" size="sm" disabled={issueDbLease.isPending}>
                  Mint Lease
                </Button>
              </form>
              {dbLeaseError && (
                <Alert variant="destructive">
                  <AlertDescription>{dbLeaseError}</AlertDescription>
                </Alert>
              )}
              {dbLeaseResult && (
                <Alert variant="info">
                  <AlertDescription className="break-all font-mono text-[11px]">
                    {dbLeaseResult}
                  </AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </AirlockPanel>
  );
}
