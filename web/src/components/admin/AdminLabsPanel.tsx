"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  CheckCircle2,
  Download,
  ExternalLink,
  FlaskConical,
  Network,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
} from "lucide-react";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/context/AuthContext";
import {
  useActivateAdminLabMutation,
  useAdminLabsQuery,
  useApplyAdminLabPresetMutation,
  useDeactivateAdminLabMutation,
  useDeleteAdminLabProfileMutation,
  useLoadAdminLabProfileMutation,
  useSaveAdminLabProfileMutation,
  useUpdateAdminLabConfigMutation,
} from "@/hooks/useAirlockQueries";
import {
  buildOtPortalProxyUrl,
  LabConfigProfile,
  LabEnvironment,
  LabLiveStatus,
  LabPamOverrides,
  LabProfileLabEntry,
  probeAdminLabStatus,
  testAccessPath,
  TestAccessPathOut,
} from "@/lib/api";

const SECTOR_FILTERS: Array<{ id: string; label: string }> = [
  { id: "all", label: "All Sectors" },
  { id: "energy", label: "Energy" },
  { id: "water", label: "Water" },
  { id: "transportation", label: "Transportation" },
  { id: "chemical", label: "Chemical" },
  { id: "electric_coop", label: "Co-op SCADA" },
];

export function sectorBadgeLabel(sector: LabEnvironment["sector"]): string {
  switch (sector) {
    case "energy":
      return "Energy";
    case "water":
      return "Water";
    case "transportation":
      return "Transportation";
    case "chemical":
      return "Chemical";
    case "electric_coop":
      return "Electric Co-op";
  }
}

export function severityVariant(
  severity: "nominal" | "stress" | "attack" | "audit"
): "success" | "warning" | "danger" | "info" {
  switch (severity) {
    case "nominal":
      return "success";
    case "stress":
      return "warning";
    case "attack":
      return "danger";
    case "audit":
      return "info";
  }
}

