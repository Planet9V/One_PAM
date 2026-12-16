"use client";

import React, { useMemo, useState } from "react";
import { Cpu, Database, FolderTree, Globe, Monitor, Pencil, Plus, Server, Trash2 } from "lucide-react";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { CollectionExplorer } from "@/components/shared/CollectionExplorer";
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
  useAssetsQuery,
  useAssetTreeQuery,
  useCreateAssetMutation,
  useCreateAssetNodeMutation,
  useDeleteAssetMutation,
  useDeleteAssetNodeMutation,
  useUpdateAssetMutation,
  useUpdateAssetNodeMutation,
} from "@/hooks/useAirlockQueries";
import { AdminAssetImportCard } from "./AdminAssetImportCard";
import { AdminEdgeConnectorsCard } from "./AdminEdgeConnectorsCard";
import type { AssetItem, AssetTreeNode } from "@/lib/api";

interface AssetDraft {
  id: string;
  node_id: string;
  name: string;
  address: string;
  zone: string;
  gateway: string;
  protocolsText: string;
  platform: string;
  criticality: string;
  read_only: boolean;
  http_url: string;
  serial_host: string;
  serial_port: string;
  historian_engine: string;
  historian_dsn_ref: string;
  ssh_host_key_fingerprint: string;
  rotation_protocol: string;
  rotation_meta_json: string;
}

const EMPTY_ASSET_DRAFT: AssetDraft = {
  id: "",
  node_id: "node-ot-scada",
  name: "",
  address: "",
  zone: "ot-scada",
  gateway: "native-ssh-gateway",
  protocolsText: "ssh,sftp",
  platform: "Linux",
  criticality: "80",
  read_only: false,
  http_url: "",
  serial_host: "",
  serial_port: "0",
  historian_engine: "",
  historian_dsn_ref: "",
  ssh_host_key_fingerprint: "",
  rotation_protocol: "",
  rotation_meta_json: "{}",
};

