"use client";

/**
 * Privileged access management (PAM) architectural flow diagram built with React Flow
 * on the desktop breakpoint and static HTML figure on narrow screens and print.
 */
import { useEffect, useId, useRef, useState, type ComponentType, type CSSProperties } from "react";
import {
  AppWindow,
  ArrowUp,
  Bot,
  Boxes,
  Briefcase,
  Cpu,
  Database,
  Globe,
  KeyRound,
  Layers,
  Monitor,
  ScreenShare,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  UserRound,
  Users,
} from "lucide-react";
import {
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { useLanguage } from "@/context/LanguageContext";

export type PamIcon =
  | "terminal"
  | "monitor"
  | "screen"
  | "database"
  | "globe"
  | "cluster"
  | "app"
  | "layers"
  | "user"
  | "relay"
  | "controller"
  | "vendor"
  | "agent";

export type PamItem = { id: string; icon?: PamIcon; labelKey?: string };
export type PamText = { label?: string; assetsHead?: string; caption?: string };
const TEXT = { label: "pam_dg_label", assetsHead: "pam_dg_assets_h", caption: "pam_dg_caption" } as const;

const ICONS: Record<PamIcon, ComponentType<{ className?: string; "aria-hidden"?: boolean }>> = {
  terminal: Terminal,
  monitor: Monitor,
  screen: ScreenShare,
  database: Database,
  globe: Globe,
  cluster: Boxes,
  app: AppWindow,
  layers: Layers,
  user: UserRound,
  relay: ShieldAlert,
  controller: Cpu,
  vendor: Briefcase,
  agent: Bot,
};

export const PAM_ASSETS: readonly PamItem[] = [
  { id: "ssh", icon: "terminal" },
  { id: "rdp", icon: "monitor" },
  { id: "vnc", icon: "screen" },
  { id: "db", icon: "database" },
  { id: "web", icon: "globe" },
  { id: "k8s", icon: "cluster" },
  { id: "remoteapp", icon: "app" },
  { id: "virtualapp", icon: "layers" },
];

export const PAM_USERS: readonly PamItem[] = [
  { id: "admin" },
  { id: "dba" },
  { id: "dev" },
  { id: "qa" },
  { id: "other" },
];

export const PAM_MODULES = [
  { id: "authn", Icon: KeyRound },
  { id: "account", Icon: Users },
  { id: "authz", Icon: ShieldCheck },
  { id: "audit", Icon: ScrollText },
] as const;

type T = (k: string) => string;
const assetLabel = (t: T, a: PamItem) => t(a.labelKey ?? `pam_dg_asset_${a.id}`);
const userLabel = (t: T, u: PamItem) => t(u.labelKey ?? `pam_dg_user_${u.id}`);

function ItemIcon({ icon, fallback }: { icon?: PamIcon; fallback: PamIcon }) {
  const I = ICONS[icon ?? fallback];
  return <I className="h-4 w-4 text-dutchOrange" aria-hidden />;
}

function AssetChip({ t, a }: { t: T; a: PamItem }) {
  return (
    <span className="flex h-full flex-col items-center justify-center gap-1.5 rounded-xl border border-hairline bg-surface px-2 py-2.5 text-center transition-colors duration-300 hover:border-dutchOrange/50">
      <ItemIcon icon={a.icon} fallback="monitor" />
      <span className="text-[11px] font-semibold leading-tight text-primary sm:text-[12px]">
        {assetLabel(t, a)}
      </span>
    </span>
  );
}

function ModuleCard({
  t,
  id,
  Icon,
}: {
  t: T;
  id: string;
  Icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}) {
  return (
    <span className="flex h-full flex-col gap-1 rounded-xl border border-hairline bg-surface px-3 py-2.5 transition-colors duration-300 hover:border-dutchOrange/50">
      <Icon className="h-4 w-4 text-dutchOrange" aria-hidden />
      <span className="text-[14px] font-semibold leading-tight text-primary">
        {t(`pam_dg_mod_${id}`)}
      </span>
      <span className="text-[11.5px] leading-snug text-secondary">{t(`pam_dg_mod_${id}_d`)}</span>
    </span>
  );
}

function PlatformHead({ t }: { t: T }) {
  return (
    <span className="block text-center text-[20px] font-semibold tracking-tight text-primary">
      {t("pam_dg_title")}
    </span>
  );
}

function AiBand({ t }: { t: T }) {
  return (
    <span className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-dutchOrange/50 bg-[var(--al-accent-soft)] px-3 py-2 text-[13px] font-semibold text-primary">
      <Sparkles className="h-4 w-4 text-dutchOrange" aria-hidden />
      {t("pam_dg_ai")}
    </span>
  );
}

const eyebrow = "font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-muted";

export function PamStatic({
  assets,
  users,
  showAiBand = true,
  assetsHead = TEXT.assetsHead,
}: {
  assets: readonly PamItem[];
  users: readonly PamItem[];
  showAiBand?: boolean;
  assetsHead?: string;
}) {
  const { t } = useLanguage();
  const id = useId();
  const cols = { "--pam-n": Math.max(users.length, 1) } as CSSProperties;
  const colGrid =
    "sm:grid sm:[grid-template-columns:repeat(var(--pam-n),minmax(0,1fr))] sm:justify-items-center sm:gap-x-5";
  const arrow = <ArrowUp className="h-5 w-5 text-dutchOrange/80" strokeDasharray="3 3" aria-hidden="true" />;
  return (
    <div data-testid="pam-static">
      <section className="rounded-2xl border border-hairline bg-subtle p-4" aria-labelledby={`${id}-assets`}>
        <h3 id={`${id}-assets`} className={`${eyebrow} text-center`}>
          {t(assetsHead)}
        </h3>
        <ul
          className={`mt-3 grid gap-2 ${
            assets.length > 4 ? "grid-cols-2 sm:grid-cols-4 md:grid-cols-8" : "grid-cols-2 sm:grid-cols-4"
          }`}
        >
          {assets.map((a) => (
            <li key={a.id} data-testid={`pam-asset-${a.id}`}>
              <AssetChip t={t} a={a} />
            </li>
          ))}
        </ul>
      </section>
      <div className="flex justify-around py-1.5" aria-hidden="true">
        {arrow}
        {arrow}
        {arrow}
      </div>
      <section
        className="rounded-2xl border border-dutchOrange/60 bg-subtle p-4 ring-1 ring-dutchOrange/20"
        aria-labelledby={`${id}-platform`}
      >
        <h3 id={`${id}-platform`}>
          <PlatformHead t={t} />
        </h3>
        <p className="sr-only">{t("pam_dg_modules_h")}</p>
        <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PAM_MODULES.map((m) => (
            <li key={m.id} data-testid={`pam-module-${m.id}`}>
              <ModuleCard t={t} id={m.id} Icon={m.Icon} />
            </li>
          ))}
        </ul>
        {showAiBand && (
          <div className="mt-2" data-testid="pam-ai">
            <AiBand t={t} />
          </div>
        )}
      </section>
      <section aria-labelledby={`${id}-users`}>
        <h3 id={`${id}-users`} className="sr-only">
          {t("pam_dg_users_h")}
        </h3>
        <ul className={`mt-1 flex flex-wrap justify-center gap-x-5 gap-y-3 ${colGrid}`} style={cols}>
          {users.map((u) => (
            <li
              key={u.id}
              className="flex min-w-[64px] flex-col items-center gap-1"
              data-testid={`pam-user-${u.id}`}
            >
              {arrow}
              <span className="flex h-9 w-9 items-center justify-center rounded-full border border-hairline bg-surface">
                <ItemIcon icon={u.icon} fallback="user" />
              </span>
              <span className="text-[13px] font-medium text-primary">{userLabel(t, u)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export const PAM_W = 960;
const ASSET_Y = 0;
const PLATFORM_Y = 230;
const USER_Y = 560;
export const USER_W = 112;
const EDGE_COLOR = "rgba(224,90,16,0.72)";

export const userFrac = (i: number, n: number) => (i + 0.5) / n;

export function buildPamGraph(
  assets: readonly PamItem[],
  users: readonly PamItem[],
  showAiBand = true,
  assetsHead: string = TEXT.assetsHead
): { nodes: Node[]; edges: Edge[] } {
  const n = Math.max(users.length, 1);
  const nodes: Node[] = [
    {
      id: "assets",
      type: "assets",
      position: { x: 0, y: ASSET_Y },
      data: { assets, head: assetsHead },
      draggable: false,
    },
    {
      id: "platform",
      type: "platform",
      position: { x: 0, y: PLATFORM_Y },
      data: { users: users.length, ai: showAiBand },
      draggable: false,
    },
    ...users.map((u, i) => ({
      id: `u:${u.id}`,
      type: "user",
      position: { x: userFrac(i, n) * PAM_W - USER_W / 2, y: USER_Y },
      data: { item: u },
      draggable: false,
    })),
  ];
  const flowEdge = { stroke: EDGE_COLOR, strokeWidth: 1.5 };
  const marker = { type: MarkerType.ArrowClosed, color: "#E05A10", width: 15, height: 15 };
  const edges: Edge[] = [
    ...(["l", "c", "r"] as const).map((h) => ({
      id: `p-${h}`,
      source: "platform",
      sourceHandle: "top",
      target: "assets",
      targetHandle: h,
      type: "straight",
      className: "tr-flow",
      style: flowEdge,
      markerEnd: marker,
    })),
    ...users.map((u, i) => ({
      id: `u-${u.id}`,
      source: `u:${u.id}`,
      target: "platform",
      targetHandle: `in${i}`,
      type: "straight",
      className: "tr-flow",
      style: flowEdge,
      markerEnd: marker,
    })),
  ];
  return { nodes, edges };
}

const hidden = "!h-1 !w-1 !min-h-0 !min-w-0 !border-0 !bg-transparent";

function AssetsNode({ data }: NodeProps) {
  const { t } = useLanguage();
  const { assets, head } = data as { assets: PamItem[]; head: string };
  return (
    <div className="rounded-2xl border border-hairline bg-subtle px-5 pb-5 pt-4" style={{ width: PAM_W }}>
      <p className={`${eyebrow} text-center`}>{t(head)}</p>
      <div
        className="mt-3 grid gap-2.5"
        style={{ gridTemplateColumns: `repeat(${Math.min(Math.max(assets.length, 1), 8)}, minmax(0, 1fr))` }}
      >
        {assets.map((a) => (
          <AssetChip key={a.id} t={t} a={a} />
        ))}
      </div>
      {([
        ["l", "15%"],
        ["c", "50%"],
        ["r", "85%"],
      ] as const).map(([id, left]) => (
        <Handle key={id} id={id} type="target" position={Position.Bottom} style={{ left }} className={hidden} />
      ))}
    </div>
  );
}

function PlatformNode({ data }: NodeProps) {
  const { t } = useLanguage();
  const n = Math.max((data as { users: number }).users, 1);
  return (
    <div
      className="rounded-2xl border border-dutchOrange/60 bg-subtle px-5 pb-5 pt-4 ring-1 ring-dutchOrange/20 shadow-[0_0_50px_-20px_rgba(224,90,16,0.35)]"
      style={{ width: PAM_W }}
    >
      <Handle id="top" type="source" position={Position.Top} className={hidden} />
      <PlatformHead t={t} />
      <div className="mt-4 grid grid-cols-4 gap-3">
        {PAM_MODULES.map((m) => (
          <ModuleCard key={m.id} t={t} id={m.id} Icon={m.Icon} />
        ))}
      </div>
      {(data as { ai?: boolean }).ai !== false && (
        <div className="mt-3">
          <AiBand t={t} />
        </div>
      )}
      {Array.from({ length: n }, (_, i) => (
        <Handle
          key={i}
          id={`in${i}`}
          type="target"
          position={Position.Bottom}
          style={{ left: `${userFrac(i, n) * 100}%` }}
          className={hidden}
        />
      ))}
    </div>
  );
}

function UserNode({ data }: NodeProps) {
  const { t } = useLanguage();
  const u = (data as { item: PamItem }).item;
  return (
    <div className="flex flex-col items-center gap-1.5" style={{ width: USER_W }}>
      <Handle type="source" position={Position.Top} className={hidden} />
      <span className="flex h-10 w-10 items-center justify-center rounded-full border border-hairline bg-surface">
        <ItemIcon icon={u.icon} fallback="user" />
      </span>
      <span className="text-[13.5px] font-medium text-primary">{userLabel(t, u)}</span>
    </div>
  );
}

const nodeTypes = { assets: AssetsNode, platform: PlatformNode, user: UserNode };

function Graph({
  assets,
  users,
  showAiBand,
  assetsHead,
}: {
  assets: readonly PamItem[];
  users: readonly PamItem[];
  showAiBand: boolean;
  assetsHead: string;
}) {
  const rf = useReactFlow();
  const flowId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const { nodes, edges } = buildPamGraph(assets, users, showAiBand, assetsHead);
  useEffect(() => {
    const el = wrap.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const fit = () => rf.fitView({ padding: 0.03, maxZoom: 1.25, duration: 0 });
    const timer = setTimeout(fit, 60);
    const ro = new ResizeObserver(() => fit());
    ro.observe(el);
    return () => {
      clearTimeout(timer);
      ro.disconnect();
    };
  }, [rf]);
  return (
    <div ref={wrap} className="alf h-full w-full overflow-hidden" data-testid="pam-graph">
      <ReactFlow
        id={flowId}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.03, maxZoom: 1.25 }}
        proOptions={{ hideAttribution: true }}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        panOnDrag={false}
        panOnScroll={false}
        zoomOnScroll={false}
        zoomOnPinch={false}
        zoomOnDoubleClick={false}
        preventScrolling={false}
      />
    </div>
  );
}

const NOSCRIPT_CSS =
  ".pam-graph-box{display:none!important}.pam-static-box{position:static!important;width:auto!important;height:auto!important;margin:0!important;overflow:visible!important;clip:auto!important;white-space:normal!important}";

/**
 * Interactive Eigenia PAM architectural diagram with animated connection flow.
 */
export function PamDiagram({
  assets = PAM_ASSETS,
  users = PAM_USERS,
  showAiBand = true,
  text,
}: {
  assets?: readonly PamItem[];
  users?: readonly PamItem[];
  showAiBand?: boolean;
  text?: PamText;
} = {}) {
  const { t } = useLanguage();
  const keys = { ...TEXT, ...text };
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 1024px)");
    const on = () => setWide(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return (
    <figure
      className="rounded-[1.75rem] border border-hairline bg-surface p-4 shadow-plate shadow-bezel-inset sm:p-6"
      aria-label={t(keys.label)}
      data-testid="pam-diagram"
      data-mode={wide ? "graph" : "static"}
    >
      <noscript>
        <style dangerouslySetInnerHTML={{ __html: NOSCRIPT_CSS }} />
      </noscript>
      <div
        className="pam-graph-box hidden w-full lg:block print:hidden"
        style={{ aspectRatio: `${PAM_W} / 640` }}
        aria-hidden="true"
      >
        {wide && (
          <ReactFlowProvider>
            <Graph
              assets={assets}
              users={users}
              showAiBand={showAiBand}
              assetsHead={keys.assetsHead}
            />
          </ReactFlowProvider>
        )}
      </div>
      <div className="pam-static-box lg:sr-only print:not-sr-only">
        <PamStatic
          assets={assets}
          users={users}
          showAiBand={showAiBand}
          assetsHead={keys.assetsHead}
        />
      </div>
      <figcaption className="mt-5 border-t border-hairline pt-4">
        <p className="text-sm leading-relaxed text-secondary">{t(keys.caption)}</p>
      </figcaption>
    </figure>
  );
}
