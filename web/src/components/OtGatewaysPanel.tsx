"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Database, ExternalLink, Globe, Network, Radio, ShieldCheck, Terminal } from "lucide-react";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { AdminProtocolDepthCard } from "@/components/admin/AdminProtocolDepthCard";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
  useGatewayStatusQuery,
  useHaStatusQuery,
  useHistorianQueryMutation,
  useMetaQuery,
} from "@/hooks/useAirlockQueries";
import { buildOtPortalProxyUrl, buildSerialWsUrl } from "@/lib/api";

export function OtGatewaysPanel() {
  const gatewayQuery = useGatewayStatusQuery();
  const haQuery = useHaStatusQuery();
  const assetsQuery = useAssetsQuery();
  const metaQuery = useMetaQuery();
  const historianMutation = useHistorianQueryMutation();

  const assets = assetsQuery.data ?? [];
  const [selectedAssetId, setSelectedAssetId] = useState("ast:pg-core");
  const [sqlText, setSqlText] = useState("SELECT tag_name, value, quality FROM historian_telemetry LIMIT 25");

  const [serialAssetId, setSerialAssetId] = useState("ast:sel-451-relay");
  const [serialZone, setSerialZone] = useState("ot-substation");
  const [serialConnected, setSerialConnected] = useState(false);
  const [serialCmd, setSerialCmd] = useState("STATUS");
  const [serialLog, setSerialLog] = useState<string[]>([]);
  const serialWsRef = useRef<WebSocket | null>(null);

  const [portalAssetId, setPortalAssetId] = useState("ast-lab-hmi");
  const [portalSubpath, setPortalSubpath] = useState("");

  useEffect(() => {
    if (assets.length > 0 && !assets.some((a) => a.id === selectedAssetId)) {
      setSelectedAssetId(assets[0].id);
    }
    if (assets.length > 0 && !assets.some((a) => a.id === serialAssetId)) {
      const serialCandidate =
        assets.find((a) => a.id === "ast-lab-relay") ??
        assets.find((a) => a.protocols.some((p) => p.toLowerCase().includes("serial"))) ??
        assets[0];
      setSerialAssetId(serialCandidate.id);
      setSerialZone(serialCandidate.zone);
    }
    if (assets.length > 0 && !assets.some((a) => a.id === portalAssetId)) {
      const httpCandidate =
        assets.find((a) => a.id === "ast-lab-hmi") ??
        assets.find((a) => a.protocols.some((p) => p.toLowerCase().includes("http"))) ??
        assets[0];
      setPortalAssetId(httpCandidate.id);
    }
  }, [assets, selectedAssetId, serialAssetId, portalAssetId]);

  useEffect(() => {
    return () => {
      serialWsRef.current?.close();
    };
  }, []);

  const connectSerialWs = () => {
    if (serialWsRef.current) {
      serialWsRef.current.close();
      serialWsRef.current = null;
      setSerialConnected(false);
      return;
    }
    const ws = new WebSocket(
      buildSerialWsUrl(`ser-${Date.now().toString(36)}`, serialAssetId, serialZone)
    );
    ws.onopen = () => {
      setSerialConnected(true);
      setSerialLog((prev) => [...prev, `[connected] /ws/serial asset=${serialAssetId} zone=${serialZone}`]);
    };
    ws.onmessage = (ev) => {
      setSerialLog((prev) => [...prev.slice(-14), String(ev.data)]);
    };
    ws.onerror = () => {
      setSerialLog((prev) => [...prev.slice(-14), "[error] Serial WebSocket failed (requires sign-in when auth enforced)."]);
    };
    ws.onclose = () => {
      setSerialConnected(false);
      serialWsRef.current = null;
      setSerialLog((prev) => [...prev.slice(-14), "[closed] Serial session closed cleanly."]);
    };
    serialWsRef.current = ws;
  };

  const sendSerialCommand = (e: React.FormEvent) => {
    e.preventDefault();
    if (!serialWsRef.current || serialWsRef.current.readyState !== WebSocket.OPEN) return;
    if (!serialCmd.trim()) return;
    serialWsRef.current.send(serialCmd.trim());
    setSerialCmd("");
  };

  const gw = gatewayQuery.data;
  const ha = haQuery.data;
  const hasLabHmi = assets.some((a) => a.id === "ast-lab-hmi");
  const hasLabRtac = assets.some((a) => a.id === "ast-lab-rtac");
  const hasLabRelay = assets.some((a) => a.id === "ast-lab-relay");
  const showVirtualLab = hasLabHmi || hasLabRtac || Boolean(metaQuery.data?.demo_sandbox);

  return (
    <AirlockPanel
      icon={<Network className="size-4 text-dutchOrange" />}
      title="OT Consoles, Substation Telemetry & Historian SQL"
      description="Direct browser consoles for Substation Linux SSH, Protection Relays, HMI web portals, and read-only historian queries."
      badges={
        <div className="flex flex-wrap gap-1.5">
          {gw && (
            <Badge variant={gw.koko_retired ? "success" : "warning"}>
              {gw.koko_retired ? "All Gateways Online" : "Gateway Attention"}
            </Badge>
          )}
          {ha && (
            <Badge variant={ha.postgres_healthy ? "success" : "warning"}>
              Cluster Role: {ha.ha_role}
            </Badge>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-6">
        {showVirtualLab && (
          <Card className="border-dutchOrange/40 bg-surface">
            <CardContent className="flex flex-col gap-3 pt-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-primary">
                  <ShieldCheck className="size-4 text-dutchOrange" />
                  Virtual Electric Co-op SCADA Lab — Quick Launch
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="info">69kV / 13.8kV Substation North</Badge>
                  <Badge variant={hasLabHmi ? "success" : "default"}>
                    {hasLabHmi ? "Lab Targets Connected" : "Lab Optional"}
                  </Badge>
                </div>
              </div>
              <p className="text-muted">
                Interact directly with the live simulated Valley Electric Co-op targets guarded
                through Eigenia Airlock proxies (Modbus TCP, DNP3, OPC-UA, IEC 61850, RFC-2217
                SEL-451 relay, and Alpine Linux RTAC SSH).
              </p>
              <div className="flex flex-wrap gap-2">
                {hasLabHmi && (
                  <Button asChild size="sm">
                    <a
                      href={buildOtPortalProxyUrl("ast-lab-hmi", "ui")}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Globe className="size-3.5" data-icon="inline-start" />
                      Open Live Substation SVG HMI
                    </a>
                  </Button>
                )}
                {hasLabRtac && (
                  <Button asChild size="sm" variant="outline">
                    <Link href="/workspace">
                      <Terminal className="size-3.5" data-icon="inline-start" />
                      Substation Linux RTAC SSH (/workspace)
                    </Link>
                  </Button>
                )}
                {hasLabRelay && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSerialAssetId("ast-lab-relay");
                      setSerialZone("ot-l1-sis");
                    }}
                  >
                    <Radio className="size-3.5" data-icon="inline-start" />
                    Select SEL-451 Lab Relay
                  </Button>
                )}
                <Button asChild size="sm" variant="secondary">
                  <Link href="/admin/labs">
                    <ShieldCheck className="size-3.5" data-icon="inline-start" />
                    Manage Virtual Labs
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        <DataState
          isLoading={gatewayQuery.isLoading}
          error={gatewayQuery.error}
          onRetry={() => gatewayQuery.refetch()}
        >
          {gw && (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
              <Card>
                <CardContent className="gap-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-primary">
                    <span className="flex items-center gap-1.5">
                      <Terminal className="size-3.5 text-dutchOrange" />
                      Native SSH / SFTP
                    </span>
                    <Badge variant={gw.gateways.native_ssh_sftp.running ? "success" : "info"}>
                      {gw.gateways.native_ssh_sftp.engine}
                    </Badge>
                  </div>
                  <p className="font-mono text-[10px] text-muted">
                    port={gw.gateways.native_ssh_sftp.port} · sftp_sha256=
                    {String(gw.gateways.native_ssh_sftp.sftp_sha256_quarantine)}
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="gap-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-primary">
                    <span className="flex items-center gap-1.5">
                      <Radio className="size-3.5 text-dutchOrange" />
                      Serial / Telnet
                    </span>
                    <Badge variant="success">OT Soft-Exit</Badge>
                  </div>
                  <p className="font-mono text-[10px] text-muted">
                    {gw.gateways.serial_telnet_rfc2217.websocket_path}
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="gap-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-primary">
                    <span className="flex items-center gap-1.5">
                      <Globe className="size-3.5 text-dutchOrange" />
                      HTTPS OT Proxy
                    </span>
                    <Badge variant="info">SSRF Guard</Badge>
                  </div>
                  <p className="font-mono text-[10px] text-muted">
                    read_only_sis={String(gw.gateways.https_ot_proxy.read_only_sis_enforced)}
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="gap-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-primary">
                    <span className="flex items-center gap-1.5">
                      <ShieldCheck className="size-3.5 text-dutchOrange" />
                      2-Node HA Pair
                    </span>
                    <Badge variant="success">&lt;{ha?.target_rto_seconds ?? 30}s RTO</Badge>
                  </div>
                  <p className="font-mono text-[10px] text-muted">
                    {ha?.dual_writer_protection ?? "standby-write-services-stopped"}
                  </p>
                </CardContent>
              </Card>
            </div>
          )}
        </DataState>

        <DataState
          isLoading={haQuery.isLoading || assetsQuery.isLoading}
          error={haQuery.error || assetsQuery.error}
          onRetry={() => {
            void haQuery.refetch();
            void assetsQuery.refetch();
          }}
        >
          <div />
        </DataState>

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="flex flex-col gap-3 rounded-md border border-hairline bg-subtle p-4 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-semibold text-primary">
                <Database className="size-3.5 text-dutchOrange" />
                Read-Only &amp; Column-Masked Historian SQL Proxy
              </span>
              <Badge variant="info">SELECT / WITH / EXPLAIN only</Badge>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel>Target Historian / SQL Asset</FieldLabel>
                <Select value={selectedAssetId} onValueChange={setSelectedAssetId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {assets.map((asset) => (
                      <SelectItem key={asset.id} value={asset.id}>
                        {asset.name} ({asset.id})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <div className="flex flex-wrap items-end gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setSqlText("SELECT tag_name, value, quality FROM historian_telemetry LIMIT 25")
                  }
                >
                  Safe SELECT
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setSqlText("DROP TABLE audit_events")}
                >
                  Test Blocked Write
                </Button>
              </div>
            </div>

            <Field>
              <FieldLabel>SQL Query</FieldLabel>
              <Textarea
                rows={2}
                value={sqlText}
                onChange={(e) => setSqlText(e.target.value)}
                className="font-mono text-xs"
              />
            </Field>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-muted">
                Automatically masks columns matching password, token, secret, credential, hash, or salt.
              </span>
              <Button
                type="button"
                size="sm"
                disabled={historianMutation.isPending}
                onClick={() =>
                  historianMutation.mutate({ assetId: selectedAssetId, sql: sqlText, maxRows: 50 })
                }
              >
                {historianMutation.isPending ? "Executing..." : "Run Read-Only Query"}
              </Button>
            </div>

            {historianMutation.error && (
              <Alert variant="destructive">
                <AlertDescription className="font-mono text-[11px]">
                  {historianMutation.error instanceof Error
                    ? historianMutation.error.message
                    : "Historian query rejected."}
                </AlertDescription>
              </Alert>
            )}

            {historianMutation.data && (
              <div className="flex flex-col gap-2 rounded-md border border-hairline bg-surface p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-muted">
                  <span>mode={historianMutation.data.mode}</span>
                  <span>rows={historianMutation.data.row_count}</span>
                  <span>
                    masked={historianMutation.data.masked_columns.join(",") || "none"}
                  </span>
                </div>
                <div className="truncate font-mono text-[10px] text-success">
                  query_sha256={historianMutation.data.query_sha256}
                </div>
                {historianMutation.data.rows.length > 0 && (
                  <pre className="max-h-40 overflow-auto rounded bg-canvas p-2 font-mono text-[10px] text-primary">
                    {JSON.stringify(historianMutation.data.rows, null, 2)}
                  </pre>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-4 lg:col-span-5">
            <div className="flex flex-col gap-3 rounded-md border border-hairline bg-subtle p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-semibold text-primary">
                  <Radio className="size-3.5 text-dutchOrange" />
                  Serial RS-232 / Telnet RFC 2217 Bridge
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant={serialConnected ? "outline" : "default"}
                  onClick={connectSerialWs}
                >
                  {serialConnected ? "Disconnect" : "Connect WS"}
                </Button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <Select
                  value={serialAssetId}
                  onValueChange={(val) => {
                    setSerialAssetId(val);
                    const match = assets.find((a) => a.id === val);
                    if (match) setSerialZone(match.zone);
                  }}
                >
                  <SelectTrigger aria-label="Serial Target Asset">
                    <SelectValue placeholder="Select Serial Asset" />
                  </SelectTrigger>
                  <SelectContent>
                    {assets.map((asset) => (
                      <SelectItem key={asset.id} value={asset.id}>
                        {asset.name} ({asset.id})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  value={serialZone}
                  onChange={(e) => setSerialZone(e.target.value)}
                  placeholder="ot-substation"
                  className="font-mono text-xs"
                />
              </div>
              <form onSubmit={sendSerialCommand} className="flex gap-2">
                <Input
                  value={serialCmd}
                  onChange={(e) => setSerialCmd(e.target.value)}
                  placeholder="Serial command (e.g. STATUS, METER)..."
                  className="font-mono text-xs"
                />
                <Button type="submit" size="sm" disabled={!serialConnected}>
                  Send
                </Button>
              </form>
              {serialLog.length > 0 && (
                <pre className="max-h-28 overflow-auto rounded border border-hairline bg-canvas p-2 font-mono text-[10px] text-secondary">
                  {serialLog.join("\n")}
                </pre>
              )}
            </div>

            <div className="flex flex-col gap-3 rounded-md border border-hairline bg-subtle p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-semibold text-primary">
                  <Globe className="size-3.5 text-dutchOrange" />
                  Audited HTTPS OT Web Portal Proxy
                </span>
                <Badge variant="info">SSRF + SIS Locked</Badge>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <Select value={portalAssetId} onValueChange={setPortalAssetId}>
                  <SelectTrigger aria-label="HTTPS OT Portal Asset">
                    <SelectValue placeholder="Select OT Web Asset" />
                  </SelectTrigger>
                  <SelectContent>
                    {assets.map((asset) => (
                      <SelectItem key={asset.id} value={asset.id}>
                        {asset.name} ({asset.id})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  value={portalSubpath}
                  onChange={(e) => setPortalSubpath(e.target.value)}
                  placeholder="Optional subpath"
                  className="font-mono text-xs"
                />
              </div>
              <div className="flex items-center justify-between gap-2 rounded border border-hairline bg-surface px-2.5 py-2 text-[10px]">
                <span className="truncate font-mono text-secondary">
                  {buildOtPortalProxyUrl(portalAssetId, portalSubpath)}
                </span>
                <Button asChild type="button" size="sm" variant="outline">
                  <a
                    href={buildOtPortalProxyUrl(portalAssetId, portalSubpath)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open
                    <ExternalLink className="ml-1 size-3" />
                  </a>
                </Button>
              </div>
            </div>
          </div>
        </div>

        <AdminProtocolDepthCard />
      </div>
    </AirlockPanel>
  );
}
