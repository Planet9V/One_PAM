"use client";

import React, { useState } from "react";
import {
  Clipboard,
  FolderLock,
  KeyRound,
  Plus,
  Shield,
  Terminal,
  Trash2,
  Wifi,
} from "lucide-react";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useLanguage } from "@/context/LanguageContext";
import { usePoliciesQuery, useUpsertPolicyMutations } from "@/hooks/useAirlockQueries";
import type { PolicyAclKind } from "@/lib/api";

type ExtraAclEngine = Exclude<PolicyAclKind, "command-acls">;

export function PolicyAclsPanel() {
  const { t } = useLanguage();
  const policiesQuery = usePoliciesQuery();
  const mutations = useUpsertPolicyMutations();
  const policies = policiesQuery.data ?? null;

  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // CommandFilterACL form (kept directly visible for quick rule authoring & E2E)
  const [cmdName, setCmdName] = useState("");
  const [cmdPattern, setCmdPattern] = useState("");
  const [cmdZone, setCmdZone] = useState("ot-scada");
  const [cmdDecision, setCmdDecision] = useState<"deny" | "require_approval" | "allow">("deny");

  // Selector for the other 5 Policy ACL engines
  const [activeEngine, setActiveEngine] = useState<ExtraAclEngine>("asset-permissions");

  // AssetPermissionRule state
  const [permSubject, setPermSubject] = useState("Operator");
  const [permLtree, setPermLtree] = useState("eigenia");
  const [permAssetId, setPermAssetId] = useState("*");
  const [permActions, setPermActions] = useState("connect,upload,download,copy,paste");

  // LoginACL state
  const [loginName, setLoginName] = useState("");
  const [loginZone, setLoginZone] = useState("*");
  const [loginAllowCidrs, setLoginAllowCidrs] = useState("0.0.0.0/0,::/0");
  const [loginDenyCidrs, setLoginDenyCidrs] = useState("");
  const [loginStartHour, setLoginStartHour] = useState("0");
  const [loginEndHour, setLoginEndHour] = useState("23");

  // AssetAccessACL state
  const [accessName, setAccessName] = useState("");
  const [accessZone, setAccessZone] = useState("ot-scada");
  const [reqTicket, setReqTicket] = useState(true);
  const [reqMfa, setReqMfa] = useState(true);
  const [reqDual, setReqDual] = useState(false);
  const [reqRotate, setReqRotate] = useState(true);

  // ClipboardACL state
  const [clipName, setClipName] = useState("");
  const [clipZone, setClipZone] = useState("ot-scada");
  const [clipCopy, setClipCopy] = useState(true);
  const [clipPaste, setClipPaste] = useState(false);
  const [clipMaxBytes, setClipMaxBytes] = useState("4096");

  // FileTransferACL state
  const [fileName, setFileName] = useState("");
  const [fileZone, setFileZone] = useState("eu-prod");
  const [fileUpload, setFileUpload] = useState(true);
  const [fileDownload, setFileDownload] = useState(true);
  const [fileMaxMb, setFileMaxMb] = useState("50");

  const handleCreateCommandAcl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmdName.trim() || !cmdPattern.trim()) return;
    setErrorMsg(null);
    setStatusMsg("");
    try {
      await mutations.upsertCommandAcl.mutateAsync({
        id: `cmd-${Date.now()}`,
        name: cmdName.trim(),
        zone: cmdZone.trim() || "*",
        pattern: cmdPattern.trim(),
        decision: cmdDecision,
        priority: 10,
        enabled: true,
      });
      setCmdName("");
      setCmdPattern("");
      setStatusMsg("CommandFilterACL saved and applied to Native SSH + Terminal WS.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Failed to save CommandFilterACL (requires assets:write permission)."
      );
    }
  };

  const handleDelete = async (kind: PolicyAclKind, aclId: string) => {
    setErrorMsg(null);
    setStatusMsg("");
    try {
      await mutations.deletePolicyAcl.mutateAsync({ kind, aclId });
      setStatusMsg(`Deleted ${kind} rule ${aclId}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Failed to delete ${aclId}.`);
    }
  };

  const handleCreateExtraEngine = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg("");
    try {
      const ts = Date.now();
      if (activeEngine === "asset-permissions") {
        await mutations.upsertAssetPermission.mutateAsync({
          id: `perm-${ts}`,
          subject: permSubject.trim() || "Operator",
          ltree_prefix: permLtree.trim() || "eigenia",
          asset_id: permAssetId.trim() || "*",
          actions: permActions
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          enabled: true,
        });
        setStatusMsg("AssetPermissionRule saved.");
      } else if (activeEngine === "login-acls") {
        if (!loginName.trim()) return;
        await mutations.upsertLoginAcl.mutateAsync({
          id: `login-${ts}`,
          name: loginName.trim(),
          zone: loginZone.trim() || "*",
          allow_cidrs: loginAllowCidrs
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          deny_cidrs: loginDenyCidrs
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          utc_hour_start: Math.max(0, Math.min(23, Number(loginStartHour) || 0)),
          utc_hour_end: Math.max(0, Math.min(23, Number(loginEndHour) || 23)),
          enabled: true,
        });
        setLoginName("");
        setStatusMsg("LoginACL saved.");
      } else if (activeEngine === "access-acls") {
        if (!accessName.trim()) return;
        await mutations.upsertAccessAcl.mutateAsync({
          id: `acc-${ts}`,
          name: accessName.trim(),
          zone: accessZone.trim() || "ot-scada",
          require_ticket: reqTicket,
          require_step_up_mfa: reqMfa,
          require_dual_approval: reqDual,
          auto_rotate_after_close: reqRotate,
          enabled: true,
        });
        setAccessName("");
        setStatusMsg("AssetAccessACL saved.");
      } else if (activeEngine === "clipboard-acls") {
        if (!clipName.trim()) return;
        await mutations.upsertClipboardAcl.mutateAsync({
          id: `clip-${ts}`,
          name: clipName.trim(),
          zone: clipZone.trim() || "*",
          allow_copy: clipCopy,
          allow_paste: clipPaste,
          max_bytes: Math.max(0, Number(clipMaxBytes) || 0),
          enabled: true,
        });
        setClipName("");
        setStatusMsg("ClipboardACL saved.");
      } else if (activeEngine === "file-acls") {
        if (!fileName.trim()) return;
        await mutations.upsertFileAcl.mutateAsync({
          id: `file-${ts}`,
          name: fileName.trim(),
          zone: fileZone.trim() || "*",
          allow_upload: fileUpload,
          allow_download: fileDownload,
          max_file_mb: Math.max(0, Number(fileMaxMb) || 0),
          enabled: true,
        });
        setFileName("");
        setStatusMsg("FileTransferACL saved.");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save policy rule.");
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle>{t("policiesTitle")}</CardTitle>
              <CardDescription>{t("policiesSubtitle")}</CardDescription>
            </div>
            <Badge variant="accent">6 ACL Engines Active</Badge>
          </div>
        </CardHeader>
        <CardContent className="gap-4">
          <form
            onSubmit={handleCreateCommandAcl}
            className="grid gap-3 rounded-lg border border-hairline bg-canvas p-4 md:grid-cols-5"
          >
            <Input
              placeholder="Rule Name (e.g. Block Reboot)"
              value={cmdName}
              onChange={(e) => setCmdName(e.target.value)}
            />
            <Input
              placeholder="Regex (e.g. \\breboot\\b)"
              value={cmdPattern}
              onChange={(e) => setCmdPattern(e.target.value)}
            />
            <Input
              placeholder="Zone (ot-scada or *)"
              value={cmdZone}
              onChange={(e) => setCmdZone(e.target.value)}
            />
            <div className="flex items-center gap-1.5">
              {(["deny", "require_approval", "allow"] as const).map((choice) => (
                <Button
                  key={choice}
                  type="button"
                  size="sm"
                  variant={cmdDecision === choice ? "default" : "outline"}
                  onClick={() => setCmdDecision(choice)}
                >
                  {choice}
                </Button>
              ))}
            </div>
            <Button
              type="submit"
              disabled={mutations.upsertCommandAcl.isPending || !cmdName.trim() || !cmdPattern.trim()}
            >
              <Plus className="size-4" data-icon="inline-start" />
              Add Command ACL
            </Button>
          </form>

          <form
            onSubmit={handleCreateExtraEngine}
            className="flex flex-col gap-3 rounded-lg border border-hairline bg-subtle p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-primary">
                Author Additional Policy ACL Rules
              </span>
              <div className="w-64">
                <Select
                  value={activeEngine}
                  onValueChange={(v) => setActiveEngine(v as ExtraAclEngine)}
                >
                  <SelectTrigger aria-label="Policy ACL Engine Type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="asset-permissions">1. AssetPermissionRule</SelectItem>
                    <SelectItem value="login-acls">2. LoginACL (CIDR &amp; UTC Window)</SelectItem>
                    <SelectItem value="access-acls">3. AssetAccessACL (Ticket/MFA/Dual)</SelectItem>
                    <SelectItem value="clipboard-acls">4. ClipboardACL (Byte Cap)</SelectItem>
                    <SelectItem value="file-acls">5. FileTransferACL (SFTP)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {activeEngine === "asset-permissions" && (
              <div className="grid gap-2 md:grid-cols-5">
                <Field>
                  <FieldLabel>Subject / Role</FieldLabel>
                  <Input value={permSubject} onChange={(e) => setPermSubject(e.target.value)} />
                </Field>
                <Field>
                  <FieldLabel>ltree Prefix</FieldLabel>
                  <Input value={permLtree} onChange={(e) => setPermLtree(e.target.value)} />
                </Field>
                <Field>
                  <FieldLabel>Asset ID</FieldLabel>
                  <Input value={permAssetId} onChange={(e) => setPermAssetId(e.target.value)} />
                </Field>
                <Field>
                  <FieldLabel>Actions (CSV)</FieldLabel>
                  <Input value={permActions} onChange={(e) => setPermActions(e.target.value)} />
                </Field>
                <div className="flex items-end">
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={mutations.upsertAssetPermission.isPending}
                  >
                    <Plus className="size-4" data-icon="inline-start" />
                    Save Permission
                  </Button>
                </div>
              </div>
            )}

            {activeEngine === "login-acls" && (
              <div className="grid gap-2 md:grid-cols-6">
                <Field>
                  <FieldLabel>Rule Name</FieldLabel>
                  <Input
                    value={loginName}
                    onChange={(e) => setLoginName(e.target.value)}
                    placeholder="Corp VPN Only"
                  />
                </Field>
                <Field>
                  <FieldLabel>Zone</FieldLabel>
                  <Input value={loginZone} onChange={(e) => setLoginZone(e.target.value)} />
                </Field>
                <Field>
                  <FieldLabel>Allow CIDRs</FieldLabel>
                  <Input
                    value={loginAllowCidrs}
                    onChange={(e) => setLoginAllowCidrs(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel>Deny CIDRs</FieldLabel>
                  <Input
                    value={loginDenyCidrs}
                    onChange={(e) => setLoginDenyCidrs(e.target.value)}
                    placeholder="198.51.100.0/24"
                  />
                </Field>
                <Field>
                  <FieldLabel>UTC Hours (Start-End)</FieldLabel>
                  <div className="flex gap-1">
                    <Input
                      type="number"
                      min={0}
                      max={23}
                      value={loginStartHour}
                      onChange={(e) => setLoginStartHour(e.target.value)}
                    />
                    <Input
                      type="number"
                      min={0}
                      max={23}
                      value={loginEndHour}
                      onChange={(e) => setLoginEndHour(e.target.value)}
                    />
                  </div>
                </Field>
                <div className="flex items-end">
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={mutations.upsertLoginAcl.isPending || !loginName.trim()}
                  >
                    <Plus className="size-4" data-icon="inline-start" />
                    Save Login ACL
                  </Button>
                </div>
              </div>
            )}

            {activeEngine === "access-acls" && (
              <div className="grid gap-2 md:grid-cols-4">
                <Field>
                  <FieldLabel>Rule Name</FieldLabel>
                  <Input
                    value={accessName}
                    onChange={(e) => setAccessName(e.target.value)}
                    placeholder="OT Strict Gate"
                  />
                </Field>
                <Field>
                  <FieldLabel>Zone</FieldLabel>
                  <Input value={accessZone} onChange={(e) => setAccessZone(e.target.value)} />
                </Field>
                <div className="flex flex-wrap items-center gap-1.5 pt-5">
                  <Button
                    type="button"
                    size="sm"
                    variant={reqTicket ? "default" : "outline"}
                    onClick={() => setReqTicket((v) => !v)}
                  >
                    Ticket: {reqTicket ? "ON" : "OFF"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={reqMfa ? "default" : "outline"}
                    onClick={() => setReqMfa((v) => !v)}
                  >
                    MFA: {reqMfa ? "ON" : "OFF"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={reqDual ? "default" : "outline"}
                    onClick={() => setReqDual((v) => !v)}
                  >
                    Dual: {reqDual ? "ON" : "OFF"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={reqRotate ? "default" : "outline"}
                    onClick={() => setReqRotate((v) => !v)}
                  >
                    Rotate: {reqRotate ? "ON" : "OFF"}
                  </Button>
                </div>
                <div className="flex items-end">
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={mutations.upsertAccessAcl.isPending || !accessName.trim()}
                  >
                    <Plus className="size-4" data-icon="inline-start" />
                    Save Access ACL
                  </Button>
                </div>
              </div>
            )}

            {activeEngine === "clipboard-acls" && (
              <div className="grid gap-2 md:grid-cols-5">
                <Field>
                  <FieldLabel>Rule Name</FieldLabel>
                  <Input
                    value={clipName}
                    onChange={(e) => setClipName(e.target.value)}
                    placeholder="No SCADA Paste"
                  />
                </Field>
                <Field>
                  <FieldLabel>Zone</FieldLabel>
                  <Input value={clipZone} onChange={(e) => setClipZone(e.target.value)} />
                </Field>
                <Field>
                  <FieldLabel>Max Bytes</FieldLabel>
                  <Input
                    type="number"
                    min={0}
                    value={clipMaxBytes}
                    onChange={(e) => setClipMaxBytes(e.target.value)}
                  />
                </Field>
                <div className="flex items-end gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={clipCopy ? "default" : "outline"}
                    onClick={() => setClipCopy((v) => !v)}
                  >
                    Copy: {clipCopy ? "Allow" : "Deny"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={clipPaste ? "default" : "outline"}
                    onClick={() => setClipPaste((v) => !v)}
                  >
                    Paste: {clipPaste ? "Allow" : "Deny"}
                  </Button>
                </div>
                <div className="flex items-end">
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={mutations.upsertClipboardAcl.isPending || !clipName.trim()}
                  >
                    <Plus className="size-4" data-icon="inline-start" />
                    Save Clipboard ACL
                  </Button>
                </div>
              </div>
            )}

            {activeEngine === "file-acls" && (
              <div className="grid gap-2 md:grid-cols-5">
                <Field>
                  <FieldLabel>Rule Name</FieldLabel>
                  <Input
                    value={fileName}
                    onChange={(e) => setFileName(e.target.value)}
                    placeholder="Quarantine SFTP Cap"
                  />
                </Field>
                <Field>
                  <FieldLabel>Zone</FieldLabel>
                  <Input value={fileZone} onChange={(e) => setFileZone(e.target.value)} />
                </Field>
                <Field>
                  <FieldLabel>Max File (MB)</FieldLabel>
                  <Input
                    type="number"
                    min={0}
                    value={fileMaxMb}
                    onChange={(e) => setFileMaxMb(e.target.value)}
                  />
                </Field>
                <div className="flex items-end gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={fileUpload ? "default" : "outline"}
                    onClick={() => setFileUpload((v) => !v)}
                  >
                    Upload: {fileUpload ? "Allow" : "Deny"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={fileDownload ? "default" : "outline"}
                    onClick={() => setFileDownload((v) => !v)}
                  >
                    Download: {fileDownload ? "Allow" : "Deny"}
                  </Button>
                </div>
                <div className="flex items-end">
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={mutations.upsertFileAcl.isPending || !fileName.trim()}
                  >
                    <Plus className="size-4" data-icon="inline-start" />
                    Save File ACL
                  </Button>
                </div>
              </div>
            )}
          </form>

          {errorMsg && (
            <Alert variant="destructive">
              <AlertDescription>{errorMsg}</AlertDescription>
            </Alert>
          )}
          {statusMsg && <p className="text-xs text-muted">{statusMsg}</p>}
        </CardContent>
      </Card>

      <DataState
        isLoading={policiesQuery.isLoading}
        error={policiesQuery.error}
        onRetry={() => policiesQuery.refetch()}
      >
        {policies && (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <KeyRound className="size-4 text-dutchOrange" />
                  AssetPermission ({policies.asset_permissions.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="gap-2">
                {policies.asset_permissions.map((r) => (
                  <div key={r.id} className="rounded border border-hairline bg-canvas p-2 text-xs">
                    <div className="flex items-center justify-between gap-2 font-medium">
                      <span>{r.subject}</span>
                      <div className="flex items-center gap-1">
                        <Badge variant="success">{r.ltree_prefix}</Badge>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={`Delete ${r.id}`}
                          onClick={() => void handleDelete("asset-permissions", r.id)}
                        >
                          <Trash2 className="size-3" />
                        </Button>
                      </div>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-muted">
                      {r.asset_id} · {r.actions.join(", ")}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Wifi className="size-4 text-dutchOrange" />
                  LoginACL ({policies.login_acls.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="gap-2">
                {policies.login_acls.map((r) => (
                  <div key={r.id} className="rounded border border-hairline bg-canvas p-2 text-xs">
                    <div className="flex items-center justify-between gap-2 font-medium">
                      <span>{r.name}</span>
                      <div className="flex items-center gap-1">
                        <Badge variant="info">
                          {r.utc_hour_start}:00-{r.utc_hour_end}:59 UTC
                        </Badge>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={`Delete ${r.id}`}
                          onClick={() => void handleDelete("login-acls", r.id)}
                        >
                          <Trash2 className="size-3" />
                        </Button>
                      </div>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-muted">
                      allow={r.allow_cidrs.join(",")}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Shield className="size-4 text-dutchOrange" />
                  AssetAccessACL ({policies.access_acls.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="gap-2">
                {policies.access_acls.map((r) => (
                  <div key={r.id} className="rounded border border-hairline bg-canvas p-2 text-xs">
                    <div className="flex items-center justify-between gap-2 font-medium">
                      <span>{r.name}</span>
                      <div className="flex items-center gap-1">
                        <Badge variant="warning">{r.zone}</Badge>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={`Delete ${r.id}`}
                          onClick={() => void handleDelete("access-acls", r.id)}
                        >
                          <Trash2 className="size-3" />
                        </Button>
                      </div>
                    </div>
                    <p className="mt-1 text-[11px] text-muted">
                      Ticket={String(r.require_ticket)} · MFA={String(r.require_step_up_mfa)} ·
                      Dual={String(r.require_dual_approval)} · Rotate={String(r.auto_rotate_after_close)}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Terminal className="size-4 text-dutchOrange" />
                  CommandFilterACL ({policies.command_acls.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="gap-2">
                {policies.command_acls.map((r) => (
                  <div key={r.id} className="rounded border border-hairline bg-canvas p-2 text-xs">
                    <div className="flex items-center justify-between gap-2 font-medium">
                      <span>{r.name}</span>
                      <div className="flex items-center gap-1">
                        <Badge variant={r.decision === "deny" ? "danger" : "warning"}>
                          {r.decision}
                        </Badge>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={`Delete ${r.id}`}
                          onClick={() => void handleDelete("command-acls", r.id)}
                        >
                          <Trash2 className="size-3" />
                        </Button>
                      </div>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-muted">
                      /{r.pattern}/ ({r.zone})
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Clipboard className="size-4 text-dutchOrange" />
                  ClipboardACL ({policies.clipboard_acls.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="gap-2">
                {policies.clipboard_acls.map((r) => (
                  <div key={r.id} className="rounded border border-hairline bg-canvas p-2 text-xs">
                    <div className="flex items-center justify-between gap-2 font-medium">
                      <span>{r.name}</span>
                      <div className="flex items-center gap-1">
                        <Badge variant="default">{r.zone}</Badge>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={`Delete ${r.id}`}
                          onClick={() => void handleDelete("clipboard-acls", r.id)}
                        >
                          <Trash2 className="size-3" />
                        </Button>
                      </div>
                    </div>
                    <p className="mt-1 text-[11px] text-muted">
                      copy={String(r.allow_copy)} · paste={String(r.allow_paste)} · max_bytes=
                      {r.max_bytes}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <FolderLock className="size-4 text-dutchOrange" />
                  FileTransferACL ({policies.file_acls.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="gap-2">
                {policies.file_acls.map((r) => (
                  <div key={r.id} className="rounded border border-hairline bg-canvas p-2 text-xs">
                    <div className="flex items-center justify-between gap-2 font-medium">
                      <span>{r.name}</span>
                      <div className="flex items-center gap-1">
                        <Badge variant="default">{r.zone}</Badge>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={`Delete ${r.id}`}
                          onClick={() => void handleDelete("file-acls", r.id)}
                        >
                          <Trash2 className="size-3" />
                        </Button>
                      </div>
                    </div>
                    <p className="mt-1 text-[11px] text-muted">
                      upload={String(r.allow_upload)} · download={String(r.allow_download)} ·{" "}
                      {r.max_file_mb} MB
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}
      </DataState>
    </div>
  );
}
