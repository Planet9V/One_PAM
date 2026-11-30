export interface HealthResponse {
  status: "ok" | "degraded";
  brand: string;
  version: string;
  postgres: {
    healthy: boolean;
    pgvector: boolean;
    ltree: boolean;
    ha_role?: string;
    replication_lag_bytes?: number;
    latency_ms?: number;
    error?: string;
  };
  redis: {
    healthy: boolean;
    latency_ms?: number;
    error?: string;
  };
}

export interface MetaResponse {
  brand: string;
  tagline: string;
  tenant_mode: string;
  organization: string;
  locales: string[];
  auth_enforced?: boolean;
  version: string;
}

export interface TopologyNode {
  id: string;
  position: { x: number; y: number };
  data: {
    label: string;
    kind: string;
    zone: string;
    risk: number;
    protocol?: string;
    auth_mode?: string;
  };
}

export interface TopologyEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  animated: boolean;
  data: {
    standing: boolean;
    requires_mfa: boolean;
    requires_approval: boolean;
  };
}

export interface ChokePoint {
  id: string;
  label: string;
  kind: string;
  zone: string;
  centrality: number;
}

export interface TopologyResponse {
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  summary: {
    node_count: number;
    edge_count: number;
    standing_edges: number;
    jit_edges: number;
  };
  choke_points: ChokePoint[];
  sample_paths: Record<string, string[][]>;
}

export interface SentinelAssessment {
  command: string;
  zone: string;
  risk_score: number;
  severity: "low" | "medium" | "high" | "critical";
  recommended_action: "OBSERVE" | "WARN" | "STEP_UP" | "AUTO_KILL";
  mitre_tactics: string[];
  reasons: string[];
}

export type ColumnId = "identities" | "paths" | "protocols" | "assets" | "sentinel";
export type CardStatus = "active" | "configured" | "onboarding" | "planned";
export type SentinelPolicy = "OBSERVE" | "WARN" | "STEP_UP" | "AUTO_KILL";

export interface BoardCard {
  id: string;
  column: ColumnId;
  title: string;
  subtitle: string;
  zone: string;
  protocol: string;
  auth_mode: string;
  sentinel_policy: SentinelPolicy;
  status: CardStatus;
  tags: string[];
  linked_ids: string[];
  graph_node_id?: string | null;
  notes: string;
}

export interface BoardColumn {
  id: ColumnId;
  title_key: string;
  description_key: string;
  cards: BoardCard[];
}

export interface BoardLink {
  source_card_id: string;
  target_card_id: string;
  label: string;
  protocol: string;
}

export interface BoardBlueprint {
  organization: string;
  editable_mode: "client_draft" | "persisted";
  columns: BoardColumn[];
  links: BoardLink[];
}

export type SearchScope = "all" | "sessions" | "events" | "catalog";

export interface SessionEvent {
  id: string;
  seq_num: number;
  event_type: string;
  occurred_at: string;
  content: string;
  output_excerpt: string;
  risk_score: number;
  mitre_tactic: string;
  sentinel_action: string;
}

export interface SessionSummary {
  id: string;
  session_key: string;
  operator: string;
  identity_source: string;
  asset_name: string;
  asset_zone: string;
  protocol: string;
  account_used: string;
  approval_mode: string;
  started_at: string;
  ended_at: string | null;
  status: string;
  max_risk_score: number;
  sentinel_action: string;
  summary: string;
  recording_uri: string;
  recording_sha256: string;
  embedding_provider: string;
  event_count: number;
}

export interface SessionDetail extends SessionSummary {
  events: SessionEvent[];
}

export interface SearchHit {
  hit_type: "session" | "event" | "catalog";
  id: string;
  session_id?: string | null;
  session_key?: string | null;
  title: string;
  snippet: string;
  zone: string;
  protocol: string;
  risk_score: number;
  sentinel_action: string;
  mitre_tactic: string;
  occurred_at?: string | null;
  vector_score: number;
  lexical_score: number;
  rrf_score?: number;
  combined_score: number;
}

