"use client";

import React, { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Download,
  FlaskConical,
  KeyRound,
  Lock,
  Play,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { AIRLOCK_QUERY_KEYS } from "@/hooks/useAirlockQueries";
import {
  AccessOnboardingDraft,
  AccessOnboardingRecommendOut,
  deleteOnboardingBlueprint,
  listOnboardingBlueprints,
  OnboardingApprovalMode,
  OnboardingBlueprintOut,
  provisionAccessPath,
  ProvisionAccessPathOut,
  recommendAccessOnboarding,
  testAccessPath,
  TestAccessPathOut,
} from "@/lib/api";

interface AccessOnboardingWizardProps {
  nodeId: string;
  initialStep?: number;
  autoRunTest?: boolean;
  onClose: () => void;
}

const STEPS = [
  { id: 1, label: "1. Posture & AI Plan" },
  { id: 2, label: "2. Who & Vault" },
  { id: 3, label: "3. Approvals & Window" },
  { id: 4, label: "4. OT Safety & Rules" },
  { id: 5, label: "5. Provision & Test" },
];

const GAP_LABELS: Record<string, string> = {
  asset_registered: "Asset Inventory",
  vault_credential: "Vaulted Credential",
  standing_privilege: "Zero Standing Paths",
  access_policy: "Access & CIDR Policies",
  approval_workflow: "Approval Workflow",
  email_notifications: "Outbound Email Bus",
};

const APPROVAL_MODE_LABELS: Record<string, string> = {
  dual_4eyes: "4-Eyes Dual Approval",
  single_approver: "Single Approver",
  break_glass: "Break-Glass Emergency",
  auto: "Automated Policy Window",
};

export function AccessOnboardingWizard({
  nodeId,
  initialStep = 1,
  autoRunTest = false,
  onClose,
}: AccessOnboardingWizardProps) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState(initialStep);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [rec, setRec] = useState<AccessOnboardingRecommendOut | null>(null);
  const [draft, setDraft] = useState<AccessOnboardingDraft | null>(null);
  const [blueprints, setBlueprints] = useState<OnboardingBlueprintOut[]>([]);
  const [provisioning, setProvisioning] = useState(false);
  const [provisionResult, setProvisionResult] = useState<ProvisionAccessPathOut | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestAccessPathOut | null>(null);
  const [testCommand, setTestCommand] = useState("breaker_trip");
  const [testIp, setTestIp] = useState("10.10.1.50");
  const [sendTestEmail, setSendTestEmail] = useState(false);
  const [testEmailRecipient, setTestEmailRecipient] = useState("");

  async function loadRecommendation(preset?: string, useAi = true) {
    setLoading(true);
    setError("");
    try {
      const [recOut, bps] = await Promise.all([
        recommendAccessOnboarding({
          node_id: nodeId,
          preset: preset ?? null,
          use_ai: useAi,
        }),
        listOnboardingBlueprints().catch(() => []),
      ]);
      setRec(recOut);
      setDraft(recOut.draft);
      setBlueprints(bps);
      if (autoRunTest && recOut.draft) {
        await runLiveTest(recOut.draft);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadRecommendation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeId]);

  async function handleProvision() {
    if (!draft) return;
    setProvisioning(true);
    setError("");
    try {
      const res = await provisionAccessPath(draft);
      setProvisionResult(res);
      const bps = await listOnboardingBlueprints().catch(() => []);
      setBlueprints(bps);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.topology }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.assets }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.workflows }),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setProvisioning(false);
    }
  }

  async function runLiveTest(targetDraft?: AccessOnboardingDraft) {
    const active = targetDraft ?? draft;
    if (!active) return;
    setTesting(true);
    setError("");
    try {
      const res = await testAccessPath({
        asset_id: active.asset_id,
        zone: active.zone,
        test_subject: active.subjects[0] || "Operator",
        test_source_ip: testIp.trim() || "10.10.1.50",
        test_command: testCommand.trim() || "breaker_trip",
        send_test_email: sendTestEmail,
        test_email_recipient: testEmailRecipient.trim() || null,
      });
      setTestResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setTesting(false);
    }
  }

  function applyBlueprint(bp: OnboardingBlueprintOut) {
    if (!draft) return;
    setDraft({
      ...bp.draft,
      asset_id: draft.asset_id,
      asset_name: draft.asset_name,
      zone: draft.zone,
      address: draft.address,
      blueprint_name: null,
    });
    setProvisionResult(null);
    setStep(2);
  }

  function downloadReadinessCertificate() {
    if (!testResult) return;
    const blob = new Blob([JSON.stringify(testResult, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${testResult.certificate_id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="AI Access Onboarding Wizard"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-hairline bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-subtle px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Sparkles className="size-4 text-dutchOrange" />
            <div>
              <h2 className="text-sm font-bold text-primary">
                AI Access Onboarding &amp; Live Readiness Wizard
              </h2>
              <p className="text-xs text-muted">
                {rec
                  ? `${rec.asset_name} (${rec.asset_id}) · zone ${rec.zone}`
                  : `Inspecting target node ${nodeId}...`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {rec && (
              <Badge variant={rec.ai_used ? "accent" : "info"}>
                {rec.ai_used ? "AI Recommended" : "OT Blueprint Engine"}
              </Badge>
            )}
            <Button type="button" variant="ghost" size="sm" onClick={onClose} aria-label="Close wizard">
              <X className="size-4" />
            </Button>
          </div>
        </div>

        {/* Step Navigation Bar */}
        <div className="flex flex-wrap gap-1.5 border-b border-hairline bg-canvas px-5 py-2.5">
          {STEPS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStep(s.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                step === s.id
                  ? "bg-dutchOrange text-white"
                  : "border border-hairline bg-surface text-secondary hover:text-primary"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {loading || !draft || !rec ? (
            <div className="py-12 text-center text-muted">
              Inspecting live AssetStore, Vault, 6 Policy ACLs, Workflows, and Graph edges...
            </div>
          ) : (
            <>
              {/* Step 1: Posture Gaps & AI/Preset Model */}
              {step === 1 && (
                <div className="space-y-4">
                  <Card className="border-hairline bg-canvas">
                    <CardHeader className="pb-2">
                      <CardTitle className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1.5">
                          <Bot className="size-3.5 text-dutchOrange" />
                          Recommendation Rationale
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => void loadRecommendation(undefined, true)}
                        >
                          <Sparkles className="size-3" data-icon="inline-start" />
                          Re-Analyze with AI
                        </Button>
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="text-xs text-secondary">{rec.rationale}</CardContent>
                  </Card>

                  <div>
                    <p className="mb-2 font-semibold text-primary">Live Posture Gap Check</p>
                    <div className="grid gap-2 md:grid-cols-2">
                      {rec.gaps.map((g) => (
                        <div
                          key={g.check}
                          className="flex items-start gap-2 rounded border border-hairline bg-canvas p-2.5"
                        >
                          {g.status === "ok" ? (
                            <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-500" />
                          ) : (
                            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-500" />
                          )}
                          <div>
                            <div className="flex items-center gap-1.5 font-semibold text-primary">
                              <span>{GAP_LABELS[g.check] ?? g.check}</span>
                              <Badge
                                variant={
                                  g.status === "ok"
                                    ? "success"
                                    : g.status === "warning"
                                      ? "warning"
                                      : "danger"
                                }
                              >
                                {g.status}
                              </Badge>
                            </div>
                            <p className="mt-0.5 text-muted">{g.detail}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="mb-2 font-semibold text-primary">Quick-Apply Standard Pattern</p>
                    <div className="grid gap-2 md:grid-cols-2">
                      {rec.presets.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => void loadRecommendation(p.id, true)}
                          className="rounded border border-hairline bg-canvas p-2.5 text-left hover:border-dutchOrange"
                        >
                          <p className="font-semibold text-primary">{p.label}</p>
                          <p className="mt-0.5 text-muted">{p.summary}</p>
                        </button>
                      ))}
                    </div>
                  </div>

                  {blueprints.length > 0 && (
                    <div>
                      <p className="mb-2 font-semibold text-primary">Saved Repeatable Blueprints</p>
                      <div className="grid gap-2 md:grid-cols-2">
                        {blueprints.map((bp) => (
                          <div
                            key={bp.id}
                            className="flex items-center justify-between gap-2 rounded border border-hairline bg-canvas p-2.5"
                          >
                            <button
                              type="button"
                              onClick={() => applyBlueprint(bp)}
                              className="text-left"
                            >
                              <p className="font-semibold text-primary">{bp.name}</p>
                              <p className="text-muted">
                                {APPROVAL_MODE_LABELS[bp.draft?.approval_mode] ?? bp.draft?.approval_mode ?? ""} ·{" "}
                                {(bp.draft?.protocols ?? []).join(", ") || bp.description}
                              </p>
                            </button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                void deleteOnboardingBlueprint(bp.id).then(() =>
                                  setBlueprints((prev) => prev.filter((item) => item.id !== bp.id))
                                )
                              }
                            >
                              <Trash2 className="size-3.5 text-muted" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Step 2: Who Connects & Vault Isolation */}
              {step === 2 && (
                <div className="grid gap-4 md:grid-cols-2">
                  <Field>
                    <FieldLabel>Target Asset ID &amp; Endpoint</FieldLabel>
                    <Input
                      value={`${draft.asset_id} (${draft.address})`}
                      readOnly
                      className="bg-subtle"
                    />
                  </Field>
                  <Field>
                    <FieldLabel>Allowed Subjects / Roles (comma-separated)</FieldLabel>
                    <Input
                      value={draft.subjects.join(", ")}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          subjects: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel>Permitted Protocols (comma-separated)</FieldLabel>
                    <Input
                      value={draft.protocols.join(", ")}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          protocols: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel>Vaulted Target Account Username</FieldLabel>
                    <Input
                      value={draft.vault_username}
                      onChange={(e) => setDraft({ ...draft, vault_username: e.target.value })}
                    />
                  </Field>
                  <Field className="md:col-span-2">
                    <FieldLabel>
                      Create / Update Envelope-Encrypted Secret (optional — stored AES-256-GCM; leave
                      blank to keep existing)
                    </FieldLabel>
                    <Input
                      type="password"
                      placeholder={
                        rec.existing_vault_accounts.length > 0
                          ? `Existing vaulted account ready (${String(rec.existing_vault_accounts[0].id)})`
                          : "Enter target password or SSH/API token to vault"
                      }
                      value={draft.create_vault_secret ?? ""}
                      onChange={(e) =>
                        setDraft({ ...draft, create_vault_secret: e.target.value || null })
                      }
                    />
                  </Field>
                  <div className="flex items-center gap-2 md:col-span-2">
                    <input
                      type="checkbox"
                      id="wiz-vendor-share"
                      className="size-4 accent-dutchOrange"
                      checked={draft.allow_vendor_guest_share}
                      onChange={(e) =>
                        setDraft({ ...draft, allow_vendor_guest_share: e.target.checked })
                      }
                    />
                    <label htmlFor="wiz-vendor-share" className="text-secondary">
                      Allow single-use Guest Vendor Airlock links (<code>/share/[shareId]</code>) for
                      approved work orders
                    </label>
                  </div>
                </div>
              )}

              {/* Step 3: Who Approves, How & When */}
              {step === 3 && (
                <div className="grid gap-4 md:grid-cols-2">
                  <Field>
                    <FieldLabel>Approval Mode</FieldLabel>
                    <select
                      className="h-9 w-full rounded-md border border-hairline bg-canvas px-3 text-xs text-primary"
                      value={draft.approval_mode}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          approval_mode: e.target.value as OnboardingApprovalMode,
                        })
                      }
                    >
                      <option value="dual_4eyes">4-Eyes Dual Approver (OT Recommended)</option>
                      <option value="single_approver">Single Approver JIT</option>
                      <option value="break_glass">2:00 AM Break-Glass + Auto-Rotate</option>
                      <option value="auto">Automatic within Policy Window</option>
                    </select>
                  </Field>
                  <Field>
                    <FieldLabel>Max Session TTL (minutes)</FieldLabel>
                    <Input
                      type="number"
                      min={5}
                      max={1440}
                      value={draft.ttl_minutes}
                      onChange={(e) =>
                        setDraft({ ...draft, ttl_minutes: Math.max(5, Number(e.target.value) || 45) })
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel>Designated Approvers (comma-separated)</FieldLabel>
                    <Input
                      value={draft.approvers.join(", ")}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          approvers: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel>Allowed Source CIDRs</FieldLabel>
                    <Input
                      value={draft.allow_cidrs.join(", ")}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          allow_cidrs: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                    />
                  </Field>
                  <div className="space-y-2 md:col-span-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        id="wiz-ticket"
                        className="size-4 accent-dutchOrange"
                        checked={draft.require_ticket}
                        onChange={(e) => setDraft({ ...draft, require_ticket: e.target.checked })}
                      />
                      <label htmlFor="wiz-ticket" className="text-secondary">
                        Require approved Ticket Desk / ITSM work order before elevation
                      </label>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        id="wiz-mfa"
                        className="size-4 accent-dutchOrange"
                        checked={draft.require_step_up_mfa}
                        onChange={(e) =>
                          setDraft({ ...draft, require_step_up_mfa: e.target.checked })
                        }
                      />
                      <label htmlFor="wiz-mfa" className="text-secondary">
                        Require Passkey / TOTP step-up MFA on connect
                      </label>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        id="wiz-convert-jit"
                        className="size-4 accent-dutchOrange"
                        checked={draft.convert_standing_to_jit}
                        onChange={(e) =>
                          setDraft({ ...draft, convert_standing_to_jit: e.target.checked })
                        }
                      />
                      <label htmlFor="wiz-convert-jit" className="text-secondary">
                        Convert any standing graph paths into animated JIT-only paths on the Access Map
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* Step 4: OT Physical Safety & Sentinel Guardrails */}
              {step === 4 && (
                <div className="space-y-4">
                  <Field>
                    <FieldLabel>Blocked High-Risk Commands (comma-separated regex patterns)</FieldLabel>
                    <Input
                      value={draft.blocked_command_patterns.join(", ")}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          blocked_command_patterns: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                    />
                  </Field>
                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="flex items-center gap-2 rounded border border-hairline bg-canvas p-2.5">
                      <input
                        type="checkbox"
                        className="size-4 accent-dutchOrange"
                        checked={draft.ot_soft_exit}
                        onChange={(e) => setDraft({ ...draft, ot_soft_exit: e.target.checked })}
                      />
                      <span>Enable OT-Safe Soft-Exit Freeze (Zero PLC/Relay Bricking)</span>
                    </label>
                    <label className="flex items-center gap-2 rounded border border-hairline bg-canvas p-2.5">
                      <input
                        type="checkbox"
                        className="size-4 accent-dutchOrange"
                        checked={draft.auto_rotate_after_close}
                        onChange={(e) =>
                          setDraft({ ...draft, auto_rotate_after_close: e.target.checked })
                        }
                      />
                      <span>Target-First Credential Rotation After Session Close</span>
                    </label>
                    <label className="flex items-center gap-2 rounded border border-hairline bg-canvas p-2.5">
                      <input
                        type="checkbox"
                        className="size-4 accent-dutchOrange"
                        checked={draft.allow_paste}
                        onChange={(e) => setDraft({ ...draft, allow_paste: e.target.checked })}
                      />
                      <span>Allow Clipboard Paste into Target Session</span>
                    </label>
                    <label className="flex items-center gap-2 rounded border border-hairline bg-canvas p-2.5">
                      <input
                        type="checkbox"
                        className="size-4 accent-dutchOrange"
                        checked={draft.allow_download}
                        onChange={(e) => setDraft({ ...draft, allow_download: e.target.checked })}
                      />
                      <span>Allow File Download from Target (SFTP AV/CDR still enforced)</span>
                    </label>
                    <label className="flex items-center gap-2 rounded border border-hairline bg-canvas p-2.5 md:col-span-2">
                      <input
                        type="checkbox"
                        className="size-4 accent-dutchOrange"
                        checked={draft.read_only_sis}
                        onChange={(e) => setDraft({ ...draft, read_only_sis: e.target.checked })}
                      />
                      <span>Enforce Read-Only Safety Instrumented System (SIS) HTTP Lock</span>
                    </label>
                  </div>
                  <Field>
                    <FieldLabel>
                      Save as Repeatable Organizational Blueprint (optional name to clone across 10–50
                      substations)
                    </FieldLabel>
                    <Input
                      placeholder="e.g., Substation HMI — NERC CIP Standard"
                      value={draft.blueprint_name ?? ""}
                      onChange={(e) =>
                        setDraft({ ...draft, blueprint_name: e.target.value || null })
                      }
                    />
                  </Field>
                </div>
              )}

              {/* Step 5: Real Provisioning & 6-Gate Live Readiness Test */}
              {step === 5 && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-hairline bg-canvas p-3">
                    <Button
                      type="button"
                      disabled={provisioning}
                      onClick={() => void handleProvision()}
                    >
                      <KeyRound className="size-3.5" data-icon="inline-start" />
                      {provisioning ? "Provisioning Real Policies..." : "Provision to Production"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={testing}
                      onClick={() => void runLiveTest()}
                    >
                      <Play className="size-3.5 text-dutchOrange" data-icon="inline-start" />
                      {testing ? "Running 6 Live Gates..." : "Test Access Path (6 Live Gates)"}
                    </Button>
                    {testResult && (
                      <Button type="button" variant="outline" onClick={downloadReadinessCertificate}>
                        <Download className="size-3.5" data-icon="inline-start" />
                        Export Readiness Cert ({testResult.certificate_id})
                      </Button>
                    )}
                  </div>

                  {/* Test Inputs */}
                  <div className="grid gap-3 rounded-lg border border-hairline bg-canvas p-3 md:grid-cols-3">
                    <Field>
                      <FieldLabel>Test Source IP</FieldLabel>
                      <Input value={testIp} onChange={(e) => setTestIp(e.target.value)} />
                    </Field>
                    <Field>
                      <FieldLabel>Test High-Risk Command</FieldLabel>
                      <Input value={testCommand} onChange={(e) => setTestCommand(e.target.value)} />
                    </Field>
                    <Field>
                      <FieldLabel>Optional Live Email Check</FieldLabel>
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          className="size-4 accent-dutchOrange"
                          checked={sendTestEmail}
                          onChange={(e) => setSendTestEmail(e.target.checked)}
                        />
                        <Input
                          placeholder="approver@eigenia.nl"
                          value={testEmailRecipient}
                          onChange={(e) => setTestEmailRecipient(e.target.value)}
                          disabled={!sendTestEmail}
                        />
                      </div>
                    </Field>
                  </div>

                  {provisionResult && (
                    <Alert variant="info">
                      <AlertDescription>
                        <p className="font-semibold text-primary">
                          Provisioned workflow <code>{provisionResult.workflow_id}</code> · converted{" "}
                          {provisionResult.converted_standing_edges} standing path(s) · audited{" "}
                          <code>{provisionResult.audit_event_ids[0]}</code>
                        </p>
                        <ul className="mt-1 list-disc pl-4 text-secondary">
                          {provisionResult.steps.map((st) => (
                            <li key={st.step}>{st.detail}</li>
                          ))}
                        </ul>
                      </AlertDescription>
                    </Alert>
                  )}

                  {testResult && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 font-semibold text-primary">
                          <FlaskConical className="size-4 text-dutchOrange" />
                          <span>
                            6-Gate Readiness Result: {testResult.passed_count}/
                            {testResult.total_count} Passed
                          </span>
                        </div>
                        <Badge variant={testResult.overall_ready ? "success" : "danger"}>
                          {testResult.overall_ready ? "READY FOR PRODUCTION" : "HARD FAILURE"}
                        </Badge>
                      </div>
                      <div className="grid gap-2 md:grid-cols-2">
                        {testResult.gates.map((gate) => (
                          <div
                            key={gate.gate_id}
                            className="rounded border border-hairline bg-canvas p-2.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-primary">{gate.title}</span>
                              <Badge
                                variant={
                                  gate.status === "pass"
                                    ? "success"
                                    : gate.status === "warn"
                                      ? "warning"
                                      : "danger"
                                }
                              >
                                {gate.status.toUpperCase()}
                              </Badge>
                            </div>
                            <p className="mt-1 text-muted">{gate.detail}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-hairline bg-subtle px-5 py-3">
          <div className="flex items-center gap-1.5 text-[11px] text-muted">
            <Lock className="size-3.5 text-dutchOrange" />
            Wired directly to AssetStore, Envelope Vault, 6 Policy ACLs, Workflows &amp; Audit Chain
          </div>
          <div className="flex items-center gap-2">
            {step > 1 && (
              <Button type="button" variant="outline" size="sm" onClick={() => setStep(step - 1)}>
                Back
              </Button>
            )}
            {step < 5 ? (
              <Button type="button" size="sm" onClick={() => setStep(step + 1)}>
                Next Step
              </Button>
            ) : (
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
                <ShieldCheck className="size-3.5" data-icon="inline-start" />
                Done
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