export function AdminAssetsPanel() {
  const treeQuery = useAssetTreeQuery();
  const assetsQuery = useAssetsQuery();

  const createNode = useCreateAssetNodeMutation();
  const updateNode = useUpdateAssetNodeMutation();
  const deleteNode = useDeleteAssetNodeMutation();

  const createAsset = useCreateAssetMutation();
  const updateAsset = useUpdateAssetMutation();
  const deleteAsset = useDeleteAssetMutation();

  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [nodeId, setNodeId] = useState("");
  const [nodeName, setNodeName] = useState("");
  const [nodePath, setNodePath] = useState("eigenia.ot_scada");
  const [nodeZone, setNodeZone] = useState("ot-scada");
  const [nodeNotice, setNodeNotice] = useState<string | null>(null);
  const [nodeError, setNodeError] = useState<string | null>(null);

  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [draft, setDraft] = useState<AssetDraft>(EMPTY_ASSET_DRAFT);
  const [assetNotice, setAssetNotice] = useState<string | null>(null);
  const [assetError, setAssetError] = useState<string | null>(null);

  const nodes = treeQuery.data ?? [];
  const assets = useMemo(() => assetsQuery.data ?? [], [assetsQuery.data]);
  const distinctZones = useMemo(
    () => Array.from(new Set(assets.map((a) => a.zone))).sort(),
    [assets]
  );

  const resetNodeForm = () => {
    setEditingNodeId(null);
    setNodeId("");
    setNodeName("");
    setNodePath("eigenia.ot_scada");
    setNodeZone("ot-scada");
  };

  const handleEditNode = (node: AssetTreeNode) => {
    setEditingNodeId(node.id);
    setNodeId(node.id);
    setNodeName(node.name);
    setNodePath(node.path);
    setNodeZone(node.zone);
    setNodeError(null);
    setNodeNotice(null);
  };

  const handleSaveNode = async (e: React.FormEvent) => {
    e.preventDefault();
    setNodeError(null);
    setNodeNotice(null);
    const trimmedName = nodeName.trim();
    const trimmedPath = nodePath.trim();
    const trimmedZone = nodeZone.trim();
    if (!trimmedName || !trimmedPath || !trimmedZone) {
      setNodeError("Node name, ltree path, and zone are required.");
      return;
    }
    try {
      if (editingNodeId) {
        await updateNode.mutateAsync({
          nodeId: editingNodeId,
          payload: { name: trimmedName, path: trimmedPath, zone: trimmedZone },
        });
        setNodeNotice(`Updated ltree node ${editingNodeId}.`);
      } else {
        const finalId = nodeId.trim() || `node-${Date.now()}`;
        await createNode.mutateAsync({
          id: finalId,
          name: trimmedName,
          path: trimmedPath,
          zone: trimmedZone,
        });
        setNodeNotice(`Created ltree node ${finalId}.`);
      }
      resetNodeForm();
    } catch (err) {
      setNodeError(err instanceof Error ? err.message : "Failed to save ltree node.");
    }
  };

  const handleDeleteNode = async (id: string) => {
    setNodeError(null);
    setNodeNotice(null);
    try {
      await deleteNode.mutateAsync(id);
      if (editingNodeId === id) resetNodeForm();
      setNodeNotice(`Deleted node ${id}.`);
    } catch (err) {
      setNodeError(err instanceof Error ? err.message : "Failed to delete ltree node.");
    }
  };

  const resetAssetForm = () => {
    setEditingAssetId(null);
    setDraft({
      ...EMPTY_ASSET_DRAFT,
      node_id: nodes[0]?.id || "node-ot-scada",
    });
  };

  const handleEditAsset = (asset: AssetItem) => {
    setEditingAssetId(asset.id);
    setDraft({
      id: asset.id,
      node_id: asset.node_id,
      name: asset.name,
      address: asset.address,
      zone: asset.zone,
      gateway: asset.gateway,
      protocolsText: asset.protocols.join(", "),
      platform: asset.platform,
      criticality: String(asset.criticality),
      read_only: Boolean(asset.read_only),
      http_url: asset.http_url ?? "",
      serial_host: asset.serial_host ?? "",
      serial_port: String(asset.serial_port ?? 0),
      historian_engine: asset.historian_engine ?? "",
      historian_dsn_ref: asset.historian_dsn_ref ?? "",
      ssh_host_key_fingerprint: asset.ssh_host_key_fingerprint ?? "",
      rotation_protocol: asset.rotation_protocol ?? "",
      rotation_meta_json: JSON.stringify(asset.rotation_meta ?? {}, null, 2),
    });
    setAssetError(null);
    setAssetNotice(null);
  };

  const handleSaveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    setAssetError(null);
    setAssetNotice(null);

    if (!draft.name.trim() || !draft.address.trim() || !draft.zone.trim()) {
      setAssetError("Asset name, address, and zone are required.");
      return;
    }

    let parsedMeta: Record<string, unknown> = {};
    try {
      const raw = draft.rotation_meta_json.trim();
      parsedMeta = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    } catch {
      setAssetError("Rotation metadata must be valid JSON.");
      return;
    }

    const protocols = draft.protocolsText
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    const criticality = Math.min(100, Math.max(0, Number(draft.criticality) || 50));
    const serialPort = Math.max(0, Number(draft.serial_port) || 0);

    const payload: AssetItem = {
      id: editingAssetId || draft.id.trim() || `ast:${Date.now()}`,
      node_id: draft.node_id || nodes[0]?.id || "node-root",
      name: draft.name.trim(),
      address: draft.address.trim(),
      zone: draft.zone.trim(),
      gateway: draft.gateway.trim() || "native-ssh-gateway",
      protocols: protocols.length > 0 ? protocols : ["ssh"],
      platform: draft.platform.trim() || "Linux",
      criticality,
      read_only: draft.read_only,
      http_url: draft.http_url.trim(),
      serial_host: draft.serial_host.trim(),
      serial_port: serialPort,
      historian_engine: draft.historian_engine === "__none__" ? "" : draft.historian_engine,
      historian_dsn_ref: draft.historian_dsn_ref.trim(),
      ssh_host_key_fingerprint: draft.ssh_host_key_fingerprint.trim(),
      rotation_protocol: draft.rotation_protocol === "__none__" ? "" : draft.rotation_protocol,
      rotation_meta: parsedMeta,
    };

    try {
      if (editingAssetId) {
        await updateAsset.mutateAsync({ assetId: editingAssetId, payload });
        setAssetNotice(`Updated asset ${editingAssetId} and re-materialized privilege graph.`);
      } else {
        await createAsset.mutateAsync(payload);
        setAssetNotice(`Created asset ${payload.id} and re-materialized privilege graph.`);
      }
      resetAssetForm();
    } catch (err) {
      setAssetError(err instanceof Error ? err.message : "Failed to save asset.");
    }
  };

  const handleDeleteAsset = async (id: string) => {
    setAssetError(null);
    setAssetNotice(null);
    try {
      await deleteAsset.mutateAsync(id);
      if (editingAssetId === id) resetAssetForm();
      setAssetNotice(`Deleted asset ${id}.`);
    } catch (err) {
      setAssetError(err instanceof Error ? err.message : "Failed to delete asset.");
    }
  };

  return (
    <AirlockPanel
      icon={<Server className="size-4 text-dutchOrange" />}
      title="Asset Inventory & ltree Hierarchy Administration"
      description="Manage PostgreSQL 18 ltree zones and all v2.1 OT gateway, Historian SQL, SSH host-key pinning, and credential rotation parameters."
      badges={<Badge variant="accent">{assets.length} Assets · {nodes.length} ltree Nodes</Badge>}
    >
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <FolderTree className="size-4 text-dutchOrange" />
              PostgreSQL ltree Hierarchy Nodes
            </CardTitle>
          </CardHeader>
          <CardContent className="gap-4">
            <form onSubmit={handleSaveNode} className="grid gap-3 md:grid-cols-5">
              <Input
                placeholder="Node ID (e.g. node-water)"
                value={nodeId}
                disabled={Boolean(editingNodeId)}
                onChange={(e) => setNodeId(e.target.value)}
              />
              <Input
                placeholder="Display Name"
                value={nodeName}
                onChange={(e) => setNodeName(e.target.value)}
              />
              <Input
                placeholder="ltree Path (e.g. eigenia.water)"
                value={nodePath}
                onChange={(e) => setNodePath(e.target.value)}
              />
              <Input
                placeholder="Zone (e.g. ot-scada)"
                value={nodeZone}
                onChange={(e) => setNodeZone(e.target.value)}
              />
              <div className="flex items-center gap-2">
                <Button
                  type="submit"
                  size="sm"
                  disabled={createNode.isPending || updateNode.isPending}
                >
                  <Plus className="size-3.5" data-icon="inline-start" />
                  {editingNodeId ? "Update Node" : "Add Node"}
                </Button>
                {editingNodeId && (
                  <Button type="button" size="sm" variant="outline" onClick={resetNodeForm}>
                    Cancel
                  </Button>
                )}
              </div>
            </form>

            {nodeError && (
              <Alert variant="destructive">
                <AlertDescription>{nodeError}</AlertDescription>
              </Alert>
            )}
            {nodeNotice && (
              <Alert variant="info">
                <AlertDescription>{nodeNotice}</AlertDescription>
              </Alert>
            )}

            <DataState
              isLoading={treeQuery.isLoading}
              error={treeQuery.error}
              isEmpty={nodes.length === 0}
              emptyLabel="No ltree hierarchy nodes configured."
              onRetry={() => treeQuery.refetch()}
            >
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {nodes.map((n) => (
                  <div
                    key={n.id}
                    className="flex flex-col gap-2 rounded-md border border-hairline bg-subtle p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-primary">{n.name}</span>
                      <Badge variant="default">{n.zone}</Badge>
                    </div>
                    <span className="font-mono text-[11px] text-muted">{n.path}</span>
                    <div className="flex items-center justify-end gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleEditNode(n)}
                      >
                        <Pencil className="size-3" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={deleteNode.isPending}
                        onClick={() => void handleDeleteNode(n.id)}
                      >
                        <Trash2 className="size-3 text-danger" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </DataState>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-sm">
                {editingAssetId ? `Edit Asset: ${editingAssetId}` : "Create Protected Asset"}
              </CardTitle>
              {editingAssetId && (
                <Button type="button" size="sm" variant="outline" onClick={resetAssetForm}>
                  Switch to New Asset
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="gap-4">
            <form onSubmit={handleSaveAsset} className="grid gap-3 md:grid-cols-3">
              <Field>
                <FieldLabel>Asset ID</FieldLabel>
                <Input
                  placeholder="ast:substation-rtac"
                  value={draft.id}
                  disabled={Boolean(editingAssetId)}
                  onChange={(e) => setDraft({ ...draft, id: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel>ltree Node</FieldLabel>
                <Select
                  value={draft.node_id}
                  onValueChange={(val) => setDraft({ ...draft, node_id: val })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select ltree node" />
                  </SelectTrigger>
                  <SelectContent>
                    {nodes.map((n) => (
                      <SelectItem key={n.id} value={n.id}>
                        {n.name} ({n.path})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>Asset Name</FieldLabel>
                <Input
                  placeholder="Substation RTAC-01"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </Field>

              <Field>
                <FieldLabel>Host / IP Address</FieldLabel>
                <Input
                  placeholder="10.20.1.15:22"
                  value={draft.address}
                  onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel>Zone</FieldLabel>
                <Input
                  placeholder="ot-scada"
                  value={draft.zone}
                  onChange={(e) => setDraft({ ...draft, zone: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel>Gateway</FieldLabel>
                <Input
                  placeholder="native-ssh-gateway"
                  value={draft.gateway}
                  onChange={(e) => setDraft({ ...draft, gateway: e.target.value })}
                />
              </Field>

              <Field>
                <FieldLabel>Protocols (comma-separated)</FieldLabel>
                <Input
                  placeholder="ssh,sftp,serial"
                  value={draft.protocolsText}
                  onChange={(e) => setDraft({ ...draft, protocolsText: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel>Platform</FieldLabel>
                <Input
                  placeholder="Linux / SEL-RTAC / Windows"
                  value={draft.platform}
                  onChange={(e) => setDraft({ ...draft, platform: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel>Criticality (0–100)</FieldLabel>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={draft.criticality}
                  onChange={(e) => setDraft({ ...draft, criticality: e.target.value })}
                />
              </Field>

              <Field>
                <FieldLabel>OT HTTPS Portal URL</FieldLabel>
                <Input
                  placeholder="https://hmi.plant.local"
                  value={draft.http_url}
                  onChange={(e) => setDraft({ ...draft, http_url: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel>Serial Bridge Host</FieldLabel>
                <Input
                  placeholder="lab-serial-relay"
                  value={draft.serial_host}
                  onChange={(e) => setDraft({ ...draft, serial_host: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel>Serial RFC-2217 Port</FieldLabel>
                <Input
                  type="number"
                  min={0}
                  max={65535}
                  value={draft.serial_port}
                  onChange={(e) => setDraft({ ...draft, serial_port: e.target.value })}
                />
              </Field>

              <Field>
                <FieldLabel>Historian Engine</FieldLabel>
                <Select
                  value={draft.historian_engine || "__none__"}
                  onValueChange={(val) =>
                    setDraft({ ...draft, historian_engine: val === "__none__" ? "" : val })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="None" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">None</SelectItem>
                    <SelectItem value="postgres">PostgreSQL</SelectItem>
                    <SelectItem value="timescaledb">TimescaleDB</SelectItem>
                    <SelectItem value="pi_web_api">AVEVA PI Web API</SelectItem>
                    <SelectItem value="mssql">MSSQL Historian</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>Historian DSN / Secret Ref</FieldLabel>
                <Input
                  placeholder="env:AIRLOCK_HISTORIAN_DSN or openbao://..."
                  value={draft.historian_dsn_ref}
                  onChange={(e) => setDraft({ ...draft, historian_dsn_ref: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel>SSH Host-Key Fingerprint (SHA-256)</FieldLabel>
                <Input
                  placeholder="SHA256:..."
                  value={draft.ssh_host_key_fingerprint}
                  onChange={(e) =>
                    setDraft({ ...draft, ssh_host_key_fingerprint: e.target.value })
                  }
                />
              </Field>

              <Field>
                <FieldLabel>Rotation Protocol</FieldLabel>
                <Select
                  value={draft.rotation_protocol || "__none__"}
                  onValueChange={(val) =>
                    setDraft({ ...draft, rotation_protocol: val === "__none__" ? "" : val })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="None" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">None</SelectItem>
                    <SelectItem value="linux_ssh">Linux SSH (chpasswd)</SelectItem>
                    <SelectItem value="postgres">PostgreSQL Role</SelectItem>
                    <SelectItem value="ldap">Active Directory LDAPS</SelectItem>
                    <SelectItem value="cisco_ios">Cisco IE / IOS SSH</SelectItem>
                    <SelectItem value="ruggedcom">Siemens RuggedCom</SelectItem>
                    <SelectItem value="mssql">MSSQL Login</SelectItem>
                  </SelectContent>
                </Select>
              </Field>

              <Field className="flex justify-end">
                <FieldLabel>Read-Only SIS Guard</FieldLabel>
                <Button
                  type="button"
                  size="sm"
                  variant={draft.read_only ? "default" : "outline"}
                  onClick={() => setDraft({ ...draft, read_only: !draft.read_only })}
                >
                  {draft.read_only ? "Read-Only SIS Enforced" : "Standard Read/Write"}
                </Button>
              </Field>

              <Field className="md:col-span-3">
                <FieldLabel>Rotation Metadata JSON</FieldLabel>
                <Textarea
                  rows={2}
                  className="font-mono text-xs"
                  value={draft.rotation_meta_json}
                  onChange={(e) => setDraft({ ...draft, rotation_meta_json: e.target.value })}
                />
              </Field>

              <div className="flex items-center gap-2 md:col-span-3">
                <Button
                  type="submit"
                  disabled={createAsset.isPending || updateAsset.isPending}
                >
                  {editingAssetId ? "Save Asset Changes" : "Create Asset"}
                </Button>
                {editingAssetId && (
                  <Button type="button" variant="outline" onClick={resetAssetForm}>
                    Cancel
                  </Button>
                )}
              </div>
            </form>

            {assetError && (
              <Alert variant="destructive">
                <AlertDescription>{assetError}</AlertDescription>
              </Alert>
            )}
            {assetNotice && (
              <Alert variant="info">
                <AlertDescription>{assetNotice}</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>

        <DataState
          isLoading={assetsQuery.isLoading}
          error={assetsQuery.error}
          onRetry={() => assetsQuery.refetch()}
        >
          <CollectionExplorer
            storageKey="admin-assets"
            defaultViewMode="kanban"
            items={assets}
            itemNoun="assets"
            searchPlaceholder="Search equipment or predicate (e.g. zone:ot-energy-ems protocol:https)..."
            getKey={(a) => a.id}
            getSearchText={(a) =>
              `${a.name} ${a.id} ${a.address} ${a.zone} ${a.platform} ${a.protocols.join(" ")}`
            }
            facets={[
              {
                id: "zone",
                label: "Zone",
                display: "dropdown",
                options: [
                  { id: "all", label: "All Zones", count: assets.length },
                  ...distinctZones.map((z) => ({
                    id: z,
                    label: z,
                    count: assets.filter((a) => a.zone === z).length,
                  })),
                ],
                matches: (a, val) => a.zone.toLowerCase() === val.toLowerCase(),
              },
              {
                id: "protocol",
                label: "Protocol",
                display: "dropdown",
                options: [
                  { id: "all", label: "All Protocols", count: assets.length },
                  ...Array.from(new Set(assets.flatMap((a) => a.protocols).filter(Boolean)))
                    .sort()
                    .map((p) => ({
                      id: p,
                      label: p,
                      count: assets.filter((a) => a.protocols.includes(p)).length,
                    })),
                ],
                matches: (a, val) =>
                  a.protocols.some((p) => p.toLowerCase().includes(val.toLowerCase())),
              },
              {
                id: "safety",
                label: "Safety",
                options: [
                  { id: "all", label: "All" },
                  { id: "critical", label: "Critical (85+)" },
                  { id: "readonly", label: "SIS Read-Only" },
                ],
                matches: (a, val) =>
                  val === "critical" ? a.criticality >= 85 : Boolean(a.read_only),
              },
            ]}
            sortOptions={[
              { id: "name", label: "Name", getValue: (a) => a.name },
              { id: "criticality", label: "Criticality", getValue: (a) => a.criticality },
              { id: "zone", label: "Zone", getValue: (a) => a.zone },
              { id: "address", label: "Address", getValue: (a) => a.address },
            ]}
            defaultSortId="criticality"
            defaultSortDirection="desc"
            kanbanColumns={distinctZones.map((z) => ({
              id: z,
              label: z,
              accentClass: z.includes("sis") || z.includes("l1") ? "bg-red-500" : "bg-dutchOrange",
            }))}
            getKanbanColumnId={(a) => a.zone}
            listColumns={[
              {
                id: "name",
                label: "Equipment",
                sortId: "name",
                render: (a) => (
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-primary">{a.name}</div>
                    <div className="truncate font-mono text-[10px] text-muted">{a.id}</div>
                  </div>
                ),
              },
              {
                id: "address",
                label: "Endpoint",
                sortId: "address",
                render: (a) => <span className="font-mono text-[11px] text-secondary">{a.address}</span>,
              },
              {
                id: "zone",
                label: "Zone",
                sortId: "zone",
                render: (a) => <Badge variant="info">{a.zone}</Badge>,
              },
              {
                id: "criticality",
                label: "Criticality",
                sortId: "criticality",
                render: (a) => (
                  <Badge variant={a.criticality >= 85 ? "danger" : "default"}>
                    {a.criticality}
                  </Badge>
                ),
              },
            ]}
            emptyTitle="No protected assets registered yet"
            emptyDescription="Create an asset above or import equipment via CSV/JSON below."
            getVisual={(asset) => {
              const lower = asset.protocols.join(" ").toLowerCase();
              const icon = asset.http_url ? (
                <Globe className="size-4" />
              ) : lower.includes("modbus") || lower.includes("dnp3") ? (
                <Cpu className="size-4" />
              ) : asset.historian_engine || lower.includes("sql") ? (
                <Database className="size-4" />
              ) : lower.includes("rdp") ? (
                <Monitor className="size-4" />
              ) : (
                <Server className="size-4" />
              );
              return {
                title: asset.name,
                subtitle: `${asset.zone} · ${asset.platform}`,
                meta: `${asset.id} · ${asset.address}`,
                icon,
                iconBgClass:
                  asset.criticality >= 85
                    ? "bg-red-500/12 text-red-500"
                    : "bg-subtle text-dutchOrange",
                statusLabel: `crit ${asset.criticality}`,
                statusVariant: asset.criticality >= 85 ? "danger" : "info",
                statusDotClass: asset.criticality >= 85 ? "bg-red-500" : "bg-emerald-500",
                tags: [
                  ...asset.protocols.slice(0, 3),
                  ...(asset.read_only ? ["SIS Read-Only"] : []),
                ],
                actions: (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 cursor-pointer px-2 text-[11px]"
                      onClick={() => handleEditAsset(asset)}
                    >
                      <Pencil className="mr-1 size-3" />
                      Edit
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      className="h-7 cursor-pointer px-2 text-[11px]"
                      disabled={deleteAsset.isPending}
                      onClick={() => void handleDeleteAsset(asset.id)}
                    >
                      <Trash2 className="mr-1 size-3" />
                      Delete
                    </Button>
                  </>
                ),
              };
            }}
          />
        </DataState>

        <AdminEdgeConnectorsCard />
        <AdminAssetImportCard />
      </div>
    </AirlockPanel>
  );
}