export interface SearchResponse {
  query: string;
  scope: SearchScope;
  provider: string;
  model: string;
  dimensions: number;
  total_hits: number;
  hits: SearchHit[];
}

export interface SearchStatus {
  model: string;
  dimensions: number;
  base_url: string;
  sessions_indexed: number;
  events_indexed: number;
  catalog_docs_indexed: number;
  qwen3_vectors: number;
  fallback_vectors: number;
}

async function fetchWithRetry<T>(url: string, init?: RequestInit, retries = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        ...init,
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(init?.headers || {}),
        },
        cache: "no-store",
      });
      if (response.status === 401 && typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("airlock:unauthorized"));
      }
      if (!response.ok) {
        const err = new Error(`HTTP ${response.status} from ${url}`);
        if (response.status === 401 || response.status === 403 || response.status === 429) {
          throw err;
        }
        throw err;
      }
      return (await response.json()) as T;
    } catch (error) {
      lastError = error;
      console.error(`[onepam-web] API request failed (${attempt}/${retries}) ${url}:`, error);
      const msg = error instanceof Error ? error.message : "";
      if (msg.startsWith("HTTP 401") || msg.startsWith("HTTP 403") || msg.startsWith("HTTP 429")) {
        break;
      }
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 150 * attempt));
      }
    }
  }
  throw lastError;
}

export function fetchHealth(): Promise<HealthResponse> {
  return fetchWithRetry<HealthResponse>("/api/backend/api/health");
}

export function fetchMeta(): Promise<MetaResponse> {
  return fetchWithRetry<MetaResponse>("/api/backend/api/v1/meta");
}

export function fetchTopology(): Promise<TopologyResponse> {
  return fetchWithRetry<TopologyResponse>("/api/backend/api/v1/graph/topology");
}

export function fetchBoardBlueprint(): Promise<BoardBlueprint> {
  return fetchWithRetry<BoardBlueprint>("/api/backend/api/v1/board/blueprint");
}

export function evaluateCommand(command: string, zone: string): Promise<SentinelAssessment> {
  return fetchWithRetry<SentinelAssessment>("/api/backend/api/v1/sentinel/evaluate", {
    method: "POST",
    body: JSON.stringify({ command, zone }),
  });
}

export function fetchSessions(): Promise<SessionSummary[]> {
  return fetchWithRetry<SessionSummary[]>("/api/backend/api/v1/sessions");
}

export function fetchSessionDetail(sessionId: string): Promise<SessionDetail> {
  return fetchWithRetry<SessionDetail>(
    `/api/backend/api/v1/sessions/${encodeURIComponent(sessionId)}`
  );
}

export function searchAirlock(
  query: string,
  scope: SearchScope = "all"
): Promise<SearchResponse> {
  return fetchWithRetry<SearchResponse>("/api/backend/api/v1/search/query", {
    method: "POST",
    body: JSON.stringify({ query, scope, limit: 12 }),
  });
}

export function fetchSearchStatus(): Promise<SearchStatus> {
  return fetchWithRetry<SearchStatus>("/api/backend/api/v1/search/status");
}

export function reindexSearch(): Promise<Record<string, unknown>> {
  return fetchWithRetry<Record<string, unknown>>("/api/backend/api/v1/search/reindex", {
    method: "POST",
  });
}

// --- Phase 1B Identity, Built-in 6-Digit Phone TOTP, Passkeys & Enterprise IdPs ---

export interface AuthProviderConfig {
  id: string;
  name: string;
  kind: "ldap" | "radius" | "oidc" | "saml" | "cas";
  enabled: boolean;
  verify_ssl: boolean;
  endpoint: string;
  failover_endpoint: string;
  client_id: string;
  group_role_map: Record<string, string>;
  mfa_challenge_enabled: boolean;
}

