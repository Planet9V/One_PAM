"use client";

import React, { useState } from "react";
import {
  Clipboard,
  FolderLock,
  KeyRound,
  Plus,
  Shield,
  Sparkles,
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
import {
  COMMAND_SAFETY_PRESETS,
  GUARDRAIL_ENGINE_LABELS,
  type GuardrailEngineKey,
} from "@/lib/workflowStudio";

const ENGINE_TABS: Array<{ key: GuardrailEngineKey; icon: React.ReactNode }> = [
  { key: "command-safety", icon: <Terminal className="size-3.5" /> },
  { key: "access-requirements", icon: <Shield className="size-3.5" /> },
  { key: "network-hours", icon: <Wifi className="size-3.5" /> },
  { key: "clipboard", icon: <Clipboard className="size-3.5" /> },
  { key: "file-transfers", icon: <FolderLock className="size-3.5" /> },
  { key: "scope-rules", icon: <KeyRound className="size-3.5" /> },
];

export function PolicyAclsPanel() {
  const { t } = useLanguage();
  const policiesQuery = usePoliciesQuery();
  const mutations = useUpsertPolicyMutations();
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<GuardrailEngineKey>("command-safety");

  const [cmdName, setCmdName] = useState("");
  const [cmdPattern, setCmdPattern] = useState("");
  const [cmdZone, setCmdZone] = useState("ot-scada");
  const [cmdDecision, setCmdDecision] = useState<"deny" | "require_approval" | "allow">("deny");

  const [permSubject, setPermSubject] = useState("Operator");
  const [permHierarchyPath, setPermHierarchyPath] = useState("eigenia");
  const [permAssetId, setPermAssetId] = useState("*");
  const [permActions, setPermActions] = useState("connect,upload,download,copy,paste");

  const [loginName, setLoginName] = useState("");
  const [loginZone, setLoginZone] = useState("*");
  const [loginAllowCidrs, setLoginAllowCidrs] = useState("0.0.0.0/0,::/0");
  const [loginDenyCidrs, setLoginDenyCidrs] = useState("");
  const [loginStartHour, setLoginStartHour] = useState("0");
  const [loginEndHour, setLoginEndHour] = useState("23");

  const [accessName, setAccessName] = useState("");
  const [accessZone, setAccessZone] = useState("ot-scada");
  const [reqTicket, setReqTicket] = useState(true);
  const [reqMfa, setReqMfa] = useState(true);
  const [reqDual, setReqDual] = useState(false);
  const [reqRotate, setReqRotate] = useState(true);

  const [clipName, setClipName] = useState("");
  const [clipZone, setClipZone] = useState("ot-scada");
  const [clipCopy, setClipCopy] = useState(true);
  const [clipPaste, setClipPaste] = useState(false);
  const [clipMaxBytes, setClipMaxBytes] = useState("4096");

  const [fileName, setFileName] = useState("");
  const [fileZone, setFileZone] = useState("ot-scada");
  const [fileUpload, setFileUpload] = useState(true);
  const [fileDownload, setFileDownload] = useState(true);
  const [fileMaxMb, setFileMaxMb] = useState("50");

  const policies = policiesQuery.data;

  const handleSaveCommandRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmdName.trim() || !cmdPattern.trim()) return;
    setErrorMsg(null);
    setStatusMsg("");
    try {
      await mutations.upsertCommandAcl.mutateAsync({
        id: `cmd-${Date.now()}`,
        name: cmdName.trim(),
        pattern: cmdPattern.trim(),
        zone: cmdZone.trim() || "*",
        decision: cmdDecision,
        enabled: true,
      });
      setCmdName("");
      setCmdPattern("");
      setStatusMsg("Command safety guardrail saved and enforced across SSH & Browser Terminal.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to save command safety guardrail."
      );
    }
  };

  const applyCommandPreset = (presetId: string) => {
    const preset = COMMAND_SAFETY_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActiveTab("command-safety");
    setCmdName(preset.name);
    setCmdPattern(preset.pattern);
    setCmdZone(preset.zone);
    setCmdDecision(preset.decision);
    setStatusMsg(`Pre-filled preset "${preset.label}". Review and click Save Guardrail.`);
  };

  const handleDelete = async (kind: PolicyAclKind, aclId: string) => {
    setErrorMsg(null);
    setStatusMsg("");
    try {
      await mutations.deletePolicyAcl.mutateAsync({ kind, aclId });
      setStatusMsg(`Removed guardrail rule (${aclId}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Failed to remove rule ${aclId}.`);
    }
  };

  const handleCreateOtherGuardrail = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg("");
    try {
      const ts = Date.now();
      if (activeTab === "scope-rules") {
        await mutations.upsertAssetPermission.mutateAsync({
          id: `perm-${ts}`,
          subject: permSubject.trim() || "Operator",
          ltree_prefix: permHierarchyPath.trim() || "eigenia",
          asset_id: permAssetId.trim() || "*",
          actions: permActions
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          enabled: true,
        });
        setStatusMsg("Scope permission rule saved.");
      } else if (activeTab === "network-hours") {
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
        setStatusMsg("Network & maintenance-hours guardrail saved.");
      } else if (activeTab === "access-requirements") {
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
        setStatusMsg("Zone access requirement guardrail saved.");
      } else if (activeTab === "clipboard") {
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
        setStatusMsg("Clipboard protection guardrail saved.");
      } else if (activeTab === "file-transfers") {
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
        setStatusMsg("File transfer cap guardrail saved.");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save guardrail.");
    }
  };

  const tabMeta = GUARDRAIL_ENGINE_LABELS[activeTab];

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>{t("policiesTitle")}</CardTitle>
              <CardDescription>
                Plain-English plant safety guardrails enforced automatically before and during every session.
              </CardDescription>
            </div>
            <Badge variant="accent">6 Safety Guardrail Layers Active</Badge>
          </div>
        </CardHeader>
        <CardContent className="gap-4">
          {/* Plain-English Category Tabs */}
          <div className="flex flex-wrap gap-2">
            {ENGINE_TABS.map(({ key, icon }) => {
              const info = GUARDRAIL_ENGINE_LABELS[key];
              const isActive = activeTab === key;
              return (
                <Button
                  key={key}
                  type="button"
                  size="sm"
                  variant={isActive ? "default" : "outline"}
                  onClick={() => setActiveTab(key)}
                >
                  {icon}
                  <span className="ml-1.5">{info.title}</span>
                </Button>
              );
            })}
          </div>

          <div className="rounded-lg border border-hairline bg-subtle/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-primary">{tabMeta.title}</h3>
                <p className="text-xs text-secondary">{tabMeta.subtitle}</p>
              </div>
              {activeTab === "command-safety" && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="flex items-center gap-1 text-[11px] font-medium text-secondary">
                    <Sparkles className="size-3 text-dutchOrange" />
                    Presets:
                  </span>
                  {COMMAND_SAFETY_PRESETS.map((preset) => (
                    <Button
                      key={preset.id}
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => applyCommandPreset(preset.id)}
                    >
                      {preset.label}
                    </Button>
                  ))}
                </div>
              )}
            </div>

            {activeTab === "command-safety" ? (
              <form
                onSubmit={handleSaveCommandRule}
                className="grid gap-3 rounded-lg border border-hairline bg-canvas p-4 md:grid-cols-5"
              >
                <Input
                  placeholder="Rule Name (e.g. Block Reboot)"
                  value={cmdName}
                  onChange={(e) => setCmdName(e.target.value)}
                />
                <Input
                  placeholder="Command Pattern (e.g. \\breboot\\b)"
                  value={cmdPattern}
                  onChange={(e) => setCmdPattern(e.target.value)}
                />
                <Input
                  placeholder="Security Zone (ot-scada or *)"
                  value={cmdZone}
                  onChange={(e) => setCmdZone(e.target.value)}
                />
                <Select
                  value={cmdDecision}
                  onValueChange={(v) => setCmdDecision(v as "deny" | "require_approval" | "allow")}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="deny">Block immediately</SelectItem>
                    <SelectItem value="require_approval">Hold for Supervisor Approval</SelectItem>
                    <SelectItem value="allow">Explicitly Allow</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  type="submit"
                  disabled={mutations.upsertCommandAcl.isPending || !cmdName.trim() || !cmdPattern.trim()}
                >
                  <Plus className="size-4" data-icon="inline-start" />
                  Save Guardrail
                </Button>
              </form>
            ) : (
              <form
                onSubmit={handleCreateOtherGuardrail}
                className="rounded-lg border border-hairline bg-canvas p-4"
              >
                {activeTab === "scope-rules" && (
                  <div className="grid gap-2 md:grid-cols-5">
                    <Field>
                      <FieldLabel>Team or Role</FieldLabel>
                      <Input value={permSubject} onChange={(e) => setPermSubject(e.target.value)} />
                    </Field>
                    <Field>
                      <FieldLabel>Site / Folder Path</FieldLabel>
                      <Input
                        value={permHierarchyPath}
                        onChange={(e) => setPermHierarchyPath(e.target.value)}
                      />
                    </Field>
                    <Field>
                      <FieldLabel>Target System (* = All)</FieldLabel>
                      <Input value={permAssetId} onChange={(e) => setPermAssetId(e.target.value)} />
                    </Field>
                    <Field>
                      <FieldLabel>Permitted Actions</FieldLabel>
                      <Input value={permActions} onChange={(e) => setPermActions(e.target.value)} />
                    </Field>
                    <div className="flex items-end">
                      <Button
                        type="submit"
                        className="w-full"
                        disabled={mutations.upsertAssetPermission.isPending}
                      >
                        <Plus className="size-4" data-icon="inline-start" />
                        Save Scope Rule
                      </Button>
                    </div>
                  </div>
                )}

                {activeTab === "network-hours" && (
                  <div className="grid gap-2 md:grid-cols-6">
                    <Field>
                      <FieldLabel>Guardrail Name</FieldLabel>
                      <Input
                        value={loginName}
                        onChange={(e) => setLoginName(e.target.value)}
                        placeholder="Plant Subnet Maintenance Window"
                      />
                    </Field>
                    <Field>
                      <FieldLabel>Zone</FieldLabel>
                      <Input value={loginZone} onChange={(e) => setLoginZone(e.target.value)} />
                    </Field>
                    <Field>
                      <FieldLabel>Allowed Subnets</FieldLabel>
                      <Input
                        value={loginAllowCidrs}
                        onChange={(e) => setLoginAllowCidrs(e.target.value)}
                      />
                    </Field>
                    <Field>
                      <FieldLabel>Blocked Subnets</FieldLabel>
                      <Input
                        value={loginDenyCidrs}
                        onChange={(e) => setLoginDenyCidrs(e.target.value)}
                        placeholder="198.51.100.0/24"
                      />
                    </Field>
                    <Field>
                      <FieldLabel>Allowed UTC Hours</FieldLabel>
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
                        Save Network Rule
                      </Button>
                    </div>
                  </div>
                )}

                {activeTab === "access-requirements" && (
                  <div className="grid gap-2 md:grid-cols-4">
                    <Field>
                      <FieldLabel>Guardrail Name</FieldLabel>
                      <Input
                        value={accessName}
                        onChange={(e) => setAccessName(e.target.value)}
                        placeholder="OT Plant Strict Entry"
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
                        Work Order: {reqTicket ? "Required" : "Optional"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={reqMfa ? "default" : "outline"}
                        onClick={() => setReqMfa((v) => !v)}
                      >
                        MFA: {reqMfa ? "Required" : "Optional"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={reqDual ? "default" : "outline"}
                        onClick={() => setReqDual((v) => !v)}
                      >
                        2 Supervisors: {reqDual ? "Required" : "No"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={reqRotate ? "default" : "outline"}
                        onClick={() => setReqRotate((v) => !v)}
                      >
                        Rotate Exit: {reqRotate ? "Yes" : "No"}
                      </Button>
                    </div>
                    <div className="flex items-end">
                      <Button
                        type="submit"
                        className="w-full"
                        disabled={mutations.upsertAccessAcl.isPending || !accessName.trim()}
                      >
                        <Plus className="size-4" data-icon="inline-start" />
                        Save Entry Rule
                      </Button>
                    </div>
                  </div>
                )}

                {activeTab === "clipboard" && (
                  <div className="grid gap-2 md:grid-cols-5">
                    <Field>
                      <FieldLabel>Guardrail Name</FieldLabel>
                      <Input
                        value={clipName}
                        onChange={(e) => setClipName(e.target.value)}
                        placeholder="Block Paste into SCADA"
                      />
                    </Field>
                    <Field>
                      <FieldLabel>Zone</FieldLabel>
                      <Input value={clipZone} onChange={(e) => setClipZone(e.target.value)} />
                    </Field>
                    <Field>
                      <FieldLabel>Max Copy Size (Bytes)</FieldLabel>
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
                        Copy Out: {clipCopy ? "Allow" : "Block"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={clipPaste ? "default" : "outline"}
                        onClick={() => setClipPaste((v) => !v)}
                      >
                        Paste In: {clipPaste ? "Allow" : "Block"}
                      </Button>
                    </div>
                    <div className="flex items-end">
                      <Button
                        type="submit"
                        className="w-full"
                        disabled={mutations.upsertClipboardAcl.isPending || !clipName.trim()}
                      >
                        <Plus className="size-4" data-icon="inline-start" />
                        Save Clipboard Rule
                      </Button>
                    </div>
                  </div>
                )}

                {activeTab === "file-transfers" && (
                  <div className="grid gap-2 md:grid-cols-5">
                    <Field>
                      <FieldLabel>Guardrail Name</FieldLabel>
                      <Input
                        value={fileName}
                        onChange={(e) => setFileName(e.target.value)}
                        placeholder="Quarantine File Size Limit"
                      />
                    </Field>
                    <Field>
                      <FieldLabel>Zone</FieldLabel>
                      <Input value={fileZone} onChange={(e) => setFileZone(e.target.value)} />
                    </Field>
                    <Field>
                      <FieldLabel>Max File Size (MB)</FieldLabel>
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
                        Uploads: {fileUpload ? "Allow" : "Block"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={fileDownload ? "default" : "outline"}
                        onClick={() => setFileDownload((v) => !v)}
                      >
                        Downloads: {fileDownload ? "Allow" : "Block"}
                      </Button>
                    </div>
                    <div className="flex items-end">
                      <Button
                        type="submit"
                        className="w-full"
                        disabled={mutations.upsertFileAcl.isPending || !fileName.trim()}
                      >
                        <Plus className="size-4" data-icon="inline-start" />
                        Save File Rule
                      </Button>
                    </div>
                  </div>
                )}
              </form>
            )}
          </div>

          {errorMsg && (
            <Alert variant="destructive">
              <AlertDescription>{errorMsg}</AlertDescription>
            </Alert>
          )}
          {statusMsg && (
            <Alert variant="info">
              <AlertDescription>{statusMsg}</AlertDescription>
            </Alert>
          )}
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
                  <Terminal className="size-4 text-dutchOrange" />
                  Command Safety ({policies.command_acls.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="gap-2">
                {policies.command_acls.map((r) => (
                  <div key={r.id} className="rounded border border-hairline bg-canvas p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2 font-medium">
                      <span>{r.name}</span>
                      <div className="flex items-center gap-1">
                        <Badge variant={r.decision === "deny" ? "danger" : r.decision === "require_approval" ? "warning" : "success"}>
                          {r.decision === "require_approval" ? "Hold for Approval" : r.decision === "deny" ? "Blocked" : "Allowed"}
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
                      Pattern: {r.pattern} · Zone: {r.zone}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Shield className="size-4 text-dutchOrange" />
                  Access Requirements ({policies.access_acls.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="gap-2">
                {policies.access_acls.map((r) => (
                  <div key={r.id} className="rounded border border-hairline bg-canvas p-2.5 text-xs">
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
                    <p className="mt-1 text-[11px] text-secondary">
                      {[
                        r.require_ticket ? "Work order required" : "Work order optional",
                        r.require_step_up_mfa ? "MFA step-up" : "No step-up MFA",
                        r.require_dual_approval ? "Dual approval" : "Single approver",
                        r.auto_rotate_after_close ? "Auto-rotates on exit" : "Manual rotation",
                      ].join(" · ")}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Wifi className="size-4 text-dutchOrange" />
                  Network &amp; Hours ({policies.login_acls.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="gap-2">
                {policies.login_acls.map((r) => (
                  <div key={r.id} className="rounded border border-hairline bg-canvas p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2 font-medium">
                      <span>{r.name}</span>
                      <div className="flex items-center gap-1">
                        <Badge variant="info">
                          {r.utc_hour_start}:00–{r.utc_hour_end}:59 UTC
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
                    <p className="mt-1 text-[11px] text-secondary">
                      Allowed networks: {r.allow_cidrs.join(", ") || "None"}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Clipboard className="size-4 text-dutchOrange" />
                  Clipboard Protection ({policies.clipboard_acls.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="gap-2">
                {policies.clipboard_acls.map((r) => (
                  <div key={r.id} className="rounded border border-hairline bg-canvas p-2.5 text-xs">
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
                    <p className="mt-1 text-[11px] text-secondary">
                      Copy {r.allow_copy ? "allowed" : "blocked"} · Paste {r.allow_paste ? "allowed" : "blocked"} · Limit {r.max_bytes} bytes
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <FolderLock className="size-4 text-dutchOrange" />
                  File Transfers ({policies.file_acls.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="gap-2">
                {policies.file_acls.map((r) => (
                  <div key={r.id} className="rounded border border-hairline bg-canvas p-2.5 text-xs">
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
                    <p className="mt-1 text-[11px] text-secondary">
                      Uploads {r.allow_upload ? "allowed" : "blocked"} · Downloads {r.allow_download ? "allowed" : "blocked"} · Max {r.max_file_mb} MB
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <KeyRound className="size-4 text-dutchOrange" />
                  Scope Rules ({policies.asset_permissions.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="gap-2">
                {policies.asset_permissions.map((r) => (
                  <div key={r.id} className="rounded border border-hairline bg-canvas p-2.5 text-xs">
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
                    <p className="mt-1 text-[11px] text-secondary">
                      Target: {r.asset_id} · Actions: {r.actions.join(", ")}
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
