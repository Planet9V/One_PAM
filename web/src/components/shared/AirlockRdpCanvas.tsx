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

export type RdpConnectionStatus = "connecting" | "ready" | "offline" | "closed";

interface GuacDisplayHandle {
  getElement(): HTMLElement;
  showCursor?(show: boolean): void;
}

interface GuacTunnelLike {
  onerror: ((status: { code?: number; message?: string }) => void) | null;
}

interface GuacClientLike {
  onstatechange: ((state: number) => void) | null;
  onerror: ((status: { code?: number; message?: string }) => void) | null;
  connect(data?: string): void;
  disconnect(): void;
  getDisplay(): GuacDisplayHandle;
  sendMouseState(state: unknown, applyDisplayScale?: boolean): void;
  sendKeyEvent(pressed: number, keysym: number): void;
}

interface GuacMouseLike {
  onEach?(events: string[], callback: (event: { state: unknown }) => void): void;
  reset?(): void;
}

interface GuacKeyboardLike {
  onkeydown: ((keysym: number) => boolean) | null;
  onkeyup: ((keysym: number) => void) | null;
  reset(): void;
}

export interface GuacRuntimeLike {
  WebSocketTunnel: new (tunnelUrl: string) => GuacTunnelLike;
  Client: new (tunnel: GuacTunnelLike) => GuacClientLike;
  Mouse?: new (element: HTMLElement) => GuacMouseLike;
  Keyboard?: new (element: HTMLElement | Document) => GuacKeyboardLike;
}

export function buildRdpTunnelEndpoint(props: AirlockRdpCanvasProps): {
  baseUrl: string;
  query: string;
} {
  const configured = process.env.NEXT_PUBLIC_API_WS_URL;
  const apiPort = window.location.port === "4610" ? "8610" : "8600";
  const originBase =
    configured ||
    (window.location.protocol === "https:"
      ? `wss://${window.location.host}`
      : `ws://${window.location.hostname}:${apiPort}`);
  const params = new URLSearchParams({
    mode: "guac",
    zone: props.zone,
    asset_id: props.assetId,
    protocol: props.protocol || "rdp",
  });
  return {
    baseUrl: `${originBase.replace(/\/$/, "")}/ws/rdp/${encodeURIComponent(props.sessionId)}`,
    query: params.toString(),
  };
}

export function buildRdpWsUrl(props: AirlockRdpCanvasProps): string {
  const { baseUrl, query } = buildRdpTunnelEndpoint(props);
  return `${baseUrl}?${query}`;
}

export function connectGuacamoleSession(options: {
  guac: GuacRuntimeLike;
  props: AirlockRdpCanvasProps;
  container: HTMLElement;
  onStatusChange: (status: RdpConnectionStatus, detail: string) => void;
}): () => void {
  const { guac, props, container, onStatusChange } = options;
  const { baseUrl, query } = buildRdpTunnelEndpoint(props);
  const tunnel = new guac.WebSocketTunnel(baseUrl);
  const client = new guac.Client(tunnel);

  const display = client.getDisplay();
  const displayEl = display.getElement();
  container.replaceChildren(displayEl);

  const mouse = guac.Mouse ? new guac.Mouse(displayEl) : null;
  mouse?.onEach?.(["mousedown", "mouseup", "mousemove"], (event) => {
    display.showCursor?.(true);
    client.sendMouseState(event.state, true);
  });

  const keyboard = guac.Keyboard ? new guac.Keyboard(container) : null;
  if (keyboard) {
    keyboard.onkeydown = (keysym: number) => {
      client.sendKeyEvent(1, keysym);
      return false;
    };
    keyboard.onkeyup = (keysym: number) => {
      client.sendKeyEvent(0, keysym);
    };
  }

  let closedWithError = false;
  tunnel.onerror = (statusObj) => {
    closedWithError = true;
    onStatusChange(
      "offline",
      statusObj?.message || "guacd offline or tunnel rejected by Airlock ACL"
    );
  };
  client.onerror = (statusObj) => {
    closedWithError = true;
    onStatusChange(
      "offline",
      statusObj?.message || "Guacamole protocol error on RDP/VNC session"
    );
  };
  client.onstatechange = (stateCode: number) => {
    if (stateCode === 3) {
      onStatusChange(
        "ready",
        `Connected · ${props.assetId} (${(props.protocol || "rdp").toUpperCase()})`
      );
    } else if (stateCode === 4 || stateCode === 5) {
      onStatusChange(
        closedWithError ? "offline" : "closed",
        closedWithError ? "guacd session disconnected" : "Session closed"
      );
    } else {
      onStatusChange("connecting", `Negotiating ${props.protocol || "rdp"} display channel...`);
    }
  };

  onStatusChange("connecting", "Negotiating ACL-guarded guacd display channel...");
  client.connect(query);

  return () => {
    if (keyboard) {
      keyboard.onkeydown = null;
      keyboard.onkeyup = null;
      keyboard.reset();
    }
    mouse?.reset?.();
    client.disconnect();
    container.replaceChildren();
  };
}

export function AirlockRdpCanvas(props: AirlockRdpCanvasProps) {
  const { t } = useLanguage();
  const displayRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<RdpConnectionStatus>("connecting");
  const [detail, setDetail] = useState<string>("");

  useEffect(() => {
    let active = true;
    let clientDispose: (() => void) | null = null;

    const connect = async () => {
      try {
        const guacMod = await import("guacamole-common-js");
        if (!active || !displayRef.current) return;
        const raw = (guacMod.default || guacMod) as unknown as Partial<GuacRuntimeLike>;
        if (!raw.WebSocketTunnel || !raw.Client) {
          setStatus("offline");
          setDetail("guacamole-common-js runtime unavailable");
          return;
        }
        clientDispose = connectGuacamoleSession({
          guac: raw as GuacRuntimeLike,
          props,
          container: displayRef.current,
          onStatusChange: (nextStatus, nextDetail) => {
            if (!active) return;
            setStatus(nextStatus);
            setDetail(nextDetail);
          },
        });
      } catch (err) {
        if (!active) return;
        setStatus("offline");
        setDetail(err instanceof Error ? err.message : "Failed to initialize Guacamole client");
      }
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

      <div className="relative h-[320px] w-full overflow-hidden rounded-md border border-hairline bg-[#090b10]">
        <div
          ref={displayRef}
          tabIndex={0}
          onClick={() => displayRef.current?.focus()}
          className="flex h-full w-full items-center justify-center outline-none"
        />
        {status !== "ready" && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center">
            <p className="font-mono text-xs text-slate-300">
              guacamole-common-js · {props.assetId} ({props.protocol || "rdp"})
            </p>
            <p className="text-xs text-slate-400">
              {detail || "Negotiating ACL-guarded guacd display channel..."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