export interface TOTPEnrollOut {
  username: string;
  issuer: string;
  otpauth_uri: string;
  secret_masked: string;
  recovery_codes: string[];
}

export interface AssetTreeNode {
  id: string;
  name: string;
  path: string;
  zone: string;
}

export interface AssetItem {
  id: string;
  node_id: string;
  name: string;
  address: string;
  zone: string;
  gateway: string;
  protocols: string[];
  platform: string;
  criticality: number;
}

export interface AccountItem {
  id: string;
  asset_id: string;
  username: string;
  privileged: boolean;
  auto_rotate_after_use: boolean;
  rotation_pending: boolean;
  vault_backend: string;
}

export type SingleUseMode =
  | "connection_token"
  | "break_glass_rotate"
  | "ephemeral_ssh_ca"
  | "guest_share_link";

export interface SingleUseTokenOut {
  token_id: string;
  one_time_ssh_password: string;
  mode: SingleUseMode;
  username: string;
  asset_id: string;
  account_id: string;
  protocol: string;
  expires_at: number;
  consumed: boolean;
  ephemeral_cert?: Record<string, unknown> | null;
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  zone: string;
  ttl_minutes: number;
  require_dual_approval: boolean;
  break_glass_auto_rotate: boolean;
  chatops_channel: string;
  nodes: Array<{ id: string; type?: string; position: { x: number; y: number }; data: Record<string, unknown> }>;
  edges: Array<{ id: string; source: string; target: string; label?: string }>;
}

export interface JITRequestOut {
  id: string;
  requester: string;
  asset_id: string;
  zone: string;
  workflow_id: string;
  ticket_ref: string;
  reason: string;
  status: "pending" | "approved" | "denied" | "expired" | "revoked";
  approvals_required: number;
  approvers: string[];
  break_glass_auto_rotate: boolean;
  created_at: string;
  expires_at?: number | null;
}

export interface WhatIfDiffOut {
  before_standing_edges: number;
  after_standing_edges: number;
  standing_delta: number;
  before_edge_count: number;
  after_edge_count: number;
}

export interface MCPClientItem {
  client_id: string;
  name: string;
  agent_type: string;
  allowed_zones: string[];
  scopes: string[];
  require_pkce: boolean;
}

export interface AuditChainStatus {
  total_events: number;
  valid: boolean;
  head_hash: string;
}

export interface CopilotAdvice {
  question: string;
  zone: string;
  runbook_title: string;
  diagnostic_commands: string[];
  guidance: string;
}

export function fetchAuthProviders(): Promise<AuthProviderConfig[]> {
  return fetchWithRetry<AuthProviderConfig[]>("/api/backend/api/v1/auth/providers");
}

export function enrollPhoneTotp(username = "admin"): Promise<TOTPEnrollOut> {
  return fetchWithRetry<TOTPEnrollOut>("/api/backend/api/v1/auth/totp/enroll", {
    method: "POST",
    body: JSON.stringify({ username }),
  });
}

export function verifyPhoneTotp(
  username: string,
  code: string
): Promise<{ verified: boolean; username: string; mfa_method: string }> {
  return fetchWithRetry("/api/backend/api/v1/auth/totp/verify", {
    method: "POST",
    body: JSON.stringify({ username, code }),
  });
}

export function fetchAssetTree(): Promise<AssetTreeNode[]> {
  return fetchWithRetry<AssetTreeNode[]>("/api/backend/api/v1/assets/tree");
}

export function fetchAssets(): Promise<AssetItem[]> {
  return fetchWithRetry<AssetItem[]>("/api/backend/api/v1/assets");
}

export function fetchVaultAccounts(): Promise<AccountItem[]> {
  return fetchWithRetry<AccountItem[]>("/api/backend/api/v1/vault/accounts");
}

