"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ChevronDown,
  ChevronRight,
  Copy,
  Cpu,
  Database,
  ExternalLink,
  Globe,
  Key,
  Monitor,
  Plus,
  Radio,
  RefreshCw,
  Server,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  X,
} from "lucide-react";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { AirlockRdpCanvas } from "@/components/shared/AirlockRdpCanvas";
import { AirlockTerminal } from "@/components/shared/AirlockTerminal";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/AuthContext";
import { useDemoOps } from "@/context/DemoOpsContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  useAssetConnectProfileQuery,
  useAssetsQuery,
  useAssetsReachabilityQuery,
  useCreateGuestShareMutation,
  useDrainRotationsMutation,
  useHistorianQueryMutation,
  useIssueSingleUseMutation,
  useMetaQuery,
  useOtL7LiveProbeMutation,
  useRotationJobsQuery,
} from "@/hooks/useAirlockQueries";
import {
  type AssetItem,
  type AssetReachabilityItem,
  authorizeDemoAssetWindow,
  buildOtPortalProxyUrl,
  buildSerialWsUrl,
  type GuestShareStatus,
  type OTLiveProbePayload,
  type SingleUseMode,
} from "@/lib/api";
import { friendlySiteName } from "@/lib/workflowStudio";

export type FocusConnectionKind = "hmi" | "rdp" | "ssh" | "serial" | "sql" | "ot_l7";

/**
 * Determines the primary interactive browser console protocol for an asset.
 *
 * @param asset - Selected protected OT or IT asset record.
 * @returns The matching Focus Mode console kind ("hmi", "serial", "sql", "ot_l7", "rdp", or "ssh").
 */
export function detectPrimaryKind(asset: AssetItem | undefined): FocusConnectionKind {
  if (!asset) return "ssh";
  if (asset.http_url) return "hmi";
  const lower = (asset.protocols ?? []).join(" ").toLowerCase();
  if (
    asset.serial_host ||
    lower.includes("serial") ||
    lower.includes("rfc2217") ||
    lower.includes("rfc 2217")
  ) {
    return "serial";
  }
  if (
    asset.historian_dsn_ref ||
    lower.includes("postgres") ||
    lower.includes("sql") ||
    lower.includes("historian") ||
    lower.includes("timescale")
  ) {
    return "sql";
  }
  if (
    lower.includes("modbus") ||
    lower.includes("dnp3") ||
    lower.includes("iec 61850") ||
    lower.includes("opc-ua") ||
    lower.includes("opcua") ||
    lower.includes("bacnet")
  ) {
    return "ot_l7";
  }
  if ((lower.includes("rdp") || lower.includes("vnc")) && !asset.address.endsWith(":2222")) {
    return "rdp";
  }
  return "ssh";
}

function shortProtocolBadge(kind: FocusConnectionKind): string {
  switch (kind) {
    case "hmi":
      return "HTML5 HMI";
    case "ot_l7":
      return "MODBUS / DNP3 L7";
    case "serial":
      return "RFC-2217 SERIAL";
    case "sql":
      return "PG18 SQL";
    case "rdp":
      return "HTML5 RDP";
    case "ssh":
      return "SSH / PTY";
  }
}

/**
 * Resolves which asset should stay selected after switching a site filter tab.
 *
 * @param assets - Full inventory of accessible assets.
 * @param siteFilter - Newly selected human site label, or "all".
 * @param currentAssetId - Currently selected asset ID before switching sites.
 * @returns The asset ID that belongs to the chosen site filter.
 */
export function resolveSiteSelection(
  assets: readonly AssetItem[],
  siteFilter: string,
  currentAssetId: string
): string {
  const inSite =
    siteFilter === "all"
      ? assets
      : assets.filter((a) => friendlySiteName(a.zone) === siteFilter);
  if (inSite.length === 0) return currentAssetId;
  if (inSite.some((a) => a.id === currentAssetId)) return currentAssetId;
  return inSite[0].id;
}

