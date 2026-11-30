"use client";

import React, { useEffect, useRef, useState } from "react";
import "@xterm/xterm/css/xterm.css";
import {
  Bot,
  Pause,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  Terminal,
  XCircle,
} from "lucide-react";
import { getPolicyVariant } from "@/components/shared/StatusBadges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/context/LanguageContext";
import { askOperatorCopilot, CopilotAdvice, SessionEvent } from "@/lib/api";

interface LiveTerminalProps {
  mode: "live";
  sessionId: string;
  zone: string;
  assetId: string;
  operator?: string;
  tokenId?: string;
  onClose?: () => void;
}

interface ReplayTerminalProps {
  mode: "replay";
  sessionKey: string;
  events: SessionEvent[];
}

export type AirlockTerminalProps = LiveTerminalProps | ReplayTerminalProps;

function buildWebSocketUrl(props: LiveTerminalProps): string {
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
    operator: props.operator || "admin",
  });
  if (props.tokenId) {
    params.set("token_id", props.tokenId);
  }
  return `${originBase.replace(/\/$/, "")}/ws/terminal/${encodeURIComponent(props.sessionId)}?${params.toString()}`;
}

export function AirlockTerminal(props: AirlockTerminalProps) {
  const { t } = useLanguage();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const termRef = useRef<{
    write: (data: string) => void;
    clear: () => void;
    dispose: () => void;
  } | null>(null);

  const [connStatus, setConnStatus] = useState<"connecting" | "open" | "terminated" | "closed">(
    props.mode === "live" ? "connecting" : "open"
  );
  const [lastAction, setLastAction] = useState<string>("OBSERVE");
  const [lastRisk, setLastRisk] = useState<number>(0);
  const [guardPhase, setGuardPhase] = useState<string>("OBSERVE");
  const [guardCountdown, setGuardCountdown] = useState<number>(0);
  const [inputLocked, setInputLocked] = useState<boolean>(false);
  const [guardNotice, setGuardNotice] = useState<string>("");
  const [commandDraft, setCommandDraft] = useState<string>("");

  // Read-only Operator Copilot drawer state
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotQuery, setCopilotQuery] = useState("");
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotAdvice, setCopilotAdvice] = useState<CopilotAdvice | null>(null);

  // Replay state
  const [playing, setPlaying] = useState(props.mode === "replay");
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);
  const [replayIndex, setReplayIndex] = useState(0);

  useEffect(() => {
    let active = true;
    let resizeObserver: ResizeObserver | null = null;
    let localLine = "";

    const init = async () => {
      if (!containerRef.current) return;
      const [{ Terminal: XTerm }, { FitAddon }] = await Promise.all([
        import("@xterm/xterm"),
        import("@xterm/addon-fit"),
      ]);
      if (!active || !containerRef.current) return;

      const term = new XTerm({
        convertEol: true,
        cursorBlink: props.mode === "live",
        fontSize: 12,
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
        theme: {
          background: "#090b10",
          foreground: "#e2e8f0",
          cursor: "#f97316",
          selectionBackground: "#f9731644",
        },
        rows: 16,
      });
      const fitAddon = new FitAddon();
      term.loadAddon(fitAddon);
      term.open(containerRef.current);
      fitAddon.fit();
      termRef.current = term;

      resizeObserver = new ResizeObserver(() => {
        try {
          fitAddon.fit();
        } catch {
          // Ignore resize glitches during unmount
        }
      });
      resizeObserver.observe(containerRef.current);

      if (props.mode === "live") {
        const ws = new WebSocket(buildWebSocketUrl(props));
        wsRef.current = ws;

        ws.onopen = () => {
          if (!active) return;
          setConnStatus("open");
        };
        ws.onmessage = (event) => {
          if (!active) return;
          try {
            const payload = JSON.parse(String(event.data)) as {
              type?: string;
              ansi?: string;
              risk_score?: number;
              action?: string;
              guard_phase?: string;
              countdown_sec?: number;
              input_locked?: boolean;
              reasons?: string[];
            };
            if (payload.ansi) {
              term.write(payload.ansi);
            }
            if (typeof payload.risk_score === "number") {
              setLastRisk(payload.risk_score);
            }
            if (payload.action) {
              setLastAction(payload.action);
            }
            if (payload.guard_phase) {
              setGuardPhase(payload.guard_phase);
            }
            if (typeof payload.countdown_sec === "number") {
              setGuardCountdown(payload.countdown_sec);
            }
            if (typeof payload.input_locked === "boolean") {
              setInputLocked(payload.input_locked);
            }
            if (payload.reasons && payload.reasons.length > 0 && payload.guard_phase && payload.guard_phase !== "OBSERVE") {
              setGuardNotice(payload.reasons[0]);
            } else if (payload.guard_phase === "OBSERVE") {
              setGuardNotice("");
              setInputLocked(false);
            }
            if (payload.type === "terminated") {
              setConnStatus("terminated");
            }
          } catch {
            term.write(String(event.data));
          }
        };
        ws.onerror = () => {
          if (!active) return;
          term.write("\r\n\x1b[31m[WebSocket connection failed or timed out]\x1b[0m\r\n");
          setConnStatus("closed");
        };
        ws.onclose = () => {
          if (!active) return;
          setConnStatus((prev) => (prev === "terminated" ? "terminated" : "closed"));
        };

        term.onData((chunk) => {
          if (ws.readyState !== WebSocket.OPEN) return;
          if (chunk === "\r") {
            const cmd = localLine.trim();
            localLine = "";
            ws.send(JSON.stringify({ type: "command", command: cmd }));
          } else if (chunk === "\u007F") {
            if (localLine.length > 0) {
              localLine = localLine.slice(0, -1);
              term.write("\b \b");
            }
          } else if (chunk >= " ") {
            localLine += chunk;
            term.write(chunk);
          }
        });
      } else {
        term.write(`\x1b[1;36m[Eigenia Cast Replay] ${props.sessionKey}\x1b[0m\r\n`);
      }
    };

    void init();
    return () => {
      active = false;
      resizeObserver?.disconnect();
      wsRef.current?.close();
      wsRef.current = null;
      termRef.current?.dispose();
      termRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.mode, props.mode === "live" ? props.sessionId : props.sessionKey]);

  // Timed event playback in replay mode
  useEffect(() => {
    if (props.mode !== "replay" || !playing) return;
    if (replayIndex >= props.events.length) {
      setPlaying(false);
      return;
    }
    const ev = props.events[replayIndex];
    const timer = window.setTimeout(() => {
      const term = termRef.current;
      if (term) {
        const color =
          ev.sentinel_action === "AUTO_KILL"
            ? "31"
            : ev.sentinel_action === "STEP_UP"
              ? "35"
              : ev.sentinel_action === "WARN"
                ? "33"
                : "32";
        term.write(
          `\r\n\x1b[90m[#${ev.seq_num} ${ev.event_type}]\x1b[0m \x1b[1;${color}m[${ev.sentinel_action} risk=${ev.risk_score}]\x1b[0m $ ${ev.content}\r\n`
        );
        if (ev.output_excerpt) {
          term.write(`${ev.output_excerpt}\r\n`);
        }
      }
      setLastRisk(ev.risk_score);
      setLastAction(ev.sentinel_action);
      setReplayIndex((idx) => idx + 1);
    }, Math.round(700 / speed));

    return () => window.clearTimeout(timer);
  }, [props, playing, replayIndex, speed]);

  const sendDraftCommand = (cmdOverride?: string) => {
    const cmd = (cmdOverride ?? commandDraft).trim();
    if (!cmd || props.mode !== "live") return;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "command", command: cmd }));
      if (!cmdOverride) setCommandDraft("");
    }
  };

  const restartReplay = () => {
    if (props.mode !== "replay") return;
    termRef.current?.clear();
    termRef.current?.write(`\x1b[1;36m[Eigenia Cast Replay] ${props.sessionKey}\x1b[0m\r\n`);
    setReplayIndex(0);
    setPlaying(true);
  };

  const handleCopilotAsk = async () => {
    const q = copilotQuery.trim();
    if (q.length < 3 || copilotLoading) return;
    setCopilotLoading(true);
    try {
      const zone = props.mode === "live" ? props.zone : "eu-prod";
      const res = await askOperatorCopilot(q, zone);
      setCopilotAdvice(res);
    } catch {
      setCopilotAdvice({
        question: q,
        zone: props.mode === "live" ? props.zone : "eu-prod",
        runbook_title: "Offline Fallback Runbook",
        diagnostic_commands: ["systemctl status postgresql", "uptime"],
        guidance: "Verify local operator session authentication before querying PG18 runbooks.",
      });
    } finally {
      setCopilotLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-hairline bg-surface p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Terminal className="size-4 text-accent" />
          <span className="text-xs font-semibold">
            {props.mode === "live"
              ? `${t("liveTerminalTitle")} (${props.sessionId})`
              : `${t("replayTitle")} (${replayIndex}/${props.events.length})`}
          </span>
          {props.mode === "live" && (
            <Badge
              variant={
                connStatus === "terminated"
                  ? "danger"
                  : connStatus === "open"
                    ? "success"
                    : "default"
              }
            >
              {connStatus}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          {(lastAction !== "OBSERVE" || lastRisk >= 40) && (
            <>
              <Badge variant={lastRisk >= 80 ? "danger" : lastRisk >= 50 ? "warning" : "default"}>
                Risk {lastRisk}/100
              </Badge>
              <Badge variant={getPolicyVariant(lastAction)}>{lastAction}</Badge>
            </>
          )}
          <Button
            type="button"
            size="sm"
            variant={copilotOpen ? "default" : "outline"}
            onClick={() => setCopilotOpen((prev) => !prev)}
          >
            <Bot className="size-3.5" data-icon="inline-start" />
            {t("copilotBtn")}
          </Button>
          {props.mode === "live" && props.onClose && (
            <Button type="button" size="sm" variant="outline" onClick={props.onClose}>
              <XCircle className="size-3.5" data-icon="inline-start" />
              Close
            </Button>
          )}
        </div>
      </div>

      {props.mode === "live" &&
        (guardPhase === "DUAL_WARNING" ||
          guardPhase === "GRACEFUL_EXIT_COUNTDOWN" ||
          guardPhase === "STEP_UP_FREEZE") && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dutchOrange/50 bg-subtle px-3 py-2 text-xs">
            <div className="flex items-center gap-2">
              <ShieldAlert className="size-4 shrink-0 text-dutchOrange" />
              <span className="font-semibold text-primary">
                {guardPhase === "STEP_UP_FREEZE"
                  ? "OT Session Frozen (Awaiting Authorizer)"
                  : guardPhase === "GRACEFUL_EXIT_COUNTDOWN"
                    ? `Soft Exit Countdown (${guardCountdown}s)`
                    : "Dual Warning Sent (Operator & Authorizer)"}
              </span>
              {guardNotice && <span className="text-secondary">· {guardNotice}</span>}
            </div>
            {connStatus === "open" && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  wsRef.current?.send(JSON.stringify({ type: "safe_exit", command: "safe_exit" }));
                }}
              >
                Finish &amp; Exit Safely
              </Button>
            )}
          </div>
        )}

      <div className={copilotOpen ? "grid gap-3 md:grid-cols-[1fr_320px]" : "block"}>
        <div
          ref={containerRef}
          className="h-[280px] w-full overflow-hidden rounded-md border border-hairline bg-[#090b10] p-2"
        />
        {copilotOpen && (
          <aside className="flex h-[280px] flex-col gap-2 overflow-y-auto rounded-md border border-hairline bg-canvas p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold">{t("copilotTitle")}</span>
              <Badge variant="info">RAG</Badge>
            </div>
            <form
              className="flex items-center gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                void handleCopilotAsk();
              }}
            >
              <Input
                value={copilotQuery}
                onChange={(e) => setCopilotQuery(e.target.value)}
                placeholder={t("copilotPlaceholder")}
                className="h-8 text-xs"
              />
              <Button type="submit" size="sm" disabled={copilotLoading || copilotQuery.trim().length < 3}>
                {t("copilotAsk")}
              </Button>
            </form>
            {copilotAdvice ? (
              <div className="flex flex-col gap-2 text-xs">
                <p className="font-semibold text-foreground">{copilotAdvice.runbook_title}</p>
                <p className="text-muted-foreground">{copilotAdvice.guidance}</p>
                <div className="flex flex-col gap-1">
                  {copilotAdvice.diagnostic_commands.map((cmd) => (
                    <button
                      key={cmd}
                      type="button"
                      onClick={() => props.mode === "live" && setCommandDraft(cmd)}
                      className="rounded border border-hairline bg-surface px-2 py-1 text-left font-mono text-[11px] hover:border-accent"
                    >
                      {cmd}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{t("copilotEmpty")}</p>
            )}
          </aside>
        )}
      </div>

      {props.mode === "live" ? (
        <div className="flex flex-wrap items-center gap-2">
          <form
            className="flex flex-1 items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              sendDraftCommand();
            }}
          >
            <Input
              value={commandDraft}
              onChange={(e) => setCommandDraft(e.target.value)}
              placeholder={t("terminalPlaceholder")}
              disabled={connStatus !== "open" || inputLocked}
            />
            <Button type="submit" size="sm" disabled={connStatus !== "open" || inputLocked || !commandDraft.trim()}>
              <Send className="size-3.5" data-icon="inline-start" />
              {t("terminalRun")}
            </Button>
          </form>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={connStatus !== "open" || inputLocked}
            onClick={() => sendDraftCommand("whoami")}
          >
            whoami
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setPlaying((p) => !p)}>
              {playing ? (
                <Pause className="size-3.5" data-icon="inline-start" />
              ) : (
                <Play className="size-3.5" data-icon="inline-start" />
              )}
              {playing ? t("replayPause") : t("replayPlay")}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={restartReplay}>
              <RotateCcw className="size-3.5" data-icon="inline-start" />
              {t("replayRestart")}
            </Button>
          </div>
          <div className="flex items-center gap-1">
            {([1, 2, 4] as const).map((factor) => (
              <Button
                key={factor}
                type="button"
                size="sm"
                variant={speed === factor ? "default" : "outline"}
                onClick={() => setSpeed(factor)}
              >
                {factor}x
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