export function issueSingleUseAccess(payload: {
  username: string;
  asset_id: string;
  account_id: string;
  protocol: string;
  mode: SingleUseMode;
}): Promise<SingleUseTokenOut> {
  return fetchWithRetry<SingleUseTokenOut>("/api/backend/api/v1/single-use/issue", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function consumeSingleUseAccess(token_id: string): Promise<Record<string, unknown>> {
  return fetchWithRetry<Record<string, unknown>>("/api/backend/api/v1/single-use/consume", {
    method: "POST",
    body: JSON.stringify({ token_id }),
  });
}

export function upsertBoardCardApi(card: BoardCard): Promise<BoardBlueprint> {
  return fetchWithRetry<BoardBlueprint>("/api/backend/api/v1/board/cards", {
    method: "POST",
    body: JSON.stringify(card),
  });
}

export function deleteBoardCardApi(cardId: string): Promise<BoardBlueprint> {
  return fetchWithRetry<BoardBlueprint>(
    `/api/backend/api/v1/board/cards/${encodeURIComponent(cardId)}`,
    { method: "DELETE" }
  );
}

export function resetBoardDefaultsApi(): Promise<BoardBlueprint> {
  return fetchWithRetry<BoardBlueprint>("/api/backend/api/v1/board/reset", { method: "POST" });
}

export function simulateWhatIfApi(payload: {
  add_edges?: Array<[string, string, string]>;
  remove_edges?: Array<[string, string]>;
}): Promise<WhatIfDiffOut> {
  return fetchWithRetry<WhatIfDiffOut>("/api/backend/api/v1/graph/what-if", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function convertEdgeToJitApi(source: string, target: string): Promise<Record<string, unknown>> {
  return fetchWithRetry<Record<string, unknown>>("/api/backend/api/v1/graph/convert-jit", {
    method: "POST",
    body: JSON.stringify({ source, target }),
  });
}

export function fetchWorkflows(): Promise<WorkflowDefinition[]> {
  return fetchWithRetry<WorkflowDefinition[]>("/api/backend/api/v1/workflows");
}

export function upsertWorkflowApi(workflow: WorkflowDefinition): Promise<WorkflowDefinition> {
  return fetchWithRetry<WorkflowDefinition>("/api/backend/api/v1/workflows", {
    method: "PUT",
    body: JSON.stringify(workflow),
  });
}

export function fetchJitRequests(): Promise<JITRequestOut[]> {
  return fetchWithRetry<JITRequestOut[]>("/api/backend/api/v1/jit/requests");
}

export function submitJitRequestApi(payload: {
  requester: string;
  asset_id: string;
  zone: string;
  workflow_id: string;
  reason: string;
}): Promise<JITRequestOut> {
  return fetchWithRetry<JITRequestOut>("/api/backend/api/v1/jit/requests", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function decideJitRequestApi(
  requestId: string,
  payload: { approver: string; decision: "approve" | "deny" | "revoke" }
): Promise<JITRequestOut> {
  return fetchWithRetry<JITRequestOut>(
    `/api/backend/api/v1/jit/requests/${encodeURIComponent(requestId)}/decide`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function fetchMcpClients(): Promise<MCPClientItem[]> {
  return fetchWithRetry<MCPClientItem[]>("/api/backend/api/v1/mcp/clients");
}

export function verifyAuditChain(): Promise<AuditChainStatus> {
  return fetchWithRetry<AuditChainStatus>("/api/backend/api/v1/audits/verify");
}

export type ComplianceFramework =
  | "NIS2"
  | "ISO27001"
  | "SOC2"
  | "NERC_CIP"
  | "IEC62443"
  | "AWIA_EPA";

export function exportComplianceBundle(
  framework: ComplianceFramework
): Promise<Record<string, unknown>> {
  return fetchWithRetry<Record<string, unknown>>(
    `/api/backend/api/v1/audits/export?framework=${framework}`
  );
}

export function askOperatorCopilot(question: string, zone: string): Promise<CopilotAdvice> {
  return fetchWithRetry<CopilotAdvice>("/api/backend/api/v1/sentinel/copilot", {
    method: "POST",
    body: JSON.stringify({ question, zone }),
  });
}

export interface AuthPrincipal {
  username: string;
  role: string;
  zones: string[];
  mfa_verified: boolean;
  authenticated: boolean;
}

export interface LoginResponse {
  status: string;
  access_token: string;
  token_type: string;
  username: string;
  role: string;
  mfa_required: boolean;
}

export function fetchMe(): Promise<AuthPrincipal> {
  return fetchWithRetry<AuthPrincipal>("/api/backend/api/v1/auth/me", undefined, 1);
}

export function loginLocal(
  username: string,
  password: string,
  totpCode?: string
): Promise<LoginResponse> {
  return fetchWithRetry<LoginResponse>(
    "/api/backend/api/v1/auth/login",
    {
      method: "POST",
      body: JSON.stringify({
        username,
        password,
        totp_code: totpCode && totpCode.trim() ? totpCode.trim() : null,
      }),
    },
    1
  );
}

export function logoutAirlock(): Promise<{ status: string }> {
  return fetchWithRetry<{ status: string }>(
    "/api/backend/api/v1/auth/logout",
    { method: "POST" },
    1
  );
}

export interface RotationJobOut {
  job_id: string;
  account_id: string;
  asset_id: string;
  status: string;
  attempts: number;
  last_error: string;
  created_at: string;
  completed_at: string | null;
}

export function fetchRotationJobs(): Promise<RotationJobOut[]> {
  return fetchWithRetry<RotationJobOut[]>("/api/backend/api/v1/vault/rotations");
}

export function drainRotationJobs(): Promise<RotationJobOut[]> {
  return fetchWithRetry<RotationJobOut[]>("/api/backend/api/v1/vault/rotations/drain", {
    method: "POST",
  });
}

export interface ClientBlueprintBundle {
  schema_version: string;
  organization: string;
  exported_at: string;
  board: BoardBlueprint;
  workflows: WorkflowDefinition[];
  assets: AssetItem[];
  runbooks: Array<Record<string, unknown>>;
}

export function exportClientBlueprint(): Promise<ClientBlueprintBundle> {
  return fetchWithRetry<ClientBlueprintBundle>("/api/backend/api/v1/blueprint/export");
}

export function importClientBlueprint(
  bundle: ClientBlueprintBundle
): Promise<ClientBlueprintBundle> {
  return fetchWithRetry<ClientBlueprintBundle>("/api/backend/api/v1/blueprint/import", {
    method: "POST",
    body: JSON.stringify(bundle),
  });
}

export interface PolicyBundlesResponse {
  asset_permissions: Array<{
    id: string;
    subject: string;
    ltree_prefix: string;
    asset_id: string;
    actions: string[];
    enabled: boolean;
  }>;
  login_acls: Array<{
    id: string;
    name: string;
    zone: string;
    allow_cidrs: string[];
    deny_cidrs: string[];
    utc_hour_start: number;
    utc_hour_end: number;
    enabled: boolean;
  }>;
  access_acls: Array<{
    id: string;
    name: string;
    zone: string;
    require_ticket: boolean;
    require_step_up_mfa: boolean;
    require_dual_approval: boolean;
    auto_rotate_after_close: boolean;
    enabled: boolean;
  }>;
  command_acls: Array<{
    id: string;
    name: string;
    zone: string;
    pattern: string;
    decision: "allow" | "deny" | "require_approval";
    priority: number;
    enabled: boolean;
  }>;
  clipboard_acls: Array<{
    id: string;
    name: string;
    zone: string;
    allow_copy: boolean;
    allow_paste: boolean;
    max_chars: number;
    enabled: boolean;
  }>;
  file_acls: Array<{
    id: string;
    name: string;
    zone: string;
    allow_upload: boolean;
    allow_download: boolean;
    max_file_mb: number;
    enabled: boolean;
  }>;
}

export function fetchAllPolicies(): Promise<PolicyBundlesResponse> {
  return fetchWithRetry<PolicyBundlesResponse>("/api/backend/api/v1/policies");
}

export function upsertCommandAcl(payload: {
  id: string;
  name: string;
  zone: string;
  pattern: string;
  decision: "allow" | "deny" | "require_approval";
  priority?: number;
  enabled?: boolean;
}): Promise<Record<string, unknown>> {
  return fetchWithRetry("/api/backend/api/v1/policies/command-acls", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function upsertLoginAcl(payload: {
  id: string;
  name: string;
  zone: string;
  allow_cidrs: string[];
  deny_cidrs: string[];
  utc_hour_start: number;
  utc_hour_end: number;
  enabled?: boolean;
}): Promise<Record<string, unknown>> {
  return fetchWithRetry("/api/backend/api/v1/policies/login-acls", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function upsertClipboardAcl(payload: {
  id: string;
  name: string;
  zone: string;
  allow_copy: boolean;
  allow_paste: boolean;
  max_chars: number;
  enabled?: boolean;
}): Promise<Record<string, unknown>> {
  return fetchWithRetry("/api/backend/api/v1/policies/clipboard-acls", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export interface GuestShareStatus {
  share_id: string;
  session_id: string;
  host_username: string;
  vendor_email: string;
  verification_code?: string;
  expires_at: number;
  consumed: boolean;
  revoked: boolean;
}

export function createGuestShare(payload: {
  session_id: string;
  host_username?: string;
  vendor_email: string;
  ttl_seconds?: number;
}): Promise<GuestShareStatus> {
  return fetchWithRetry<GuestShareStatus>("/api/backend/api/v1/single-use/shares", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchGuestShare(shareId: string): Promise<GuestShareStatus> {
  return fetchWithRetry<GuestShareStatus>(
    `/api/backend/api/v1/single-use/shares/${encodeURIComponent(shareId)}`
  );
}

export function joinGuestShare(payload: {
  share_id: string;
  verification_code: string;
}): Promise<GuestShareStatus> {
  return fetchWithRetry<GuestShareStatus>("/api/backend/api/v1/single-use/shares/join", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// --- v2.0.0 Sector Packs, Native OT Gateways, Historian SQL, CDT Provenance & HA ---

export interface SectorPackSummary {
  id: string;
  name: string;
  sector: string;
  description: string;
  asset_count: number;
  rule_count: number;
}

export interface SectorPacksListResponse {
  active_pack_id: string;
  packs: SectorPackSummary[];
}

export interface SectorRuleSpec {
  name: string;
  pattern: string;
  base_score: number;
  mitre: string;
  reason: string;
}

export interface SectorComplianceControl {
  framework: string;
  control_id: string;
  title: string;
  evidence_source: string;
}

export interface SectorProtocolGap {
  subsystem: string;
  oem_examples: string;
  protocols: string[];
  support_level: "supported" | "partial" | "gateway_bridged";
  notes: string;
}

export interface SectorPack {
  id: string;
  name: string;
  sector: string;
  description: string;
  nodes: Array<{ id: string; name: string; path: string; zone: string }>;
  assets: Array<AssetItem & { read_only?: boolean; http_url?: string; serial_host?: string; serial_port?: number }>;
  high_risk_zones: string[];
  safe_mode_zones: string[];
  approval_zone_prefixes: string[];
  extra_rules: SectorRuleSpec[];
  compliance_controls: SectorComplianceControl[];
  protocol_gaps: SectorProtocolGap[];
}

export function fetchSectorPacks(): Promise<SectorPacksListResponse> {
  return fetchWithRetry<SectorPacksListResponse>("/api/backend/api/v1/packs");
}

export function fetchActiveSectorPack(): Promise<SectorPack> {
  return fetchWithRetry<SectorPack>("/api/backend/api/v1/packs/active");
}

export function activateSectorPack(packId: string): Promise<SectorPack> {
  return fetchWithRetry<SectorPack>("/api/backend/api/v1/packs/activate", {
    method: "POST",
    body: JSON.stringify({ pack_id: packId }),
  });
}

export interface GatewayStatusResponse {
  koko_retired: boolean;
  license_posture: string;
  active_sector_pack: string;
  gateways: {
    native_ssh_sftp: {
      engine: string;
      enabled: boolean;
      running: boolean;
      port: number;
      sftp_sha256_quarantine: boolean;
    };
    serial_telnet_rfc2217: {
      engine: string;
      websocket_path: string;
      ot_soft_exit: boolean;
    };
    rdp_vnc: {
      engine: string;
      host: string;
      port: number;
    };
    https_ot_proxy: {
      engine: string;
      path: string;
      ssrf_guard: boolean;
      read_only_sis_enforced: boolean;
    };
  };
}

export function fetchGatewayStatus(): Promise<GatewayStatusResponse> {
  return fetchWithRetry<GatewayStatusResponse>("/api/backend/api/v1/gateways/status");
}

export interface HistorianQueryOut {
  asset_id: string;
  mode: string;
  query_sha256: string;
  columns: string[];
  rows: Array<Record<string, unknown>>;
  row_count: number;
  masked_columns: string[];
}

export function queryHistorianSql(
  assetId: string,
  sql: string,
  maxRows = 100
): Promise<HistorianQueryOut> {
  return fetchWithRetry<HistorianQueryOut>(
    `/api/backend/api/v1/proxy/historian/${encodeURIComponent(assetId)}/query`,
    {
      method: "POST",
      body: JSON.stringify({ sql, max_rows: maxRows }),
    }
  );
}

export interface HaStatusResponse {
  architecture: string;
  ha_role: string;
  postgres_healthy: boolean;
  replication_lag_bytes: number;
  target_rto_seconds: number;
  dual_writer_protection: string;
}

export function fetchHaStatus(): Promise<HaStatusResponse> {
  return fetchWithRetry<HaStatusResponse>("/api/backend/api/v1/ha/status");
}

export interface CdtPublicKeyResponse {
  enabled: boolean;
  algorithm: string;
  schema?: string;
  public_key_pem: string;
}

export interface CdtFlushResponse {
  flushed: boolean;
  batches_sent?: number;
  event_count?: number;
  batch?: {
    schema?: string;
    merkle_root?: string;
    event_count?: number;
    signature_b64?: string;
  } | null;
}

export function fetchCdtPublicKey(): Promise<CdtPublicKeyResponse> {
  return fetchWithRetry<CdtPublicKeyResponse>("/api/backend/api/v1/audits/cdt-public-key");
}

export function flushCdtProvenance(): Promise<CdtFlushResponse> {
  return fetchWithRetry<CdtFlushResponse>("/api/backend/api/v1/audits/cdt-flush", {
    method: "POST",
  });
}

export function buildOtPortalProxyUrl(assetId: string, subpath = ""): string {
  const cleanSubpath = subpath.replace(/^\/+/, "");
  return cleanSubpath
    ? `/api/backend/api/v1/proxy/ot/${encodeURIComponent(assetId)}/${cleanSubpath}`
    : `/api/backend/api/v1/proxy/ot/${encodeURIComponent(assetId)}/`;
}

export function buildSerialWsUrl(sessionId: string, assetId: string, zone: string): string {
  const proto = typeof window !== "undefined" && window.location.protocol === "https:" ? "wss" : "ws";
  const host = typeof window !== "undefined" ? window.location.host : "localhost:4600";
  const qs = new URLSearchParams({ asset_id: assetId, zone }).toString();
  return `${proto}://${host}/ws/serial/${encodeURIComponent(sessionId)}?${qs}`;
}