export function AdminLabsPanel() {
  const { principal } = useAuth();
  const labsQuery = useAdminLabsQuery();
  const activateMutation = useActivateAdminLabMutation();
  const deactivateMutation = useDeactivateAdminLabMutation();
  const updateConfigMutation = useUpdateAdminLabConfigMutation();
  const applyPresetMutation = useApplyAdminLabPresetMutation();
  const loadProfileMutation = useLoadAdminLabProfileMutation();
  const saveProfileMutation = useSaveAdminLabProfileMutation();
  const deleteProfileMutation = useDeleteAdminLabProfileMutation();

  const labs = labsQuery.data?.labs ?? [];
  const profiles = labsQuery.data?.profiles ?? [];

  const canManageLabs =
    !principal?.authenticated ||
    principal.role === "SystemAdmin" ||
    principal.role === "Approver" ||
    Boolean(principal.permissions?.includes("*")) ||
    Boolean(principal.permissions?.includes("graph:onboard"));

  const [sectorFilter, setSectorFilter] = useState<string>("all");
  const [selectedLabId, setSelectedLabId] = useState<string>("energy_substation_ems");
  const [selectedProfileId, setSelectedProfileId] = useState<string>("golden_3_sector");

  const [draftParams, setDraftParams] = useState<Record<string, unknown>>({});
  const [draftPam, setDraftPam] = useState<LabPamOverrides>({
    approval_mode: "dual_4eyes",
    ttl_minutes: 45,
    require_ticket: true,
    ot_soft_exit: true,
    read_only_sis: false,
    malcolm_forwarding_enabled: true,
  });
  const [draftEndpoint, setDraftEndpoint] = useState<string>("");

  const [liveProbe, setLiveProbe] = useState<LabLiveStatus | null>(null);
  const [probeBusy, setProbeBusy] = useState(false);
  const [testReport, setTestReport] = useState<TestAccessPathOut | null>(null);
  const [testBusy, setTestBusy] = useState(false);

  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [profileNameInput, setProfileNameInput] = useState("");
  const [profileDescInput, setProfileDescInput] = useState("");
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const [notice, setNotice] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");

  const filteredLabs = useMemo(() => {
    if (sectorFilter === "all") return labs;
    return labs.filter((lab) => lab.sector === sectorFilter);
  }, [labs, sectorFilter]);

  const selectedLab = useMemo(
    () => labs.find((l) => l.id === selectedLabId) ?? labs[0] ?? null,
    [labs, selectedLabId]
  );

  const selectedProfile = useMemo(
    () => profiles.find((p) => p.id === selectedProfileId) ?? profiles[0] ?? null,
    [profiles, selectedProfileId]
  );

  useEffect(() => {
    if (!selectedLab) return;
    setDraftParams(selectedLab.parameters);
    setDraftPam(selectedLab.pam_overrides);
    setDraftEndpoint(selectedLab.endpoint_url);
    setLiveProbe(null);
    setTestReport(null);
  }, [
    selectedLab?.id,
    selectedLab?.updated_at,
    selectedLab?.active_preset_id,
    selectedLab?.endpoint_url,
  ]);

  const activeCount = labs.filter((l) => l.active).length;
  const totalWiredAssets = labs.reduce((acc, l) => acc + l.installed_assets_count, 0);
  const malcolmEnabledCount = labs.filter(
    (l) => l.active && l.pam_overrides.malcolm_forwarding_enabled
  ).length;

  const busy =
    activateMutation.isPending ||
    deactivateMutation.isPending ||
    updateConfigMutation.isPending ||
    applyPresetMutation.isPending ||
    loadProfileMutation.isPending ||
    saveProfileMutation.isPending ||
    deleteProfileMutation.isPending;

  async function runActivateToggle(lab: LabEnvironment) {
    setErrorMsg("");
    setNotice("");
    try {
      if (lab.active) {
        const res = await deactivateMutation.mutateAsync(lab.id);
        setNotice(`Deactivated ${lab.name} (${res.assets_affected.length} assets cleaned up).`);
      } else {
        const res = await activateMutation.mutateAsync({
          labId: lab.id,
          presetId: lab.active_preset_id || null,
        });
        setSelectedLabId(lab.id);
        setNotice(
          `Activated ${lab.name} (${res.assets_affected.length} assets wired, sync: ${res.sync_status}).`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  async function runApplyValues(lab: LabEnvironment) {
    setErrorMsg("");
    setNotice("");
    try {
      const res = await updateConfigMutation.mutateAsync({
        labId: lab.id,
        parameters: draftParams,
        pam_overrides: draftPam,
        endpoint_url: draftEndpoint,
      });
      setNotice(
        `Applied live parameters & PAM overrides to ${lab.name} (sync: ${res.sync_status}).`
      );
      const probed = await probeAdminLabStatus(lab.id);
      setLiveProbe(probed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  async function runPreset(lab: LabEnvironment, presetId: string) {
    setErrorMsg("");
    setNotice("");
    setSelectedLabId(lab.id);
    try {
      const res = await applyPresetMutation.mutateAsync({ labId: lab.id, presetId });
      setNotice(
        `Loaded scenario '${presetId}' onto ${lab.name} (sync: ${res.sync_status}).`
      );
      const probed = await probeAdminLabStatus(lab.id);
      setLiveProbe(probed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  async function runProbe(lab: LabEnvironment) {
    setProbeBusy(true);
    setErrorMsg("");
    try {
      const res = await probeAdminLabStatus(lab.id);
      setLiveProbe(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setProbeBusy(false);
    }
  }

  async function runPamGateTest(lab: LabEnvironment) {
    setTestBusy(true);
    setErrorMsg("");
    try {
      const report = await testAccessPath({
        asset_id: lab.primary_plc_asset_id,
        zone: lab.zone,
        test_subject: "Operator",
        test_source_ip: "10.10.2.25",
        test_command: "write_single_coil",
      });
      setTestReport(report);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setTestBusy(false);
    }
  }

  async function handleLoadProfile() {
    if (!selectedProfileId) return;
    setErrorMsg("");
    setNotice("");
    try {
      const res = await loadProfileMutation.mutateAsync(selectedProfileId);
      setNotice(
        `Loaded profile '${res.profile_name}': ${res.activated_labs.length} active, ${res.deactivated_labs.length} deactivated.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleSaveSnapshot(e: React.FormEvent) {
    e.preventDefault();
    if (!profileNameInput.trim()) return;
    setErrorMsg("");
    setNotice("");
    try {
      const saved = await saveProfileMutation.mutateAsync({
        name: profileNameInput.trim(),
        description: profileDescInput.trim(),
      });
      setSelectedProfileId(saved.id);
      setSaveDialogOpen(false);
      setProfileNameInput("");
      setProfileDescInput("");
      setNotice(`Saved custom demo configuration profile '${saved.name}'.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleDeleteProfile(profile: LabConfigProfile) {
    if (profile.builtin) return;
    setErrorMsg("");
    setNotice("");
    try {
      await deleteProfileMutation.mutateAsync(profile.id);
      setSelectedProfileId("golden_3_sector");
      setNotice(`Deleted custom profile '${profile.name}'.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  function handleExportConfigJson() {
    const exported: Record<string, LabProfileLabEntry> = {};
    for (const lab of labs) {
      exported[lab.id] = {
        active: lab.active,
        preset_id: lab.active_preset_id,
        parameters: lab.parameters,
        pam_overrides: lab.pam_overrides as unknown as Record<string, unknown>,
      };
    }
    const payload = {
      name: `Airlock Lab Snapshot (${new Date().toISOString().slice(0, 10)})`,
      exported_at: new Date().toISOString(),
      labs: exported,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "airlock-virtual-labs-config.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportJsonFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErrorMsg("");
    setNotice("");
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        name?: string;
        description?: string;
        labs?: Record<string, LabProfileLabEntry>;
      };
      if (!parsed.labs || typeof parsed.labs !== "object") {
        throw new Error("Invalid config JSON: missing 'labs' map.");
      }
      const saved = await saveProfileMutation.mutateAsync({
        name: (parsed.name || file.name.replace(/\.json$/i, "")).slice(0, 120),
        description: parsed.description || `Imported from ${file.name}`,
        labs: parsed.labs,
      });
      setSelectedProfileId(saved.id);
      const loaded = await loadProfileMutation.mutateAsync(saved.id);
      setNotice(
        `Imported and applied '${loaded.profile_name}' (${loaded.activated_labs.length} active labs).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {!canManageLabs && (
        <Alert>
          <AlertTitle>Read-Only Lab Inspection Mode</AlertTitle>
          <AlertDescription>
            Sign in as SystemAdmin or Approver (Elena) to activate/deactivate virtual labs or push
            live parameter overrides.
          </AlertDescription>
        </Alert>
      )}

      {notice && (
        <Alert>
          <CheckCircle2 className="size-4 text-emerald-500" />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      {errorMsg && (
        <Alert variant="destructive">
          <AlertDescription>{errorMsg}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm">
                <FlaskConical className="size-4 text-dutchOrange" />
                Multi-Sector Demo Configuration &amp; Profiles
              </CardTitle>
              <CardDescription>
                One-click switching across Energy, Water, Transportation, Chemical, and Co-op labs
                plus live value injection and PAM policy tuning.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={activeCount > 0 ? "success" : "default"}>
                Active Labs: {activeCount} / {labs.length}
              </Badge>
              <Badge variant="info">Wired Assets: {totalWiredAssets}</Badge>
              <Badge variant="default">Malcolm Telemetry: {malcolmEnabledCount}</Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[260px] flex-1">
              <FieldLabel className="mb-1 block text-xs text-muted">
                Saved &amp; Built-In Demo Profiles
              </FieldLabel>
              <Select value={selectedProfileId} onValueChange={setSelectedProfileId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Choose a demo profile..." />
                </SelectTrigger>
                <SelectContent>
                  {profiles.map((prof) => (
                    <SelectItem key={prof.id} value={prof.id}>
                      {prof.name} {prof.builtin ? "(Built-In)" : "(Custom)"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button
              type="button"
              size="sm"
              disabled={!canManageLabs || busy || !selectedProfile}
              onClick={() => void handleLoadProfile()}
            >
              <Play className="size-3.5" data-icon="inline-start" />
              {loadProfileMutation.isPending ? "Loading Profile..." : "Load Profile"}
            </Button>

            {selectedProfile && !selectedProfile.builtin && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!canManageLabs || busy}
                onClick={() => void handleDeleteProfile(selectedProfile)}
              >
                <Trash2 className="size-3.5 text-red-500" />
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!canManageLabs || busy}
              onClick={() => setSaveDialogOpen(true)}
            >
              <Save className="size-3.5" data-icon="inline-start" />
              Save Snapshot
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={labs.length === 0}
              onClick={handleExportConfigJson}
            >
              <Download className="size-3.5" data-icon="inline-start" />
              Export JSON
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!canManageLabs || busy}
              onClick={() => importInputRef.current?.click()}
            >
              <Upload className="size-3.5" data-icon="inline-start" />
              Import JSON
            </Button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => void handleImportJsonFile(e)}
            />

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void labsQuery.refetch()}
            >
              <RefreshCw className="size-3.5" />
            </Button>
          </div>
          {selectedProfile && (
            <p className="text-xs text-muted">{selectedProfile.description}</p>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2">
        {SECTOR_FILTERS.map((item) => (
          <Button
            key={item.id}
            type="button"
            size="sm"
            variant={sectorFilter === item.id ? "default" : "outline"}
            onClick={() => setSectorFilter(item.id)}
          >
            {item.label}
          </Button>
        ))}
      </div>

      <DataState
        isLoading={labsQuery.isLoading}
        error={labsQuery.error}
        isEmpty={filteredLabs.length === 0}
        emptyLabel="No virtual OT labs match the selected sector."
        onRetry={() => void labsQuery.refetch()}
      >
        <div className="grid gap-4 lg:grid-cols-2">
          {filteredLabs.map((lab) => {
            const isSelected = selectedLab?.id === lab.id;
            return (
              <Card
                key={lab.id}
                className={isSelected ? "border-dutchOrange ring-1 ring-dutchOrange/40" : ""}
              >
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-col gap-1">
                      <CardTitle className="text-sm">{lab.name}</CardTitle>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge variant={lab.active ? "success" : "default"}>
                          {lab.active ? "Active" : "Inactive"}
                        </Badge>
                        <Badge variant="info">{sectorBadgeLabel(lab.sector)}</Badge>
                        <Badge variant="default">
                          Assets: {lab.installed_assets_count}/{lab.expected_assets_count}
                        </Badge>
                        <Badge variant={lab.last_sync_status === "live_synced" ? "success" : "default"}>
                          {lab.last_sync_status}
                        </Badge>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={lab.active ? "outline" : "default"}
                      disabled={!canManageLabs || busy}
                      onClick={() => void runActivateToggle(lab)}
                    >
                      <Power className="size-3.5" data-icon="inline-start" />
                      {lab.active ? "Deactivate" : "Activate"}
                    </Button>
                  </div>
                  <CardDescription className="pt-1 text-xs">{lab.description}</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3 text-xs">
                  <div className="flex flex-wrap gap-1">
                    {lab.protocols.map((proto) => (
                      <Badge key={proto} variant="default" className="text-[10px]">
                        {proto}
                      </Badge>
                    ))}
                  </div>

                  {lab.presets.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[11px] font-medium text-muted">
                        Quick Scenario Presets:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {lab.presets.map((preset) => (
                          <Button
                            key={preset.id}
                            type="button"
                            size="sm"
                            variant={
                              lab.active && lab.active_preset_id === preset.id
                                ? "secondary"
                                : "outline"
                            }
                            disabled={!canManageLabs || busy}
                            onClick={() => void runPreset(lab, preset.id)}
                          >
                            {preset.name}
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={isSelected ? "default" : "outline"}
                      onClick={() => setSelectedLabId(lab.id)}
                    >
                      <SlidersHorizontal className="size-3.5" data-icon="inline-start" />
                      {isSelected ? "Editing Below" : "Configure & Tune"}
                    </Button>

                    {lab.active && (
                      <Button asChild size="sm" variant="outline">
                        <a
                          href={buildOtPortalProxyUrl(lab.primary_hmi_asset_id, "ui")}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <ExternalLink className="size-3.5" data-icon="inline-start" />
                          Open HMI via Airlock
                        </a>
                      </Button>
                    )}

                    <Button asChild size="sm" variant="outline">
                      <Link href="/graph">
                        <Network className="size-3.5" data-icon="inline-start" />
                        Access Map
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </DataState>

      {selectedLab && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <SlidersHorizontal className="size-4 text-dutchOrange" />
                  Configure &amp; Inject Values — {selectedLab.name}
                </CardTitle>
                <CardDescription>
                  Adjust physical plant parameters, fault conditions, simulator endpoints, and
                  Airlock PAM guardrails in real time.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={probeBusy}
                  onClick={() => void runProbe(selectedLab)}
                >
                  <Activity className="size-3.5" data-icon="inline-start" />
                  {probeBusy ? "Probing..." : "Probe Telemetry"}
                </Button>
                {selectedLab.active && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={testBusy}
                    onClick={() => void runPamGateTest(selectedLab)}
                  >
                    <ShieldCheck className="size-3.5 text-emerald-500" data-icon="inline-start" />
                    {testBusy ? "Testing..." : "Run 6-Gate PAM Test"}
                  </Button>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent className="grid gap-6 lg:grid-cols-2">
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-secondary">
                  Process Parameters &amp; Fault Injection
                </h3>
                {selectedLab.presets[0] && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!canManageLabs || busy}
                    onClick={() => void runPreset(selectedLab, selectedLab.presets[0].id)}
                  >
                    <RotateCcw className="size-3.5" data-icon="inline-start" />
                    Reset Nominal
                  </Button>
                )}
              </div>

              <div className="grid gap-3">
                {selectedLab.parameter_schema.map((field) => {
                  const val = draftParams[field.key] ?? field.default;
                  return (
                    <div
                      key={field.key}
                      className="flex flex-col gap-1.5 rounded border border-hairline bg-subtle p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-primary">{field.label}</span>
                        <span className="font-mono text-[11px] text-secondary">
                          {String(val)} {field.unit}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted">{field.description}</p>

                      {field.field_type === "boolean" && (
                        <div className="flex gap-2 pt-1">
                          <Button
                            type="button"
                            size="sm"
                            variant={val === true ? "default" : "outline"}
                            onClick={() =>
                              setDraftParams((prev) => ({ ...prev, [field.key]: true }))
                            }
                          >
                            Enabled
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={val === false ? "destructive" : "outline"}
                            onClick={() =>
                              setDraftParams((prev) => ({ ...prev, [field.key]: false }))
                            }
                          >
                            Disabled / Bypassed
                          </Button>
                        </div>
                      )}

                      {field.field_type === "select" && (
                        <Select
                          value={String(val)}
                          onValueChange={(next) =>
                            setDraftParams((prev) => ({ ...prev, [field.key]: next }))
                          }
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {field.options.map((opt) => (
                              <SelectItem key={opt} value={opt}>
                                {opt}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}

                      {field.field_type === "number" && (
                        <div className="flex items-center gap-3 pt-1">
                          <input
                            type="range"
                            min={field.min_value ?? 0}
                            max={field.max_value ?? 100}
                            step={field.step}
                            value={Number(val)}
                            onChange={(e) =>
                              setDraftParams((prev) => ({
                                ...prev,
                                [field.key]: Number(e.target.value),
                              }))
                            }
                            className="flex-1 accent-dutchOrange"
                          />
                          <Input
                            type="number"
                            min={field.min_value ?? undefined}
                            max={field.max_value ?? undefined}
                            step={field.step}
                            value={Number(val)}
                            onChange={(e) =>
                              setDraftParams((prev) => ({
                                ...prev,
                                [field.key]: Number(e.target.value),
                              }))
                            }
                            className="h-8 w-24 font-mono text-xs"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <Button
                type="button"
                disabled={!canManageLabs || busy}
                onClick={() => void runApplyValues(selectedLab)}
              >
                <Save className="size-3.5" data-icon="inline-start" />
                {updateConfigMutation.isPending ? "Applying..." : "Apply Values & Save Lab Config"}
              </Button>
            </div>

            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-3 rounded border border-hairline bg-subtle p-3 text-xs">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-secondary">
                  PAM Guardrails &amp; Endpoint Settings
                </h3>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field>
                    <FieldLabel>Approval Mode</FieldLabel>
                    <Select
                      value={draftPam.approval_mode}
                      onValueChange={(v) =>
                        setDraftPam((prev) => ({
                          ...prev,
                          approval_mode: v as "single_approver" | "dual_4eyes",
                        }))
                      }
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="dual_4eyes">Dual 4-Eyes Approval</SelectItem>
                        <SelectItem value="single_approver">Single Approver</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>

                  <Field>
                    <FieldLabel>JIT Window TTL (minutes)</FieldLabel>
                    <Input
                      type="number"
                      min={5}
                      max={480}
                      value={draftPam.ttl_minutes}
                      onChange={(e) =>
                        setDraftPam((prev) => ({
                          ...prev,
                          ttl_minutes: Math.max(5, Math.min(480, Number(e.target.value) || 45)),
                        }))
                      }
                      className="h-8 text-xs"
                    />
                  </Field>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  {(
                    [
                      ["read_only_sis", "Read-Only SIS Mode"],
                      ["ot_soft_exit", "OT Soft-Exit Freeze"],
                      ["require_ticket", "Require Work Order Ticket"],
                      ["malcolm_forwarding_enabled", "Malcolm Forensics Capture"],
                    ] as const
                  ).map(([key, label]) => (
                    <Button
                      key={key}
                      type="button"
                      size="sm"
                      variant={draftPam[key] ? "default" : "outline"}
                      onClick={() =>
                        setDraftPam((prev) => ({ ...prev, [key]: !prev[key] }))
                      }
                    >
                      {label}: {draftPam[key] ? "ON" : "OFF"}
                    </Button>
                  ))}
                </div>

                <Field>
                  <FieldLabel>Simulator Endpoint URL (Docker / LAN)</FieldLabel>
                  <Input
                    value={draftEndpoint}
                    onChange={(e) => setDraftEndpoint(e.target.value)}
                    placeholder={selectedLab.default_endpoint_url}
                    className="h-8 font-mono text-xs"
                  />
                </Field>
              </div>

              {liveProbe && (
                <div className="flex flex-col gap-2 rounded border border-hairline bg-subtle p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-primary">Live Telemetry Probe</span>
                    <Badge variant={liveProbe.reachable ? "success" : "warning"}>
                      {liveProbe.mode}
                    </Badge>
                  </div>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {Object.entries(liveProbe.telemetry).map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-2 border-b border-hairline/50 py-1">
                        <span className="font-mono text-[11px] text-muted">{k}</span>
                        <span className="font-mono text-[11px] font-semibold text-primary">
                          {String(v)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {testReport && (
                <div className="flex flex-col gap-2 rounded border border-hairline bg-subtle p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-primary">
                      6-Gate PAM Readiness ({testReport.asset_id})
                    </span>
                    <Badge variant={testReport.overall_ready ? "success" : "warning"}>
                      {testReport.overall_ready ? "ALL GATES PASSED" : "ATTENTION NEEDED"}
                    </Badge>
                  </div>
                  <div className="grid gap-1.5">
                    {testReport.gates.map((gate) => (
                      <div
                        key={gate.gate_id}
                        className="flex items-center justify-between gap-2 rounded bg-surface px-2 py-1"
                      >
                        <span className="text-[11px] text-primary">{gate.title}</span>
                        <Badge variant={gate.passed ? "success" : "danger"}>
                          {gate.status}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-1.5 rounded border border-hairline bg-subtle p-3 text-xs">
                <span className="font-semibold text-secondary">
                  Upstream Reference &amp; Docker Compose Command
                </span>
                <p className="text-[11px] text-muted">
                  Upstream: {selectedLab.upstream_projects.join(", ")} · Malcolm Parsers:{" "}
                  {selectedLab.malcolm_parsers.join(", ")}
                </p>
                <code className="block overflow-x-auto rounded bg-surface p-2 font-mono text-[11px] text-primary">
                  {selectedLab.docker_compose_cmd}
                </code>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Dialog open={saveDialogOpen} onOpenChange={setSaveDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save Multi-Lab Configuration Snapshot</DialogTitle>
            <DialogDescription>
              Captures all 5 virtual labs&apos; active states, tuned process values, and PAM
              guardrails into a reusable demo profile.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleSaveSnapshot(e)} className="flex flex-col gap-3">
            <Field>
              <FieldLabel>Profile Name</FieldLabel>
              <Input
                value={profileNameInput}
                onChange={(e) => setProfileNameInput(e.target.value)}
                placeholder="e.g. Northeast Water + Grid Executive Briefing"
                required
              />
            </Field>
            <Field>
              <FieldLabel>Description</FieldLabel>
              <Input
                value={profileDescInput}
                onChange={(e) => setProfileDescInput(e.target.value)}
                placeholder="Optional notes for SEs and demo hosts"
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSaveDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveProfileMutation.isPending}>
                {saveProfileMutation.isPending ? "Saving..." : "Save Profile"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
