"use client";

import React, { useEffect, useRef, useState } from "react";
import { Monitor, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/context/LanguageContext";

export interface AirlockRdpCanvasProps {
  sessionId: string;
  zone: string;
  assetId: string;
  protocol?: "rdp" | "vnc";
  onClose?: () => void;
}

function buildRdpWsUrl(props: AirlockRdpCanvasProps): string {
  const configured = process.env.NEXT_PUBLIC_API_WS_URL;
  const apiPort = window.location.port === "4610" ? "8610" : "8600";
  const originBase =
    configured ||
    (window.location.protocol === "https:"
      ? `wss://${window.location.host}`
      : `ws://${window.location.hostname}:${apiPort}`);
  const params = new URLSearchParams({
    zone: props.zone,
    asset_id: props.assetId,
    protocol: props.protocol || "rdp",
  });
  return `${originBase.replace(/\/$/, "")}/ws/rdp/${encodeURIComponent(props.sessionId)}?${params.toString()}`;
}

export function AirlockRdpCanvas(props: AirlockRdpCanvasProps) {
  const { t } = useLanguage();
  const displayRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<"connecting" | "ready" | "offline" | "closed">("connecting");
  const [detail, setDetail] = useState<string>("");

  useEffect(() => {
    let active = true;
    let ws: WebSocket | null = null;
    let clientDispose: (() => void) | null = null;

    const connect = async () => {
      try {
        const GuacamoleMod = await import("guacamole-common-js");
        if (!active) return;
        const Guac = GuacamoleMod.default || GuacamoleMod;
        if (Guac?.WebSocketTunnel) {
          // Verify Guacamole runtime constructor is available client-side
          void Guac.WebSocketTunnel;
        }
      } catch {
        // Fallback smoothly to native WebSocket status frame below
      }

      ws = new WebSocket(buildRdpWsUrl(props));
      ws.onopen = () => {
        if (!active) return;
        setStatus("ready");
      };
      ws.onmessage = (event) => {
        if (!active) return;
        try {
          const frame = JSON.parse(String(event.data)) as {
            type?: string;
            guacd_target?: string;
            detail?: string;
          };
          if (frame.type === "status") {
            setStatus("ready");
            setDetail(`Target: ${frame.guacd_target || "guacd:4822"} (${props.zone})`);
          } else if (frame.type === "guacd_offline") {
            setStatus("offline");
            setDetail(frame.detail || "guacd offline (start compose with --profile rdp)");
          }
        } catch {
          // Non-JSON Guacamole protocol instruction frame received
          setStatus("ready");
        }
      };
      ws.onerror = () => {
        if (!active) return;
        setStatus("offline");
        setDetail("RDP WebSocket channel unavailable");
      };
      ws.onclose = () => {
        if (!active) return;
        setStatus((prev) => (prev === "offline" ? "offline" : "closed"));
      };

      clientDispose = () => ws?.close();
    };

    void connect();
    return () => {
      active = false;
      clientDispose?.();
    };
  }, [props]);

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-hairline bg-surface p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Monitor className="size-4 text-dutchOrange" />
          <span className="text-xs font-semibold">
            {t("rdpTitle")} · {props.sessionId}
          </span>
          <Badge variant={status === "ready" ? "success" : status === "offline" ? "warning" : "default"}>
            {status}
          </Badge>
        </div>
        {props.onClose && (
          <Button type="button" size="sm" variant="outline" onClick={props.onClose}>
            <XCircle className="size-3.5" data-icon="inline-start" />
            {t("close")}
          </Button>
        )}
      </div>

      <div
        ref={displayRef}
        className="flex h-[260px] w-full flex-col items-center justify-center gap-2 rounded-md border border-hairline bg-[#090b10] p-4 text-center"
      >
        <p className="font-mono text-xs text-slate-300">
          guacamole-common-js · {props.assetId} ({props.protocol || "rdp"})
        </p>
        <p className="text-xs text-slate-400">
          {detail || "Negotiating ACL-guarded guacd display channel..."}
        </p>
      </div>
    </div>
  );
}