function FocusHmiConsole({ asset }: { asset: AssetItem }) {
  const isPureApiJson = Boolean(asset.http_url && asset.http_url.includes("/api/"));
  const telemetryUrl = isPureApiJson
    ? buildOtPortalProxyUrl(asset.id, "")
    : buildOtPortalProxyUrl(asset.id, "api/status");

  const [telemetry, setTelemetry] = useState<Record<string, unknown> | null>(null);
  const [telemetryErr, setTelemetryErr] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string>("");

  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const res = await fetch(telemetryUrl, {
          credentials: "include",
          cache: "no-store",
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as Record<string, unknown>;
        if (!active) return;
        setTelemetry(json);
        setTelemetryErr(null);
        setLastUpdated(new Date().toLocaleTimeString());
      } catch (err) {
        if (!active) return;
        setTelemetryErr(err instanceof Error ? err.message : "Telemetry unreachable");
      }
    };
    void poll();
    const id = window.setInterval(() => void poll(), 3000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [telemetryUrl]);

  const flatMetrics = useMemo(() => {
    if (!telemetry) return [];
    return Object.entries(telemetry)
      .filter(([, val]) => typeof val === "number" || typeof val === "string" || typeof val === "boolean")
      .slice(0, 10);
  }, [telemetry]);

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Live Authenticated Telemetry Ribbon */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-surface px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2 font-mono">
          <Activity className="size-3.5 text-dutchOrange" />
          <span className="font-semibold uppercase text-primary">Live Proxy Telemetry</span>
          <span className="text-muted">({asset.address})</span>
          {lastUpdated && <span className="text-muted">· {lastUpdated}</span>}
        </div>

        {telemetryErr ? (
          <span className="font-mono text-xs text-amber-400">Telemetry polling: {telemetryErr}</span>
        ) : (
          <div className="flex flex-wrap gap-2">
            {flatMetrics.slice(0, 5).map(([k, v]) => (
              <span
                key={k}
                className="rounded-md border border-hairline bg-subtle px-2 py-0.5 font-mono text-xs"
              >
                <span className="text-muted">{k}: </span>
                <span className="font-semibold text-primary">{String(v)}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {isPureApiJson ? (
        <div className="flex-1 overflow-auto rounded-xl border border-hairline bg-surface p-5">
          <div className="mb-4 flex items-center justify-between border-b border-hairline pb-3">
            <div>
              <h3 className="text-base font-semibold text-primary">{asset.name}</h3>
              <p className="font-mono text-xs text-secondary">
                HTTPS OT Reverse Proxy JSON Telemetry Stream · {asset.http_url}
              </p>
            </div>
            <Badge variant="success">Live API Stream</Badge>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {flatMetrics.map(([k, v]) => (
              <div
                key={k}
                className="rounded-lg border border-hairline bg-subtle p-3 font-mono text-xs"
              >
                <div className="text-muted">{k}</div>
                <div className="mt-1 text-base font-semibold text-primary">{String(v)}</div>
              </div>
            ))}
          </div>

          {telemetry && (
            <pre className="mt-4 overflow-auto rounded-lg border border-hairline bg-subtle p-3 font-mono text-xs text-secondary">
              {JSON.stringify(telemetry, null, 2)}
            </pre>
          )}
        </div>
      ) : (
        <iframe
          title={asset.name}
          src={buildOtPortalProxyUrl(asset.id, "ui")}
          className="h-full min-h-[72vh] w-full rounded-lg border border-hairline bg-surface"
        />
      )}
    </div>
  );
}

function FocusOtProtocolConsole({ asset }: { asset: AssetItem }) {
  const probeMutation = useOtL7LiveProbeMutation();
  const [autoPoll, setAutoPoll] = useState(false);

  const triggerProbe = (action: OTLiveProbePayload["action"]) => {
    probeMutation.mutate({
      asset_id: asset.id,
      action,
      start_addr: 0,
      count: 8,
    });
  };

  useEffect(() => {
    probeMutation.mutate({
      asset_id: asset.id,
      action: "read_registers",
      start_addr: 0,
      count: 8,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset.id]);

  useEffect(() => {
    if (!autoPoll) return;
    const id = window.setInterval(() => {
      probeMutation.mutate({
        asset_id: asset.id,
        action: "read_registers",
        start_addr: 0,
        count: 8,
      });
    }, 3000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPoll, asset.id]);

  const res = probeMutation.data;

  return (
    <div className="mx-auto flex h-full max-w-5xl flex-col gap-4 rounded-xl border border-hairline bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Cpu className="size-4 text-dutchOrange" />
          <span className="font-semibold text-primary">
            Layer-7 OT Protocol Proxy ({asset.address})
          </span>
          <Badge variant={res?.allowed === false ? "danger" : "success"}>
            {res ? (res.allowed ? `ALLOWED · ${res.latency_ms}ms` : "WRITE BLOCKED BY L7") : "Probing..."}
          </Badge>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={probeMutation.isPending}
            onClick={() => triggerProbe("read_registers")}
          >
            Read Registers (FC03)
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={probeMutation.isPending}
            onClick={() => triggerProbe("read_coils")}
          >
            Read Coils (FC01)
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={probeMutation.isPending}
            onClick={() => triggerProbe("dnp3_poll")}
          >
            DNP3 Class 0 Poll
          </Button>
          <Button
            type="button"
            size="sm"
            variant={autoPoll ? "default" : "outline"}
            onClick={() => setAutoPoll((p) => !p)}
          >
            {autoPoll ? "Auto-Poll: ON" : "Auto-Poll (3s)"}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={probeMutation.isPending}
            className="bg-dutchOrange text-white hover:bg-dutchOrange-600"
            onClick={() => triggerProbe("test_write_block")}
          >
            <ShieldAlert className="size-3.5" data-icon="inline-start" />
            Test Write Block (FC05)
          </Button>
        </div>
      </div>

      {probeMutation.error && (
        <Alert variant="destructive">
          <AlertDescription>
            {probeMutation.error instanceof Error
              ? probeMutation.error.message
              : "OT L7 probe failed."}
          </AlertDescription>
        </Alert>
      )}

      {res && (
        <div className="space-y-4">
          <div
            className={`rounded-lg border p-3 font-mono text-xs ${
              res.allowed
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                : "border-red-500/50 bg-red-500/10 text-red-300"
            }`}
          >
            <div className="font-semibold">
              [{res.allowed ? "L7 ALLOW" : "L7 BLOCK"}] {res.protocol.toUpperCase()} · {res.operation}{" "}
              ({res.function_code}) → {res.host}:{res.port}
            </div>
            <div className="mt-1 opacity-90">{res.verdict_reason}</div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-hairline bg-subtle p-3 font-mono text-xs">
              <div className="text-muted">TX Wire Frame (Hex)</div>
              <div className="mt-1 break-all text-primary">{res.tx_hex || "(blocked before transmit)"}</div>
            </div>
            <div className="rounded-lg border border-hairline bg-subtle p-3 font-mono text-xs">
              <div className="text-muted">RX PLC Response (Hex)</div>
              <div className="mt-1 break-all text-emerald-300">
                {res.rx_hex || "(0 bytes forwarded to PLC)"}
              </div>
            </div>
          </div>

          {Object.keys(res.decoded || {}).length > 0 && (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {Object.entries(res.decoded).map(([k, v]) => (
                <div
                  key={k}
                  className="rounded-lg border border-hairline bg-subtle p-3 font-mono text-xs"
                >
                  <div className="text-muted">{k}</div>
                  <div className="mt-1 text-base font-semibold text-primary">{String(v)}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function FocusSerialConsole({ asset }: { asset: AssetItem }) {
  const [connected, setConnected] = useState(false);
  const [cmd, setCmd] = useState("STATUS");
  const [lines, setLines] = useState<string[]>([
    `Connecting RFC-2217 Serial Bridge to ${asset.name} (${asset.serial_host || asset.address})...`,
  ]);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    const sid = `ser-${Date.now().toString(36)}`;
    const ws = new WebSocket(buildSerialWsUrl(sid, asset.id, asset.zone));
    ws.onopen = () => {
      setConnected(true);
      setLines((prev) => [
        ...prev,
        `[connected] Live RFC-2217 9600-8N1 tunnel open (${asset.serial_host || asset.address})`,
      ]);
      ws.send("ID");
    };
    ws.onmessage = (ev) => {
      setLines((prev) => [...prev.slice(-40), String(ev.data)]);
    };
    ws.onerror = () => {
      setLines((prev) => [
        ...prev,
        "[error] Serial bridge rejected connection — verify sign-in or JIT approval.",
      ]);
    };
    ws.onclose = () => {
      setConnected(false);
      setLines((prev) => [...prev, "[closed] Serial session ended cleanly."]);
    };
    wsRef.current = ws;
    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [asset.id, asset.zone, asset.name, asset.serial_host, asset.address]);

  const sendCommand = (commandText: string) => {
    const trimmed = commandText.trim();
    if (!trimmed || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    setLines((prev) => [...prev, `> ${trimmed}`]);
    wsRef.current.send(trimmed);
  };

  return (
    <div className="mx-auto flex h-full max-w-4xl flex-col gap-3 rounded-xl border border-hairline bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
        <div className="flex items-center gap-2 text-xs">
          <Radio className="size-4 text-dutchOrange" />
          <span className="font-semibold text-primary">
            RFC-2217 Protective Relay Serial Console ({asset.serial_host || asset.address})
          </span>
          <Badge variant={connected ? "success" : "warning"}>
            {connected ? "Connected" : "Connecting"}
          </Badge>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {["ID", "STATUS", "METER", "EVENT", "HELP"].map((quick) => (
            <Button
              key={quick}
              type="button"
              size="sm"
              variant="outline"
              disabled={!connected}
              onClick={() => sendCommand(quick)}
            >
              {quick}
            </Button>
          ))}
        </div>
      </div>

      <div className="min-h-[340px] flex-1 overflow-y-auto rounded-lg border border-hairline bg-slate-950 p-3 font-mono text-xs text-emerald-300">
        {lines.map((line, i) => (
          <div key={i} className="whitespace-pre-wrap break-words py-0.5">
            {line}
          </div>
        ))}
      </div>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          sendCommand(cmd);
          setCmd("");
        }}
      >
        <Input
          value={cmd}
          onChange={(e) => setCmd(e.target.value)}
          placeholder="Enter relay command (e.g., ID, STATUS, METER, EVENT)..."
          className="font-mono text-xs"
        />
        <Button type="submit" size="sm" disabled={!connected || !cmd.trim()}>
          Send
        </Button>
      </form>
    </div>
  );
}

function FocusHistorianSqlConsole({ asset }: { asset: AssetItem }) {
  const historianMutation = useHistorianQueryMutation();
  const [sql, setSql] = useState(
    "SELECT tag_name, substation, value, unit, quality FROM substation_tags LIMIT 10;"
  );

  const runSql = (statement: string) => {
    setSql(statement);
    historianMutation.mutate({ assetId: asset.id, sql: statement });
  };

  useEffect(() => {
    historianMutation.mutate({
      assetId: asset.id,
      sql: "SELECT tag_name, substation, value, unit, quality FROM substation_tags LIMIT 10;",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset.id]);

  return (
    <div className="mx-auto flex h-full max-w-5xl flex-col gap-4 rounded-xl border border-hairline bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
        <div className="flex items-center gap-2 text-xs">
          <Database className="size-4 text-dutchOrange" />
          <span className="font-semibold text-primary">
            Read-Only Historian SQL Proxy ({asset.address})
          </span>
          <Badge variant="info">
            {historianMutation.data?.mode || "Write / DDL Guard Armed"}
          </Badge>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              runSql(
                "SELECT tag_name, substation, value, unit, quality FROM substation_tags LIMIT 10;"
              )
            }
          >
            Substation Tags
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => runSql("SELECT * FROM operator_sessions LIMIT 10;")}
          >
            Test PII/Token Masking
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => runSql("DROP TABLE substation_tags;")}
          >
            Test DROP Block
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        <Textarea
          value={sql}
          onChange={(e) => setSql(e.target.value)}
          rows={3}
          className="font-mono text-xs"
        />
        <div className="flex justify-end">
          <Button
            type="button"
            size="sm"
            disabled={historianMutation.isPending || !sql.trim()}
            onClick={() => runSql(sql)}
          >
            {historianMutation.isPending ? "Running..." : "Run Read-Only Query"}
          </Button>
        </div>
      </div>

      {historianMutation.error && (
        <Alert variant="destructive">
          <AlertDescription>
            {historianMutation.error instanceof Error
              ? historianMutation.error.message
              : "Query blocked by Historian SQL proxy."}
          </AlertDescription>
        </Alert>
      )}

      {historianMutation.data && (
        <div className="overflow-auto rounded-lg border border-hairline bg-subtle p-3 font-mono text-xs">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-400">
            <span>
              Returned {historianMutation.data.rows.length} rows · mode:{" "}
              {historianMutation.data.mode}
            </span>
            {historianMutation.data.masked_columns.length > 0 && (
              <span className="text-amber-300">
                Masked columns: {historianMutation.data.masked_columns.join(", ")}
              </span>
            )}
          </div>
          <pre className="whitespace-pre-wrap text-primary">
            {JSON.stringify(historianMutation.data.rows, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}

function WorkspaceRotationsBar({ pendingRotations }: { pendingRotations: number }) {
  const { t } = useLanguage();
  const rotationsQuery = useRotationJobsQuery();
  const drainRotations = useDrainRotationsMutation();
  const recentJobs = rotationsQuery.data ?? [];

  return (
    <div className="mt-4 flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-subtle p-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant={pendingRotations > 0 ? "warning" : "success"}>
            Pending Rotations: {pendingRotations}
          </Badge>
          <span className="text-muted">Completed: {recentJobs.length}</span>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={drainRotations.isPending}
          onClick={() => drainRotations.mutate()}
        >
          <RefreshCw
            className={`size-3.5 ${drainRotations.isPending ? "animate-spin" : ""}`}
            data-icon="inline-start"
          />
          {drainRotations.isPending ? t("rotatingBtn") : "Rotate Passwords Now"}
        </Button>
      </div>
      {drainRotations.error && (
        <Alert variant="destructive">
          <AlertDescription>
            {drainRotations.error instanceof Error
              ? drainRotations.error.message
              : "Failed to rotate queued credentials."}
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

export function WorkspacePanel() {
  const { principal } = useAuth();
  const { openAddEquipmentDrawer, openGrantDrawer } = useDemoOps();
  const metaQuery = useMetaQuery();
  const assetsQuery = useAssetsQuery();
  const reachabilityQuery = useAssetsReachabilityQuery();
  const issueSingleUse = useIssueSingleUseMutation();
  const createShare = useCreateGuestShareMutation();

  const [siteFilter, setSiteFilter] = useState<string>("all");
  const [showOffline, setShowOffline] = useState<boolean>(false);
  const [selectedAssetId, setSelectedAssetId] = useState("");
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [mode, setMode] = useState<SingleUseMode>("connection_token");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);

  const [focusSession, setFocusSession] = useState<{
    sessionId: string;
    kind: FocusConnectionKind;
  } | null>(null);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [vendorEmail, setVendorEmail] = useState("");
  const [vendorMinutes, setVendorMinutes] = useState("45");
  const [issuedShare, setIssuedShare] = useState<GuestShareStatus | null>(null);
  const [inviteError, setInviteError] = useState("");
  const [copiedInvite, setCopiedInvite] = useState(false);

  const allAssets = useMemo(() => assetsQuery.data ?? [], [assetsQuery.data]);
  const reachMap = useMemo(
    () => reachabilityQuery.data ?? ({} as Record<string, AssetReachabilityItem>),
    [reachabilityQuery.data]
  );

  const { onlineAssets, offlineAssets, visiblePool } = useMemo(() => {
    const hasProbe = Object.keys(reachMap).length > 0;
    if (!hasProbe) {
      return { onlineAssets: allAssets, offlineAssets: [] as AssetItem[], visiblePool: allAssets };
    }
    const online = allAssets.filter((a) => reachMap[a.id]?.reachable === true);
    const offline = allAssets.filter((a) => reachMap[a.id]?.reachable !== true);
    const pool = showOffline ? allAssets : online.length > 0 ? online : allAssets;
    return { onlineAssets: online, offlineAssets: offline, visiblePool: pool };
  }, [allAssets, reachMap, showOffline]);

  const initialUrlAppliedRef = useRef(false);

  const selectAssetAndSyncUrl = (assetId: string) => {
    setSelectedAssetId(assetId);
    setSelectedAccountId("");
    if (typeof window !== "undefined" && window.location.pathname.startsWith("/workspace")) {
      const nextUrl = `/workspace?asset=${encodeURIComponent(assetId)}`;
      window.history.replaceState(null, "", nextUrl);
    }
  };

  useEffect(() => {
    if (typeof window === "undefined" || visiblePool.length === 0) return;
    if (!initialUrlAppliedRef.current) {
      initialUrlAppliedRef.current = true;
      const requested = new URLSearchParams(window.location.search).get("asset");
      if (requested && visiblePool.some((a) => a.id === requested)) {
        setSelectedAssetId(requested);
        return;
      }
    }
    if (!selectedAssetId || !visiblePool.some((a) => a.id === selectedAssetId)) {
      setSelectedAssetId(visiblePool[0].id);
    }
  }, [visiblePool, selectedAssetId]);

  const siteTabs = useMemo(() => {
    const seen = new Set<string>();
    for (const a of visiblePool) seen.add(friendlySiteName(a.zone));
    return ["all", ...Array.from(seen)];
  }, [visiblePool]);

  const filteredAssets = useMemo(() => {
    if (siteFilter === "all") return visiblePool;
    return visiblePool.filter((a) => friendlySiteName(a.zone) === siteFilter);
  }, [visiblePool, siteFilter]);

  const selectedAsset =
    visiblePool.find((a) => a.id === selectedAssetId) ??
    allAssets.find((a) => a.id === selectedAssetId);
  const selectedProbe = selectedAsset ? reachMap[selectedAsset.id] : undefined;
  const primaryKind: FocusConnectionKind =
    (selectedProbe?.primary_kind as FocusConnectionKind | undefined) ??
    detectPrimaryKind(selectedAsset);
  const supportedKinds: FocusConnectionKind[] =
    (selectedProbe?.supported_kinds as FocusConnectionKind[] | undefined)?.length
      ? (selectedProbe!.supported_kinds as FocusConnectionKind[])
      : [primaryKind];

  const connectProfileQuery = useAssetConnectProfileQuery(selectedAssetId);
  const profile = connectProfileQuery.data;
  const accounts = profile?.accounts ?? [];
  const matchingAccount =
    accounts.find((a) => a.id === selectedAccountId) ?? accounts[0] ?? null;
  const pendingRotations = accounts.filter((a) => a.rotation_pending).length;

  const isAdmin =
    !principal?.authenticated ||
    principal.role === "SystemAdmin" ||
    Boolean(principal.permissions?.includes("*")) ||
    Boolean(principal.permissions?.includes("vault:read"));

  const activeOperator = principal?.username || "admin";

  const handleLaunchFocus = async (kindOverride?: FocusConnectionKind) => {
    if (!selectedAsset || launching) return;
    setLaunchError(null);
    const chosenKind = kindOverride ?? primaryKind;
    if (metaQuery.data?.demo_sandbox) {
      setLaunching(true);
      try {
        await authorizeDemoAssetWindow(selectedAsset.id);
      } catch (err) {
        setLaunchError(
          err instanceof Error ? err.message : "Failed to authorize demo session window."
        );
        return;
      } finally {
        setLaunching(false);
      }
    }
    const sid = `airlock-${chosenKind}-${Date.now().toString(36)}`;
    setFocusSession({ sessionId: sid, kind: chosenKind });
  };

  const handleIssueAdvancedPass = () => {
    if (!matchingAccount) return;
    issueSingleUse.mutate({
      username: activeOperator,
      asset_id: profile?.asset_id || selectedAssetId,
      account_id: matchingAccount.id,
      protocol:
        matchingAccount.protocol ||
        profile?.protocols[0] ||
        (selectedAssetId === "ast:scada-hmi" ? "Remote Desktop" : "SSH/SFTP"),
      mode,
    });
  };

  const handleIssueVendorInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError("");
    setCopiedInvite(false);
    if (!vendorEmail.trim()) {
      setInviteError("Enter the contractor's email address.");
      return;
    }
    const mins = Math.max(15, Math.min(240, Number(vendorMinutes) || 45));
    try {
      const share = await createShare.mutateAsync({
        session_id: selectedAssetId,
        host_username: activeOperator,
        vendor_email: vendorEmail.trim(),
        ttl_seconds: mins * 60,
      });
      setIssuedShare(share);
      setVendorEmail("");
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : "Failed to create vendor invite.");
    }
  };

  const copyVendorInvite = () => {
    if (!issuedShare) return;
    const shareUrl = `${window.location.origin}/share/${issuedShare.share_id}`;
    void navigator.clipboard?.writeText(
      `Eigenia Airlock Vendor Pass\nURL: ${shareUrl}\n6-Digit Code: ${issuedShare.verification_code}`
    );
    setCopiedInvite(true);
  };

  return (
    <>
      <AirlockPanel
        icon={<Terminal className="size-4 text-dutchOrange" />}
        title="Connect to a Machine"
        description="Live-probed lab equipment only — inspect exact protocol, endpoint, latency, and guardrails before opening a recorded session."
        badges={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="success">Live Loaded: {onlineAssets.length}</Badge>
            {offlineAssets.length > 0 && (
              <Badge variant="default">Hidden Offline: {offlineAssets.length}</Badge>
            )}
          </div>
        }
        toolbarExtra={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={reachabilityQuery.isFetching}
              onClick={() => void reachabilityQuery.refetch()}
            >
              <RefreshCw
                className={`size-3.5 ${reachabilityQuery.isFetching ? "animate-spin" : ""}`}
                data-icon="inline-start"
              />
              Probe Live
            </Button>
            {offlineAssets.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setShowOffline((prev) => !prev)}
              >
                {showOffline
                  ? "Hide Offline"
                  : `Show Offline (${offlineAssets.length})`}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => openAddEquipmentDrawer()}
            >
              <Plus className="size-3.5 text-dutchOrange" data-icon="inline-start" />
              Add Equipment
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() =>
                openGrantDrawer(selectedAsset ? { assetId: selectedAsset.id } : undefined)
              }
            >
              <Share2 className="size-3.5" data-icon="inline-start" />
              Grant Vendor Pass
            </Button>
          </div>
        }
      >
        {/* Site Filters */}
        <div className="mb-4 flex flex-wrap gap-1.5">
          {siteTabs.map((site) => (
            <Button
              key={site}
              type="button"
              size="sm"
              variant={siteFilter === site ? "default" : "outline"}
              onClick={() => {
                setSiteFilter(site);
                const nextId = resolveSiteSelection(visiblePool, site, selectedAssetId);
                if (nextId !== selectedAssetId) {
                  selectAssetAndSyncUrl(nextId);
                }
              }}
            >
              {site === "all" ? "All Sites" : site}
            </Button>
          ))}
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Live Machine Selector Grid */}
          <div className="lg:col-span-7">
            <DataState
              isLoading={assetsQuery.isLoading || reachabilityQuery.isLoading}
              error={assetsQuery.error}
              onRetry={() => {
                void assetsQuery.refetch();
                void reachabilityQuery.refetch();
              }}
            >
              <div className="grid gap-2.5 sm:grid-cols-2">
                {filteredAssets.map((asset) => {
                  const selected = selectedAssetId === asset.id;
                  const probe = reachMap[asset.id];
                  const kind =
                    (probe?.primary_kind as FocusConnectionKind | undefined) ??
                    detectPrimaryKind(asset);
                  const online = probe?.reachable === true;
                  const offline = probe?.reachable === false;
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => selectAssetAndSyncUrl(asset.id)}
                      className={`flex cursor-pointer flex-col gap-2 rounded-xl border p-3.5 text-left text-xs transition-colors ${
                        selected
                          ? "border-dutchOrange bg-dutchOrange/10 ring-1 ring-dutchOrange/40"
                          : "border-hairline bg-subtle/60 hover:border-dutchOrange/40 hover:bg-subtle"
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-2 font-semibold text-primary">
                          <span
                            className="inline-block size-2 shrink-0 rounded-full"
                            style={{
                              background: online ? "#10B981" : offline ? "#EF4444" : "#94A3B8",
                            }}
                          />
                          <span className="truncate">{asset.name}</span>
                        </span>
                        <Badge variant={online ? "success" : offline ? "danger" : "default"}>
                          {online
                            ? probe?.latency_ms != null
                              ? `${probe.latency_ms}ms`
                              : "ONLINE"
                            : offline
                              ? "OFFLINE"
                              : "UNPROBED"}
                        </Badge>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                        <span className="text-secondary">{friendlySiteName(asset.zone)}</span>
                        <span className="font-semibold text-dutchOrange">
                          {shortProtocolBadge(kind)}
                        </span>
                      </div>

                      <div className="truncate font-mono text-xs text-muted">
                        {probe?.resolved_host
                          ? `${probe.resolved_host}:${probe.resolved_port}`
                          : asset.address}
                      </div>
                    </button>
                  );
                })}
              </div>
            </DataState>
          </div>

          {/* Connection Specification & Launch Panel */}
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-hairline bg-surface p-5 shadow-card lg:col-span-5">
            {selectedAsset ? (
              <>
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2 border-b border-hairline pb-3">
                    <div>
                      <span className="font-mono text-xs uppercase tracking-wide text-dutchOrange">
                        Connection Spec · {shortProtocolBadge(primaryKind)}
                      </span>
                      <h2 className="mt-0.5 text-base font-semibold text-primary">
                        {selectedAsset.name}
                      </h2>
                      <p className="text-xs text-secondary">
                        {friendlySiteName(selectedAsset.zone)} · {selectedAsset.platform}
                      </p>
                    </div>
                    <Badge
                      variant={
                        selectedProbe?.reachable === true
                          ? "success"
                          : selectedProbe?.reachable === false
                            ? "danger"
                            : "default"
                      }
                    >
                      {selectedProbe?.status_detail ||
                        (selectedProbe ? "Ready" : "Unprobed")}
                    </Badge>
                  </div>

                  {/* Exact Protocol, Endpoint, Gateway & Guardrail Breakdown */}
                  <div className="space-y-2 rounded-lg border border-hairline bg-subtle p-3 font-mono text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-muted">Protocol:</span>
                      <span className="text-right font-semibold text-primary">
                        {selectedProbe?.protocol_label || selectedAsset.protocols.join(" / ")}
                      </span>
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-muted">Endpoint:</span>
                      <span className="text-right text-primary">
                        {selectedProbe?.resolved_host
                          ? `${selectedProbe.resolved_host}:${selectedProbe.resolved_port}`
                          : selectedAsset.address}
                      </span>
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-muted">Gateway:</span>
                      <span className="truncate text-right text-secondary">
                        {selectedProbe?.gateway_route || selectedAsset.gateway}
                      </span>
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-muted">Guardrails:</span>
                      <span className="text-right text-emerald-400">
                        {selectedAsset.read_only ? "Read-Only L7 · " : "Supervised · "}
                        Zero Standing Keys · Recorded
                      </span>
                    </div>
                  </div>

                  {accounts.length > 1 && (
                    <Field>
                      <FieldLabel>Target Account</FieldLabel>
                      <Select
                        value={matchingAccount?.id || ""}
                        onValueChange={setSelectedAccountId}
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {accounts.map((acc) => (
                            <SelectItem key={acc.id} value={acc.id}>
                              {acc.username}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      type="button"
                      disabled={launching}
                      className="h-10 flex-1 cursor-pointer rounded-lg bg-dutchOrange text-xs font-semibold text-white hover:bg-dutchOrange-600"
                      onClick={() => void handleLaunchFocus()}
                    >
                      {primaryKind === "hmi" ? (
                        <Globe className="size-4" data-icon="inline-start" />
                      ) : primaryKind === "ot_l7" ? (
                        <Cpu className="size-4" data-icon="inline-start" />
                      ) : primaryKind === "serial" ? (
                        <Radio className="size-4" data-icon="inline-start" />
                      ) : primaryKind === "sql" ? (
                        <Database className="size-4" data-icon="inline-start" />
                      ) : primaryKind === "rdp" ? (
                        <Monitor className="size-4" data-icon="inline-start" />
                      ) : (
                        <Terminal className="size-4" data-icon="inline-start" />
                      )}
                      {launching
                        ? "Authorizing..."
                        : `Connect (${shortProtocolBadge(primaryKind)})`}
                    </Button>
                  </div>

                  {launchError && (
                    <Alert variant="destructive">
                      <AlertDescription>{launchError}</AlertDescription>
                    </Alert>
                  )}

                  {/* Secondary Valid Protocol Actions Only */}
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    {supportedKinds.includes("ssh") && primaryKind !== "ssh" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={launching}
                        onClick={() => void handleLaunchFocus("ssh")}
                      >
                        <Terminal className="size-3.5" data-icon="inline-start" />
                        Open SSH Terminal
                      </Button>
                    )}
                    {supportedKinds.includes("rdp") && primaryKind !== "rdp" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={launching}
                        onClick={() => void handleLaunchFocus("rdp")}
                      >
                        <Monitor className="size-3.5" data-icon="inline-start" />
                        Open Desktop
                      </Button>
                    )}
                    {selectedAsset.http_url && (
                      <Button asChild size="sm" variant="outline">
                        <a
                          href={
                            selectedAsset.http_url.includes("/api/")
                              ? buildOtPortalProxyUrl(selectedAsset.id, "")
                              : buildOtPortalProxyUrl(selectedAsset.id, "ui")
                          }
                          target="_blank"
                          rel="noreferrer"
                        >
                          <ExternalLink className="size-3.5" data-icon="inline-start" />
                          Pop Out Tab
                        </a>
                      </Button>
                    )}
                  </div>
                </div>

                {/* Admin-Only Collapsed Ephemeral Pass Disclosure */}
                {isAdmin && (
                  <div className="border-t border-hairline pt-3">
                    <button
                      type="button"
                      onClick={() => setAdvancedOpen((p) => !p)}
                      className="flex cursor-pointer items-center gap-1.5 font-mono text-xs font-medium text-muted hover:text-primary"
                    >
                      {advancedOpen ? (
                        <ChevronDown className="size-3.5" />
                      ) : (
                        <ChevronRight className="size-3.5" />
                      )}
                      Advanced Credential &amp; Pass Options
                    </button>

                    {advancedOpen && (
                      <div className="mt-3 space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-end gap-2">
                          <Field className="min-w-[180px] flex-1">
                            <FieldLabel>Pass Issuance Mode</FieldLabel>
                            <Select value={mode} onValueChange={(v) => setMode(v as SingleUseMode)}>
                              <SelectTrigger className="h-8 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="connection_token">One-Time Token</SelectItem>
                                <SelectItem value="break_glass_rotate">
                                  Break-Glass (Auto-Rotate)
                                </SelectItem>
                                <SelectItem value="ephemeral_ssh_ca">Ephemeral SSH Cert</SelectItem>
                              </SelectContent>
                            </Select>
                          </Field>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={issueSingleUse.isPending || !matchingAccount}
                            onClick={handleIssueAdvancedPass}
                          >
                            <Key className="size-3.5" data-icon="inline-start" />
                            Issue Pass
                          </Button>
                        </div>

                        {issueSingleUse.data && (
                          <div className="rounded-lg border border-hairline bg-subtle p-2.5 font-mono text-xs text-primary">
                            {issueSingleUse.data.one_time_ssh_password}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-muted">Select a live protected machine to connect.</p>
            )}
          </div>
        </div>

        {isAdmin && <WorkspaceRotationsBar pendingRotations={pendingRotations} />}
      </AirlockPanel>

      {/* Full-Bleed Live Airlock Focus Mode */}
      {focusSession && selectedAsset && (
        <div className="fixed inset-0 z-50 flex flex-col bg-canvas">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-surface px-5 py-3 shadow-sm">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-block size-2 bg-emerald-400" />
              <span className="text-sm font-semibold text-primary">{selectedAsset.name}</span>
              <Badge variant="info">{shortProtocolBadge(focusSession.kind)}</Badge>
              <span className="font-mono text-xs text-secondary">{selectedAsset.address}</span>
              <Badge variant="success">
                <ShieldCheck className="mr-1 size-3" />
                OT Soft-Exit Armed
              </Badge>
            </div>

            <div className="flex items-center gap-2">
              {focusSession.kind === "hmi" && selectedAsset.http_url && (
                <Button asChild size="sm" variant="outline">
                  <a
                    href={
                      selectedAsset.http_url.includes("/api/")
                        ? buildOtPortalProxyUrl(selectedAsset.id, "")
                        : buildOtPortalProxyUrl(selectedAsset.id, "ui")
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink className="size-3.5" data-icon="inline-start" />
                    Pop Out
                  </a>
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setFocusSession(null)}
              >
                <X className="size-3.5" data-icon="inline-start" />
                End Session
              </Button>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-auto p-4">
            {focusSession.kind === "hmi" && selectedAsset.http_url ? (
              <FocusHmiConsole asset={selectedAsset} />
            ) : focusSession.kind === "ot_l7" ? (
              <FocusOtProtocolConsole asset={selectedAsset} />
            ) : focusSession.kind === "serial" ? (
              <FocusSerialConsole asset={selectedAsset} />
            ) : focusSession.kind === "sql" ? (
              <FocusHistorianSqlConsole asset={selectedAsset} />
            ) : focusSession.kind === "rdp" ? (
              <AirlockRdpCanvas
                sessionId={focusSession.sessionId}
                zone={selectedAsset.zone}
                assetId={selectedAsset.id}
                protocol="rdp"
                onClose={() => setFocusSession(null)}
              />
            ) : (
              <AirlockTerminal
                mode="live"
                sessionId={focusSession.sessionId}
                zone={selectedAsset.zone}
                assetId={selectedAsset.id}
                operator={activeOperator}
                onClose={() => setFocusSession(null)}
              />
            )}
          </div>
        </div>
      )}

      {/* Unified Single Vendor Invite Modal */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Share2 className="size-4 text-dutchOrange" />
              Invite External Vendor
            </DialogTitle>
            <DialogDescription>
              Create one isolated, single-use browser link and 6-digit verification PIN for{" "}
              <span className="font-medium text-primary">
                {selectedAsset?.name ?? "the selected machine"}
              </span>
              .
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleIssueVendorInvite(e)} className="space-y-3">
            <Field>
              <FieldLabel>Vendor Email</FieldLabel>
              <Input
                type="email"
                value={vendorEmail}
                onChange={(e) => setVendorEmail(e.target.value)}
                placeholder="contractor@partner.com"
                required
              />
            </Field>
            <Field>
              <FieldLabel>Access Window</FieldLabel>
              <Select value={vendorMinutes} onValueChange={setVendorMinutes}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="30">30 minutes</SelectItem>
                  <SelectItem value="45">45 minutes</SelectItem>
                  <SelectItem value="60">60 minutes</SelectItem>
                  <SelectItem value="120">2 hours</SelectItem>
                </SelectContent>
              </Select>
            </Field>

            {inviteError && (
              <Alert variant="destructive">
                <AlertDescription>{inviteError}</AlertDescription>
              </Alert>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>
                Close
              </Button>
              <Button type="submit" disabled={createShare.isPending}>
                {createShare.isPending ? "Creating..." : "Create Vendor Pass"}
              </Button>
            </div>
          </form>

          {issuedShare && (
            <div className="mt-2 flex flex-col gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <Link
                  href={`/share/${issuedShare.share_id}`}
                  className="font-mono font-semibold text-dutchOrange underline"
                >
                  /share/{issuedShare.share_id}
                </Link>
                <Badge variant="success">PIN: {issuedShare.verification_code}</Badge>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">Single-use · {issuedShare.vendor_email}</span>
                <Button type="button" size="sm" variant="outline" onClick={copyVendorInvite}>
                  <Copy className="size-3.5" data-icon="inline-start" />
                  {copiedInvite ? "Copied" : "Copy Invite"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
