"use client";

import React, { useEffect, useState } from "react";
import { Plus, Server } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { useDemoOps } from "@/context/DemoOpsContext";
import { useCreateAssetMutation } from "@/hooks/useAirlockQueries";
import type { AssetItem } from "@/lib/api";

const ZONE_OPTIONS = [
  { id: "ot-energy-ems", label: "Substation Energy EMS (ot-energy-ems)" },
  { id: "ot-scada", label: "Electric Co-op SCADA (ot-scada)" },
  { id: "ot-water-wtp", label: "Water Treatment Plant (ot-water-wtp)" },
  { id: "ot-grfics-plant", label: "Chemical / Manufacturing Plant (ot-grfics-plant)" },
  { id: "ot-transit-rail", label: "Metro Rail & EV Depot (ot-transit-rail)" },
  { id: "ot-substation", label: "Substation & Protection (ot-substation)" },
  { id: "ot-historian", label: "Historian & Telemetry (ot-historian)" },
  { id: "eu-prod", label: "Operations IT / Production (eu-prod)" },
];

const PROTOCOL_PRESETS: Record<
  string,
  { label: string; protocols: string[]; platform: string; defaultPort: string }
> = {
  hmi: {
    label: "HTTPS SCADA HMI Portal",
    protocols: ["HTTPS", "Web HMI"],
    platform: "SCADA HMI",
    defaultPort: "8080",
  },
  modbus: {
    label: "Modbus TCP / DNP3 Layer-7 PLC",
    protocols: ["Modbus TCP", "DNP3"],
    platform: "OT PLC / IED",
    defaultPort: "502",
  },
  ssh: {
    label: "SSH / SFTP Bastion (RTAC / Linux)",
    protocols: ["SSH/SFTP"],
    platform: "Linux RTAC",
    defaultPort: "22",
  },
  serial: {
    label: "RFC-2217 Serial Protective Relay",
    protocols: ["Serial RFC-2217", "Telnet"],
    platform: "SEL Protective Relay",
    defaultPort: "2217",
  },
  sql: {
    label: "PostgreSQL / Historian Wire Proxy",
    protocols: ["PostgreSQL 18"],
    platform: "Historian DB",
    defaultPort: "5432",
  },
  rdp: {
    label: "HTML5 RDP / Engineering Workstation",
    protocols: ["RDP", "VNC"],
    platform: "Windows EWS",
    defaultPort: "3389",
  },
};

export function AddEquipmentDrawer() {
  const { addEquipmentOpen, addEquipmentPrefill, closeAddEquipmentDrawer } = useDemoOps();
  const createAsset = useCreateAssetMutation();

  const [name, setName] = useState("");
  const [zone, setZone] = useState("ot-energy-ems");
  const [protocolKey, setProtocolKey] = useState("modbus");
  const [address, setAddress] = useState("");
  const [httpUrl, setHttpUrl] = useState("");
  const [readOnly, setReadOnly] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!addEquipmentOpen) return;
    setErrorMsg(null);
    setName("");
    setAddress("");
    setHttpUrl("");
    setReadOnly(false);
    if (addEquipmentPrefill.zone) {
      setZone(addEquipmentPrefill.zone);
    }
  }, [addEquipmentOpen, addEquipmentPrefill]);

  const preset = PROTOCOL_PRESETS[protocolKey] ?? PROTOCOL_PRESETS.modbus;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!name.trim()) {
      setErrorMsg("Enter an equipment name.");
      return;
    }
    const slug = name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 32);
    const id = `ast:${slug || "equipment"}-${String(Date.now()).slice(-4)}`;
    const resolvedAddress = address.trim() || `10.40.10.25:${preset.defaultPort}`;

    const payload: AssetItem = {
      id,
      node_id: "node-ot-scada",
      name: name.trim(),
      address: resolvedAddress,
      zone,
      gateway: "koko-ot-bastion",
      protocols: preset.protocols,
      platform: preset.platform,
      criticality: 90,
      read_only: readOnly,
      ...(protocolKey === "hmi" && httpUrl.trim() ? { http_url: httpUrl.trim() } : {}),
    };

    try {
      const created = await createAsset.mutateAsync(payload);
      addEquipmentPrefill.onCreated?.(created);
      closeAddEquipmentDrawer();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to register equipment.");
    }
  };

  return (
    <Dialog open={addEquipmentOpen} onOpenChange={(open) => !open && closeAddEquipmentDrawer()}>
      <DialogContent className="max-w-lg rounded-xl border border-hairline bg-surface p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-semibold text-primary">
            <Server className="size-4 text-dutchOrange" />
            Add Protected OT Equipment
          </DialogTitle>
          <DialogDescription className="text-xs text-secondary">
            Register a PLC, HMI, relay, RTAC, historian, or engineering workstation. It immediately
            joins your visual access flow designer, live map, and vendor pass picker.
          </DialogDescription>
        </DialogHeader>

        {errorMsg && (
          <Alert variant="destructive">
            <AlertDescription>{errorMsg}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <Field>
            <FieldLabel>Equipment Name</FieldLabel>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Feeder 4 Protection PLC or Clearwell Dosing Pump HMI"
              required
            />
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel>Facility / OT Zone</FieldLabel>
              <Select value={zone} onValueChange={setZone}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ZONE_OPTIONS.map((z) => (
                    <SelectItem key={z.id} value={z.id}>
                      {z.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field>
              <FieldLabel>Access Protocol</FieldLabel>
              <Select value={protocolKey} onValueChange={setProtocolKey}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(PROTOCOL_PRESETS).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <Field>
            <FieldLabel>Internal Host &amp; Port</FieldLabel>
            <Input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder={`e.g. plc-feeder4.ot.local:${preset.defaultPort}`}
              className="font-mono text-xs"
            />
          </Field>

          {protocolKey === "hmi" && (
            <Field>
              <FieldLabel>Internal HMI Web URL</FieldLabel>
              <Input
                value={httpUrl}
                onChange={(e) => setHttpUrl(e.target.value)}
                placeholder="http://lab-energy-ems:8080"
                className="font-mono text-xs"
              />
            </Field>
          )}

          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-hairline bg-subtle px-3 py-2.5 text-xs">
            <input
              type="checkbox"
              checked={readOnly}
              onChange={(e) => setReadOnly(e.target.checked)}
              className="size-4 accent-dutchOrange"
            />
            <div>
              <div className="font-medium text-primary">Read-Only Safe Mode (Block Writes)</div>
              <div className="text-[11px] text-muted">
                Allows vendor diagnostics while blocking state changes or coil writes by default.
              </div>
            </div>
          </label>

          <div className="flex items-center justify-end gap-2 border-t border-hairline pt-3">
            <Button type="button" variant="outline" size="sm" onClick={closeAddEquipmentDrawer}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={createAsset.isPending}>
              <Plus className="size-3.5" data-icon="inline-start" />
              {createAsset.isPending ? "Adding..." : "Add Equipment to Airlock"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
