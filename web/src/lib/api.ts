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

export interface WorkstationCanvasMeta {
  background_preset: string;
  background_custom_data_url: string;
  glass_alpha: number;
  glass_blur_px: number;
  wireframe_enabled: boolean;
  parallax_enabled: boolean;
}

export interface MetaResponse {
  brand: string;
  tagline: string;
  tenant_mode: string;
  organization: string;
  locales: string[];
  auth_enforced?: boolean;
  production_mode?: boolean;
  demo_sandbox?: boolean;
  version: string;
  workstation?: WorkstationCanvasMeta;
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
        let detail = "";
        if (typeof response.json === "function") {
          try {
            const errBody = (await response.json()) as { detail?: unknown };
            if (errBody && typeof errBody.detail === "string" && errBody.detail.trim()) {
              detail = `: ${errBody.detail}`;
            }
          } catch {
            // Ignore non-JSON error bodies.
          }
        }
        const err = new Error(`HTTP ${response.status} from ${url}${detail}`);
        if (response.status >= 400 && response.status < 500) {
          throw err;
        }
        throw err;
      }
      return (await response.json()) as T;
    } catch (error) {
      lastError = error;
      const msg = error instanceof Error ? error.message : "";
      const isExpectedUnauthProbe = url.endsWith("/api/v1/auth/me") && /^HTTP 401\b/.test(msg);
      if (!isExpectedUnauthProbe) {
        console.error(`[airlock-web] API request failed (${attempt}/${retries}) ${url}:`, error);
      }
      if (/^HTTP 4\d\d\b/.test(msg)) {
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
  idp_x509_cert_pem?: string;
  token_endpoint?: string;
  jwks_uri?: string;
  issuer?: string;
  radius_shared_secret?: string;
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
  read_only?: boolean;
  http_url?: string;
  serial_host?: string;
  serial_port?: number;
  historian_engine?: string;
  historian_dsn_ref?: string;
  ssh_host_key_fingerprint?: string;
  rotation_protocol?: string;
  rotation_meta?: Record<string, unknown>;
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
  require_ticket?: boolean;
  require_mfa_step_up?: boolean;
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
  vendor_email?: string;
  vendor_phone?: string;
  ttl_minutes?: number | null;
  issued_share_id?: string;
  issued_verification_code?: string;
  target_assets?: Array<{
    asset_id: string;
    asset_name?: string;
    zone?: string;
    protocol?: string;
    access_mode?: string;
    share_id?: string;
    verification_code?: string;
  }>;
  current_stage_index?: number;
  stage_approvals?: Array<{
    stage_index: number;
    node_id?: string;
    label?: string;
    approval_groups?: string[];
    quorum?: number;
    approvers?: string[];
    escalated?: boolean;
    escalation_group?: string;
    completed_at?: string | null;
  }>;
  provisioning_status?: "not_started" | "passed" | "blocked";
  provisioning_report?: Record<string, unknown> | null;
  delivery_receipts?: Array<{
    channel: string;
    recipient: string;
    status: string;
    summary: string;
    preview: string;
    sent_at: string;
  }>;
  closeout_report?: Record<string, unknown> | null;
  step_events?: Array<{
    node_id?: string;
    category?: string;
    status?: string;
    summary?: string;
    actor?: string;
    timestamp?: string;
  }>;
  escalated_at?: string | null;
}

export interface WorkflowValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  compiled_spec?: Record<string, unknown> | null;
}

export interface NodeRunStateOut {
  node_id: string;
  category: string;
  status:
    | "pending"
    | "waiting"
    | "active"
    | "completed"
    | "escalated"
    | "blocked"
    | "denied"
    | "skipped";
  badge: string;
  detail: string;
  timestamp?: string | null;
  metrics?: Record<string, unknown>;
  available_actions?: string[];
}

export interface WorkflowRunStateOut {
  workflow_id: string;
  request: JITRequestOut;
  compiled_spec: Record<string, unknown>;
  node_states: Record<string, NodeRunStateOut>;
  active_sessions: Array<{
    session_id: string;
    asset_id: string;
    asset_name: string;
    operator: string;
    phase: string;
    remaining_seconds: number;
    read_only: boolean;
    sentinel_mode?: string;
    latest_activity?: Array<{ summary?: string; ts?: string; severity?: string }>;
  }>;
  delivery_receipts: Array<{
    channel: string;
    recipient: string;
    status: string;
    summary: string;
    preview: string;
    sent_at: string;
  }>;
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
  ticket_ref?: string;
  reason: string;
  vendor_email?: string;
  vendor_phone?: string;
  ttl_minutes?: number;
  asset_ids?: string[];
  delivery_channels?: string[];
}): Promise<JITRequestOut> {
  return fetchWithRetry<JITRequestOut>("/api/backend/api/v1/jit/requests", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function validateWorkflowApi(
  payload: WorkflowDefinition
): Promise<WorkflowValidationResult> {
  return fetchWithRetry<WorkflowValidationResult>("/api/backend/api/v1/workflows/validate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchWorkflowRunStateApi(
  workflowId: string,
  requestId: string
): Promise<WorkflowRunStateOut> {
  return fetchWithRetry<WorkflowRunStateOut>(
    `/api/backend/api/v1/workflows/${encodeURIComponent(workflowId)}/runs/${encodeURIComponent(requestId)}`
  );
}

export function retryWorkflowProvisioningApi(requestId: string): Promise<JITRequestOut> {
  return fetchWithRetry<JITRequestOut>(
    `/api/backend/api/v1/workflows/runs/${encodeURIComponent(requestId)}/retry-provisioning`,
    { method: "POST" }
  );
}

export function closeoutWorkflowRunApi(
  requestId: string,
  summary = "Maintenance access closed cleanly"
): Promise<JITRequestOut> {
  return fetchWithRetry<JITRequestOut>(
    `/api/backend/api/v1/workflows/runs/${encodeURIComponent(requestId)}/closeout`,
    {
      method: "POST",
      body: JSON.stringify({ summary }),
    }
  );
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
  permissions?: string[];
  /** Set while the account still uses its default password (bootstrap admin). */
  password_change_required?: boolean;
}

export interface LoginResponse {
  status: string;
  access_token: string;
  token_type: string;
  username: string;
  role: string;
  mfa_required: boolean;
  password_change_required?: boolean;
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
    max_bytes: number;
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

export type PolicySummary = PolicyBundlesResponse;
export type WorkflowSummary = WorkflowDefinition;

export function upsertClipboardAcl(payload: {
  id: string;
  name: string;
  zone: string;
  allow_copy: boolean;
  allow_paste: boolean;
  max_bytes: number;
  enabled?: boolean;
}): Promise<Record<string, unknown>> {
  return fetchWithRetry("/api/backend/api/v1/policies/clipboard-acls", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function upsertAssetPermission(payload: {
  id: string;
  subject: string;
  ltree_prefix: string;
  asset_id: string;
  actions: string[];
  enabled?: boolean;
}): Promise<Record<string, unknown>> {
  return fetchWithRetry("/api/backend/api/v1/policies/asset-permissions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function upsertAccessAcl(payload: {
  id: string;
  name: string;
  zone: string;
  require_ticket: boolean;
  require_step_up_mfa: boolean;
  require_dual_approval: boolean;
  auto_rotate_after_close: boolean;
  enabled?: boolean;
}): Promise<Record<string, unknown>> {
  return fetchWithRetry("/api/backend/api/v1/policies/access-acls", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function upsertFileAcl(payload: {
  id: string;
  name: string;
  zone: string;
  allow_upload: boolean;
  allow_download: boolean;
  max_file_mb: number;
  enabled?: boolean;
}): Promise<Record<string, unknown>> {
  return fetchWithRetry("/api/backend/api/v1/policies/file-acls", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export type PolicyAclKind =
  | "asset-permissions"
  | "login-acls"
  | "access-acls"
  | "command-acls"
  | "clipboard-acls"
  | "file-acls";

export function deletePolicyAcl(
  kind: PolicyAclKind,
  aclId: string
): Promise<{ deleted: boolean; kind?: string; id?: string }> {
  return fetchWithRetry<{ deleted: boolean; kind?: string; id?: string }>(
    `/api/backend/api/v1/policies/${encodeURIComponent(kind)}/${encodeURIComponent(aclId)}`,
    { method: "DELETE" }
  );
}

export interface GuestShareStatus {
  share_id: string;
  session_id: string;
  asset_name?: string;
  zone?: string;
  host_username: string;
  vendor_email: string;
  ticket_ref?: string;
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
  ticket_ref?: string;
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

export function buildAirlockWsUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const configured = process.env.NEXT_PUBLIC_API_WS_URL?.trim();
  if (configured) {
    return `${configured.replace(/\/$/, "")}${normalizedPath}`;
  }
  if (typeof window !== "undefined") {
    const isTls =
      window.location.protocol === "https:" || window.location.port === "8443";
    const apiPort = window.location.port === "4610" ? "8610" : "8600";
    const base = isTls
      ? `wss://${window.location.host}`
      : `ws://${window.location.hostname}:${apiPort}`;
    return `${base}${normalizedPath}`;
  }
  return `ws://localhost:8600${normalizedPath}`;
}

export function buildSerialWsUrl(sessionId: string, assetId: string, zone: string): string {
  const qs = new URLSearchParams({ asset_id: assetId, zone }).toString();
  return buildAirlockWsUrl(`/ws/serial/${encodeURIComponent(sessionId)}?${qs}`);
}

// --- v2.2.0 Setup Wizard, Admin Console, RBAC Lifecycle, Live Guards & Audits ---

export interface SetupStatusResponse {
  setup_complete: boolean;
  seeded_users: number;
  /** Only present before setup completes: the env bootstrap admin username. */
  bootstrap_admin_username?: string;
  checks: {
    postgres: boolean;
    redis: boolean;
    master_key: boolean;
    embedder: boolean;
    openbao: boolean;
  };
}

export interface SetupInitializePayload {
  /** Defaults to the env bootstrap admin (AIRLOCK_BOOTSTRAP_ADMIN_USERNAME). */
  admin_username?: string;
  /** Omit to keep the existing bootstrap admin password (headless install). */
  admin_password?: string;
  organization_name: string;
  public_url: string;
  sector_pack?: string;
  enroll_totp?: boolean;
}

export interface SetupInitializeResponse {
  setup_complete: boolean;
  admin_username?: string;
  organization_name?: string;
  public_url?: string;
  sector_pack?: string;
  totp?: TOTPEnrollOut | null;
  totp_enrollment?: TOTPEnrollOut | null;
}

export function setupStatus(): Promise<SetupStatusResponse> {
  return fetchWithRetry<SetupStatusResponse>("/api/backend/api/v1/setup/status", undefined, 1);
}

export function initializeSetup(
  payload: SetupInitializePayload,
  bootstrapToken: string
): Promise<SetupInitializeResponse> {
  return fetchWithRetry<SetupInitializeResponse>(
    "/api/backend/api/v1/setup/initialize",
    {
      method: "POST",
      headers: {
        "X-Airlock-Bootstrap-Token": bootstrapToken,
      },
      body: JSON.stringify(payload),
    },
    1
  );
}

export interface AdminSettingsResponse {
  categories: Record<string, Record<string, unknown>>;
  masked_secrets: string[];
}

export interface AdminSettingsUpdateResponse {
  updated: string[];
  hot_reloaded: string[];
}

export interface CaCertItem {
  id: string;
  name: string;
  pem_bundle?: string;
  sha256: string;
  enabled: boolean;
  created_at: string;
}

export interface AdminDiagnosticsResponse {
  version: string;
  sbom_components: number;
  sbom_violations: number;
  ssh_host_fingerprint: string;
  ssh_ca_public_key: string;
  telemetry_queue_depth: number;
  active_sessions: number;
  storage_policy?: string;
  ai?: {
    llm_provider: string;
    llm_model: string;
    embed_provider: string;
    embed_model: string;
  };
  ha: Record<string, unknown>;
}

export interface AiProviderPreset {
  id: string;
  label: string;
  kind: "llm" | "embed";
  deployment: "local" | "cloud" | "custom" | "offline";
  default_base_url: string;
  default_model: string;
  sample_models: string[];
  requires_api_key: boolean;
  wire_protocol: string;
  default_api_version?: string;
  default_query_instruct?: string;
  notes: string;
}

export interface AiPresetsResponse {
  llm: AiProviderPreset[];
  embed: AiProviderPreset[];
}

export interface AiProviderProbePayload {
  kind: "llm" | "embed";
  provider?: string;
  base_url?: string;
  model?: string;
  api_key?: string;
  api_version?: string;
  extra_headers?: string;
  site_url?: string;
  app_name?: string;
  timeout_seconds?: number;
  query_instruct?: string;
}

export interface AiTestResponse {
  ok: boolean;
  provider: string;
  model: string;
  base_url: string;
  latency_ms: number;
  detail: string;
  vector_dimensions?: number;
  raw_dimensions?: number;
}

export interface AiModelsResponse {
  ok: boolean;
  kind: "llm" | "embed";
  provider: string;
  models: string[];
}

export function fetchAiPresets(): Promise<AiPresetsResponse> {
  return fetchWithRetry<AiPresetsResponse>("/api/backend/api/v1/admin/ai/presets");
}

export function testAiProvider(payload: AiProviderProbePayload): Promise<AiTestResponse> {
  return fetchWithRetry<AiTestResponse>("/api/backend/api/v1/admin/ai/test", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function discoverAiModels(payload: AiProviderProbePayload): Promise<AiModelsResponse> {
  return fetchWithRetry<AiModelsResponse>("/api/backend/api/v1/admin/ai/models", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchAdminSettings(): Promise<AdminSettingsResponse> {
  return fetchWithRetry<AdminSettingsResponse>("/api/backend/api/v1/admin/settings");
}

export function updateAdminSettings(
  settings: Record<string, unknown>
): Promise<AdminSettingsUpdateResponse> {
  return fetchWithRetry<AdminSettingsUpdateResponse>("/api/backend/api/v1/admin/settings", {
    method: "PUT",
    body: JSON.stringify({ settings }),
  });
}

export interface WorkstationBgGeneratePayload {
  prompt: string;
  style?:
    | "sapphire_hardware"
    | "obsidian_substation"
    | "alabaster_lab"
    | "orthographic_blueprint"
    | "custom";
  theme?: "dark" | "light";
  provider?: string;
  base_url?: string;
  model?: string;
  api_key?: string;
  save_as_active?: boolean;
}

export interface WorkstationBgGenerateResponse {
  ok: boolean;
  provider_used: string;
  model: string;
  style: string;
  data_url: string;
  saved: boolean;
}

export function generateWorkstationBackground(
  payload: WorkstationBgGeneratePayload
): Promise<WorkstationBgGenerateResponse> {
  return fetchWithRetry<WorkstationBgGenerateResponse>(
    "/api/backend/api/v1/admin/workstation/generate-background",
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export interface AssetReachabilityItem {
  asset_id: string;
  reachable: boolean;
  latency_ms: number | null;
  resolved_host: string;
  resolved_port: number;
  primary_kind: "hmi" | "rdp" | "ssh" | "serial" | "sql" | "ot_l7";
  supported_kinds: Array<"hmi" | "rdp" | "ssh" | "serial" | "sql" | "ot_l7">;
  protocol_label: string;
  gateway_route: string;
  status_detail: string;
}

export function fetchAssetsReachability(): Promise<Record<string, AssetReachabilityItem>> {
  return fetchWithRetry<Record<string, AssetReachabilityItem>>(
    "/api/backend/api/v1/assets/reachability"
  );
}

export interface OTLiveProbePayload {
  asset_id: string;
  action?: "read_registers" | "read_coils" | "test_write_block" | "dnp3_poll";
  start_addr?: number;
  count?: number;
}

export interface OTLiveProbeResponse {
  ok: boolean;
  allowed: boolean;
  protocol: string;
  host: string;
  port: number;
  operation: string;
  function_code: string;
  tx_hex: string;
  rx_hex: string;
  verdict_reason: string;
  registers: number[];
  coils: boolean[];
  decoded: Record<string, unknown>;
  latency_ms: number;
}

export function runOtL7LiveProbe(payload: OTLiveProbePayload): Promise<OTLiveProbeResponse> {
  return fetchWithRetry<OTLiveProbeResponse>("/api/backend/api/v1/gateways/ot-l7/live-probe", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export interface DemoAccessWindowResponse {
  granted: boolean;
  asset_id: string;
  zone: string;
  grant_id: string;
  access_token: string;
  ttl_seconds: number;
}

export function authorizeDemoAssetWindow(assetId: string): Promise<DemoAccessWindowResponse> {
  return fetchWithRetry<DemoAccessWindowResponse>(
    `/api/backend/api/v1/assets/${encodeURIComponent(assetId)}/demo-window`,
    { method: "POST" },
    1
  );
}

export function fetchCaCerts(): Promise<CaCertItem[]> {
  return fetchWithRetry<CaCertItem[]>("/api/backend/api/v1/admin/ca-certs");
}

export function uploadCaCert(payload: {
  id?: string;
  name: string;
  pem_bundle: string;
  enabled?: boolean;
}): Promise<CaCertItem> {
  return fetchWithRetry<CaCertItem>("/api/backend/api/v1/admin/ca-certs", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteCaCert(certId: string): Promise<{ deleted: boolean; id?: string }> {
  return fetchWithRetry<{ deleted: boolean; id?: string }>(
    `/api/backend/api/v1/admin/ca-certs/${encodeURIComponent(certId)}`,
    { method: "DELETE" }
  );
}

export function fetchAdminDiagnostics(): Promise<AdminDiagnosticsResponse> {
  return fetchWithRetry<AdminDiagnosticsResponse>("/api/backend/api/v1/admin/diagnostics");
}

export function rotateSshHostKey(): Promise<{ ssh_host_fingerprint: string; rotated?: boolean }> {
  return fetchWithRetry<{ ssh_host_fingerprint: string; rotated?: boolean }>(
    "/api/backend/api/v1/admin/ssh-host-keys/rotate",
    { method: "POST" }
  );
}

export function rotateSshCa(): Promise<{ ssh_ca_public_key: string; rotated?: boolean }> {
  return fetchWithRetry<{ ssh_ca_public_key: string; rotated?: boolean }>(
    "/api/backend/api/v1/admin/ssh-ca/rotate",
    { method: "POST" }
  );
}

export interface UserItem {
  id?: string;
  username: string;
  display_name?: string;
  role: string;
  zones: string[];
  totp_enabled: boolean;
  email?: string;
  persona?: string;
  created_at?: string;
  updated_at?: string;
}

export interface UserCreatePayload {
  username: string;
  display_name?: string;
  password: string;
  role: string;
  zones: string[];
  email?: string;
  persona?: string;
}

export interface UserUpdatePayload {
  display_name?: string;
  role?: string;
  zones?: string[];
  password?: string;
  email?: string;
  persona?: string;
}

export interface PasskeyItem {
  id: string;
  username: string;
  credential_id: string;
  device_label: string;
  sign_count: number;
  created_at: string;
}

export function fetchUsers(): Promise<UserItem[]> {
  return fetchWithRetry<UserItem[]>("/api/backend/api/v1/auth/users");
}

export function createUser(payload: UserCreatePayload): Promise<UserItem> {
  return fetchWithRetry<UserItem>("/api/backend/api/v1/auth/users", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateUser(username: string, payload: UserUpdatePayload): Promise<UserItem> {
  return fetchWithRetry<UserItem>(
    `/api/backend/api/v1/auth/users/${encodeURIComponent(username)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export function deleteUser(username: string): Promise<{ deleted: boolean; username?: string }> {
  return fetchWithRetry<{ deleted: boolean; username?: string }>(
    `/api/backend/api/v1/auth/users/${encodeURIComponent(username)}`,
    { method: "DELETE" }
  );
}

export function resetUserMfa(username: string): Promise<{ reset: boolean; username?: string }> {
  return fetchWithRetry<{ reset: boolean; username?: string }>(
    `/api/backend/api/v1/auth/users/${encodeURIComponent(username)}/reset-mfa`,
    { method: "POST" }
  );
}

export function changeMyPassword(payload: {
  current_password: string;
  new_password: string;
}): Promise<{ changed: boolean; status?: string }> {
  return fetchWithRetry<{ changed: boolean; status?: string }>(
    "/api/backend/api/v1/auth/users/me/password",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    1
  );
}

export function listPasskeys(username: string): Promise<PasskeyItem[]> {
  return fetchWithRetry<PasskeyItem[]>(
    `/api/backend/api/v1/auth/passkey/${encodeURIComponent(username)}`
  );
}

export interface PasskeyChallengeOut {
  challenge_b64url: string;
  rp_id: string;
  rp_name: string;
  username: string;
  expires_at: number;
}

export function issuePasskeyChallenge(username: string): Promise<PasskeyChallengeOut> {
  return fetchWithRetry<PasskeyChallengeOut>("/api/backend/api/v1/auth/passkey/challenge", {
    method: "POST",
    body: JSON.stringify({ username }),
  });
}

export function registerPasskeyCredential(payload: {
  username: string;
  credential_id: string;
  client_data_json_b64: string;
  public_key_pem?: string;
  device_label?: string;
  cose_key_b64?: string;
}): Promise<PasskeyItem> {
  return fetchWithRetry<PasskeyItem>("/api/backend/api/v1/auth/passkey/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deletePasskey(credId: string): Promise<{ deleted: boolean; credential_id?: string }> {
  return fetchWithRetry<{ deleted: boolean; credential_id?: string }>(
    `/api/backend/api/v1/auth/passkeys/${encodeURIComponent(credId)}`,
    { method: "DELETE" }
  );
}

export function upsertAuthProvider(payload: AuthProviderConfig): Promise<AuthProviderConfig> {
  return fetchWithRetry<AuthProviderConfig>("/api/backend/api/v1/auth/providers", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function createAssetNode(payload: AssetTreeNode): Promise<AssetTreeNode> {
  return fetchWithRetry<AssetTreeNode>("/api/backend/api/v1/assets/nodes", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateAssetNode(
  nodeId: string,
  payload: Partial<AssetTreeNode>
): Promise<AssetTreeNode> {
  return fetchWithRetry<AssetTreeNode>(
    `/api/backend/api/v1/assets/nodes/${encodeURIComponent(nodeId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export function deleteAssetNode(nodeId: string): Promise<{ deleted: boolean; id?: string }> {
  return fetchWithRetry<{ deleted: boolean; id?: string }>(
    `/api/backend/api/v1/assets/nodes/${encodeURIComponent(nodeId)}`,
    { method: "DELETE" }
  );
}

export function createAsset(payload: AssetItem): Promise<AssetItem> {
  return fetchWithRetry<AssetItem>("/api/backend/api/v1/assets", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateAsset(
  assetId: string,
  payload: Partial<AssetItem>
): Promise<AssetItem> {
  return fetchWithRetry<AssetItem>(
    `/api/backend/api/v1/assets/${encodeURIComponent(assetId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export function deleteAsset(assetId: string): Promise<{ deleted: boolean; id?: string }> {
  return fetchWithRetry<{ deleted: boolean; id?: string }>(
    `/api/backend/api/v1/assets/${encodeURIComponent(assetId)}`,
    { method: "DELETE" }
  );
}

export interface AssetConnectAccount {
  id: string;
  username: string;
  protocol: string;
  rotation_pending: boolean;
}

export interface AssetConnectProfile {
  asset_id: string;
  zone: string;
  protocols: string[];
  accounts: AssetConnectAccount[];
}

export function fetchAssetConnectProfile(assetId: string): Promise<AssetConnectProfile> {
  return fetchWithRetry<AssetConnectProfile>(
    `/api/backend/api/v1/assets/${encodeURIComponent(assetId)}/connect-profile`
  );
}

export interface VaultAccountCreatePayload {
  id?: string;
  asset_id: string;
  username: string;
  secret: string;
  privileged?: boolean;
  auto_rotate_after_use?: boolean;
}

export interface VaultAccountUpdatePayload {
  secret?: string;
  privileged?: boolean;
  auto_rotate_after_use?: boolean;
  rotation_pending?: boolean;
}

export function createVaultAccount(payload: VaultAccountCreatePayload): Promise<AccountItem> {
  return fetchWithRetry<AccountItem>("/api/backend/api/v1/vault/accounts", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateVaultAccount(
  accountId: string,
  payload: VaultAccountUpdatePayload
): Promise<AccountItem> {
  return fetchWithRetry<AccountItem>(
    `/api/backend/api/v1/vault/accounts/${encodeURIComponent(accountId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export function deleteVaultAccount(accountId: string): Promise<{ deleted: boolean; id?: string }> {
  return fetchWithRetry<{ deleted: boolean; id?: string }>(
    `/api/backend/api/v1/vault/accounts/${encodeURIComponent(accountId)}`,
    { method: "DELETE" }
  );
}

export function rotateVaultAccount(accountId: string): Promise<RotationJobOut> {
  return fetchWithRetry<RotationJobOut>(
    `/api/backend/api/v1/vault/accounts/${encodeURIComponent(accountId)}/rotate`,
    { method: "POST" }
  );
}

export function issueDynamicDbLease(
  role: string,
  ttlSeconds = 1800
): Promise<Record<string, unknown>> {
  return fetchWithRetry<Record<string, unknown>>(
    `/api/backend/api/v1/vault/dynamic-db/${encodeURIComponent(role)}?ttl_seconds=${encodeURIComponent(String(ttlSeconds))}`,
    { method: "POST" }
  );
}

export interface LiveGlassActivityEntry {
  ts: string;
  summary: string;
  posture: string;
  severity: string;
}

export interface ActiveSessionGuardItem {
  session_id: string;
  operator: string;
  asset_id: string;
  asset_name?: string;
  zone: string;
  protocol?: string;
  vendor_org?: string;
  ticket_ref?: string;
  read_only?: boolean;
  ot_safe_mode?: boolean;
  state: string;
  countdown_seconds: number;
  remaining_seconds?: number;
  expires_at?: string;
  window_extensions?: number;
  frozen: boolean;
  frozen_reason?: string;
  activity_ticker?: LiveGlassActivityEntry[];
  vendor_share_url?: string;
  vendor_pin?: string;
}

export type LiveGlassDemoPreset = "water_clearwell" | "substation_hmi" | "metro_rail";

export function fetchActiveSessions(): Promise<ActiveSessionGuardItem[]> {
  return fetchWithRetry<ActiveSessionGuardItem[]>("/api/backend/api/v1/sessions/active");
}

export function pauseSessionExit(
  sessionId: string,
  extraSeconds = 60
): Promise<Record<string, unknown>> {
  return fetchWithRetry<Record<string, unknown>>(
    `/api/backend/api/v1/sessions/${encodeURIComponent(sessionId)}/pause-exit?extra_seconds=${encodeURIComponent(String(extraSeconds))}`,
    { method: "POST" }
  );
}

export function softFreezeSession(
  sessionId: string,
  reason = "Paused safely by facility manager"
): Promise<{ transition: Record<string, unknown>; session: ActiveSessionGuardItem }> {
  return fetchWithRetry(
    `/api/backend/api/v1/sessions/${encodeURIComponent(sessionId)}/soft-freeze`,
    {
      method: "POST",
      body: JSON.stringify({ reason }),
    }
  );
}

export function extendSessionWindow(
  sessionId: string,
  extraMinutes = 15
): Promise<{ remaining_seconds: number; session: ActiveSessionGuardItem }> {
  return fetchWithRetry(
    `/api/backend/api/v1/sessions/${encodeURIComponent(sessionId)}/extend`,
    {
      method: "POST",
      body: JSON.stringify({ extra_minutes: extraMinutes }),
    }
  );
}

export function simulateLiveGlassSession(
  preset: LiveGlassDemoPreset = "water_clearwell"
): Promise<ActiveSessionGuardItem> {
  return fetchWithRetry<ActiveSessionGuardItem>(
    "/api/backend/api/v1/sessions/live-glass/simulate",
    {
      method: "POST",
      body: JSON.stringify({ preset }),
    }
  );
}

export function unlockSessionGuard(sessionId: string): Promise<Record<string, unknown>> {
  return fetchWithRetry<Record<string, unknown>>(
    `/api/backend/api/v1/sessions/${encodeURIComponent(sessionId)}/unlock`,
    { method: "POST" }
  );
}

export function emergencyStopSession(
  sessionId: string,
  payload: { confirm_ot_kill: boolean; reason: string }
): Promise<Record<string, unknown>> {
  return fetchWithRetry<Record<string, unknown>>(
    `/api/backend/api/v1/sessions/${encodeURIComponent(sessionId)}/emergency-stop`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export interface AuditEventItem {
  id: string;
  occurred_at: string;
  event_category: string;
  actor: string;
  zone: string;
  action: string;
  target: string;
  payload: Record<string, unknown>;
  prev_hash: string;
  event_hash: string;
}

export interface StoredFileItem {
  id: string;
  object_key: string;
  storage_uri: string;
  sha256: string;
  size_bytes: number;
  content_type: string;
  encrypted: boolean;
  created_at: string;
}

export function fetchAuditEvents(): Promise<AuditEventItem[]> {
  return fetchWithRetry<AuditEventItem[]>("/api/backend/api/v1/audits/events");
}

export function downloadAuditExportUrl(
  framework: ComplianceFramework,
  format: "json" = "json"
): string {
  return `/api/backend/api/v1/audits/export?framework=${encodeURIComponent(framework)}&format=${encodeURIComponent(format)}`;
}

export function fetchStorageFiles(): Promise<StoredFileItem[]> {
  return fetchWithRetry<StoredFileItem[]>("/api/backend/api/v1/storage/files");
}

export function storageFileDownloadUrl(objectKey: string): string {
  const safePath = objectKey
    .split("/")
    .filter((segment) => segment.length > 0)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `/api/backend/api/v1/storage/files/${safePath}/download`;
}

export function listGuestShares(): Promise<GuestShareStatus[]> {
  return fetchWithRetry<GuestShareStatus[]>("/api/backend/api/v1/single-use/shares");
}

export function revokeGuestShare(shareId: string): Promise<GuestShareStatus> {
  return fetchWithRetry<GuestShareStatus>(
    `/api/backend/api/v1/single-use/shares/${encodeURIComponent(shareId)}`,
    { method: "DELETE" }
  );
}

export const deleteGuestShare = revokeGuestShare;

// --- Wave 2 (v2.3.0): airlock-edge Connectors, SCIM 2.0 + Kill-Switch, OT/CMDB Importers ---

export interface EdgeNodeItem {
  id: string;
  name: string;
  zone: string;
  ltree_prefix: string;
  status: string;
  agent_version: string;
  remote_addr: string;
  capabilities: string[];
  allowed_cidrs: string[];
  last_heartbeat_at: string | null;
  created_at: string;
  revoked_at: string | null;
  active_streams: number;
}

export interface EdgeNodeCreatePayload {
  id?: string;
  name: string;
  zone: string;
  ltree_prefix?: string;
  allowed_cidrs?: string[];
}

export interface EdgeNodeEnrolledResponse {
  node: EdgeNodeItem;
  enrollment_token: string;
  ws_path: string;
  docker_command: string;
  cli_command: string;
}

export function fetchEdgeNodes(): Promise<EdgeNodeItem[]> {
  return fetchWithRetry<EdgeNodeItem[]>("/api/backend/api/v1/edge/nodes");
}

export function createEdgeNode(
  payload: EdgeNodeCreatePayload
): Promise<EdgeNodeEnrolledResponse> {
  return fetchWithRetry<EdgeNodeEnrolledResponse>("/api/backend/api/v1/edge/nodes", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function rotateEdgeNodeToken(nodeId: string): Promise<EdgeNodeEnrolledResponse> {
  return fetchWithRetry<EdgeNodeEnrolledResponse>(
    `/api/backend/api/v1/edge/nodes/${encodeURIComponent(nodeId)}/rotate-token`,
    { method: "POST" }
  );
}

export function revokeEdgeNode(nodeId: string): Promise<EdgeNodeItem> {
  return fetchWithRetry<EdgeNodeItem>(
    `/api/backend/api/v1/edge/nodes/${encodeURIComponent(nodeId)}/revoke`,
    { method: "POST" }
  );
}

export function deleteEdgeNode(nodeId: string): Promise<{ deleted: boolean; id: string }> {
  return fetchWithRetry<{ deleted: boolean; id: string }>(
    `/api/backend/api/v1/edge/nodes/${encodeURIComponent(nodeId)}`,
    { method: "DELETE" }
  );
}

export interface ScimTokenItem {
  id: string;
  label: string;
  enabled: boolean;
  created_at: string;
  last_used_at: string | null;
}

export interface ScimTokenCreatedResponse {
  token: ScimTokenItem;
  bearer_token: string;
  scim_base_url: string;
}

export interface ScimGroupItem {
  id: string;
  display_name: string;
  external_id: string;
  mapped_role: string;
  mapped_zones: string[];
  members: string[];
  created_at: string;
}

export interface ScimGroupUpsertPayload {
  id?: string;
  display_name: string;
  external_id?: string;
  mapped_role: string;
  mapped_zones: string[];
  members: string[];
}

export interface InstantOffboardResult {
  username: string;
  deactivated: boolean;
  revoked_before: number;
  revoked_grants: number;
  terminated_sessions: number;
}

export function fetchScimTokens(): Promise<ScimTokenItem[]> {
  return fetchWithRetry<ScimTokenItem[]>("/api/backend/api/v1/admin/scim/tokens");
}

export function createScimToken(label: string): Promise<ScimTokenCreatedResponse> {
  return fetchWithRetry<ScimTokenCreatedResponse>("/api/backend/api/v1/admin/scim/tokens", {
    method: "POST",
    body: JSON.stringify({ label }),
  });
}

export function deleteScimToken(tokenId: string): Promise<{ deleted: boolean; id: string }> {
  return fetchWithRetry<{ deleted: boolean; id: string }>(
    `/api/backend/api/v1/admin/scim/tokens/${encodeURIComponent(tokenId)}`,
    { method: "DELETE" }
  );
}

export function fetchScimGroups(): Promise<ScimGroupItem[]> {
  return fetchWithRetry<ScimGroupItem[]>("/api/backend/api/v1/admin/scim/groups");
}

export function upsertScimGroup(payload: ScimGroupUpsertPayload): Promise<ScimGroupItem> {
  return fetchWithRetry<ScimGroupItem>("/api/backend/api/v1/admin/scim/groups", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteScimGroup(groupId: string): Promise<{ deleted: boolean; id: string }> {
  return fetchWithRetry<{ deleted: boolean; id: string }>(
    `/api/backend/api/v1/admin/scim/groups/${encodeURIComponent(groupId)}`,
    { method: "DELETE" }
  );
}

export function triggerInstantOffboard(username: string): Promise<InstantOffboardResult> {
  return fetchWithRetry<InstantOffboardResult>(
    `/api/backend/api/v1/admin/scim/offboard/${encodeURIComponent(username)}`,
    { method: "POST" }
  );
}

export type ImportSourceKind =
  | "claroty"
  | "dragos"
  | "nozomi"
  | "netbox"
  | "servicenow"
  | "csv"
  | "json";

export interface ImportSourcePresetItem {
  id: ImportSourceKind;
  label: string;
  mode: "api_or_payload" | "file_or_payload";
  default_endpoint_hint: string;
  auth_header_hint: string;
  notes: string;
}

export interface NormalizedAssetCandidate {
  id: string;
  name: string;
  address: string;
  zone: string;
  node_id: string;
  node_name: string;
  node_path: string;
  gateway: string;
  protocols: string[];
  platform: string;
  criticality: number;
  read_only: boolean;
  http_url: string;
  serial_host: string;
  serial_port: number;
  action: "create" | "update";
}

export interface ImportPreviewRequestPayload {
  source: ImportSourceKind;
  payload?: Record<string, unknown> | Record<string, unknown>[] | null;
  csv_text?: string;
  endpoint_url?: string;
  api_token?: string;
  default_zone?: string;
  default_gateway?: string;
}

export interface ImportPreviewResult {
  source: ImportSourceKind;
  dry_run: boolean;
  nodes_to_create: Array<Record<string, string>>;
  assets: NormalizedAssetCandidate[];
  created_count: number;
  updated_count: number;
  skipped_count: number;
  warnings: string[];
}

export interface ImportRunItem {
  id: string;
  source: ImportSourceKind;
  mode: string;
  actor: string;
  dry_run: boolean;
  created_count: number;
  updated_count: number;
  skipped_count: number;
  nodes_created: number;
  warnings: string[];
  created_at: string;
}

export function fetchImporterSources(): Promise<ImportSourcePresetItem[]> {
  return fetchWithRetry<ImportSourcePresetItem[]>("/api/backend/api/v1/importers/sources");
}

export function fetchImportRuns(): Promise<ImportRunItem[]> {
  return fetchWithRetry<ImportRunItem[]>("/api/backend/api/v1/importers/runs");
}

export function previewAssetImport(
  payload: ImportPreviewRequestPayload
): Promise<ImportPreviewResult> {
  return fetchWithRetry<ImportPreviewResult>("/api/backend/api/v1/importers/preview", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function commitAssetImport(
  payload: ImportPreviewRequestPayload
): Promise<ImportPreviewResult> {
  return fetchWithRetry<ImportPreviewResult>("/api/backend/api/v1/importers/commit", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// --- Wave 3 (v2.4.0): FIPS 140-3, SFTP AV/CDR, DB Wire Proxy, Fleet Dashboard ---

export interface FipsStatusResponse {
  fips_mode_enabled: boolean;
  openssl_version: string;
  openssl_fips_provider_available: boolean;
  password_kdf: string;
  minimum_tls_version: string;
  approved_algorithms: string[];
  prohibited_algorithms: string[];
}

export interface FipsSelfTestResponse {
  passed: boolean;
  fips_mode_enabled: boolean;
  checked_at: string;
  tests: Array<{
    primitive: string;
    passed: boolean;
    vector: string;
  }>;
}

export function fetchFipsStatus(): Promise<FipsStatusResponse> {
  return fetchWithRetry<FipsStatusResponse>("/api/backend/api/v1/admin/fips/status");
}

export function runFipsSelfTest(): Promise<FipsSelfTestResponse> {
  return fetchWithRetry<FipsSelfTestResponse>("/api/backend/api/v1/admin/fips/self-test", {
    method: "POST",
  });
}

export interface SftpAvConfigItem {
  enabled: boolean;
  engine: "builtin" | "clamav" | "icap";
  endpoint_host: string;
  endpoint_port: number;
  icap_service: string;
  fail_closed: boolean;
  block_executables_in_ot: boolean;
  timeout_seconds: number;
}

export interface SftpAvVerdictItem {
  clean: boolean;
  verdict: "clean" | "infected" | "blocked_cdr" | "scanner_error";
  engine: string;
  filename: string;
  sha256: string;
  size_bytes: number;
  signature: string;
  detail: string;
}

export function fetchSftpAvConfig(): Promise<SftpAvConfigItem> {
  return fetchWithRetry<SftpAvConfigItem>("/api/backend/api/v1/gateways/sftp/av-config");
}

export function updateSftpAvConfig(payload: SftpAvConfigItem): Promise<SftpAvConfigItem> {
  return fetchWithRetry<SftpAvConfigItem>("/api/backend/api/v1/gateways/sftp/av-config", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function testSftpAvScan(payload: {
  filename: string;
  text?: string;
  content_b64?: string;
}): Promise<SftpAvVerdictItem> {
  return fetchWithRetry<SftpAvVerdictItem>("/api/backend/api/v1/gateways/sftp/scan", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export interface DbWireSessionCreatePayload {
  engine: "postgres" | "mssql";
  target_host: string;
  target_port: number;
  zone?: string;
  listen_port?: number;
  read_only?: boolean;
}

export interface DbWireSessionItem {
  id: string;
  engine: "postgres" | "mssql";
  listen_host: string;
  listen_port: number;
  target_host: string;
  target_port: number;
  zone: string;
  read_only: boolean;
  actor: string;
  queries_allowed: number;
  queries_blocked: number;
  created_at: string;
}

export function fetchDbWireSessions(): Promise<DbWireSessionItem[]> {
  return fetchWithRetry<DbWireSessionItem[]>("/api/backend/api/v1/gateways/db-proxy/sessions");
}

export function createDbWireSession(
  payload: DbWireSessionCreatePayload
): Promise<DbWireSessionItem> {
  return fetchWithRetry<DbWireSessionItem>("/api/backend/api/v1/gateways/db-proxy/sessions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function stopDbWireSession(sessionId: string): Promise<{ stopped: boolean; id: string }> {
  return fetchWithRetry<{ stopped: boolean; id: string }>(
    `/api/backend/api/v1/gateways/db-proxy/sessions/${encodeURIComponent(sessionId)}`,
    { method: "DELETE" }
  );
}

export interface FleetNodeCreatePayload {
  id?: string;
  name: string;
  region?: string;
  sector?: string;
  base_url: string;
  api_token?: string;
}

export interface FleetNodeItem {
  id: string;
  name: string;
  region: string;
  sector: string;
  base_url: string;
  has_token: boolean;
  status: "unknown" | "healthy" | "degraded" | "unreachable";
  version: string;
  fips_enabled: boolean;
  active_sessions: number;
  edge_nodes_online: number;
  audit_chain_valid: boolean | null;
  last_error: string;
  last_polled_at: string | null;
  created_at: string;
}

export interface FleetSummaryResponse {
  total_nodes: number;
  healthy_nodes: number;
  degraded_nodes: number;
  unreachable_nodes: number;
  fips_compliant_nodes: number;
  total_active_sessions: number;
  total_edge_nodes_online: number;
  nodes: FleetNodeItem[];
}

export function fetchFleetSummary(): Promise<FleetSummaryResponse> {
  return fetchWithRetry<FleetSummaryResponse>("/api/backend/api/v1/fleet/summary");
}

export function fetchFleetNodes(): Promise<FleetNodeItem[]> {
  return fetchWithRetry<FleetNodeItem[]>("/api/backend/api/v1/fleet/nodes");
}

export function createFleetNode(payload: FleetNodeCreatePayload): Promise<FleetNodeItem> {
  return fetchWithRetry<FleetNodeItem>("/api/backend/api/v1/fleet/nodes", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteFleetNode(nodeId: string): Promise<{ deleted: boolean; id: string }> {
  return fetchWithRetry<{ deleted: boolean; id: string }>(
    `/api/backend/api/v1/fleet/nodes/${encodeURIComponent(nodeId)}`,
    { method: "DELETE" }
  );
}

export function pollFleetNode(nodeId: string): Promise<FleetNodeItem> {
  return fetchWithRetry<FleetNodeItem>(
    `/api/backend/api/v1/fleet/nodes/${encodeURIComponent(nodeId)}/poll`,
    { method: "POST" }
  );
}

export function pollAllFleetNodes(): Promise<FleetSummaryResponse> {
  return fetchWithRetry<FleetSummaryResponse>("/api/backend/api/v1/fleet/poll-all", {
    method: "POST",
  });
}

// --- Vertical Business Sites & Launch Kits (/api/v1/solutions) ---

export interface SolutionArtifactItem {
  key: string;
  title: string;
  kind: string;
  format: string;
  download_path: string;
  available: boolean;
  size_bytes: number;
}

export interface SolutionPricingTierItem {
  name: string;
  setup_fee_usd: string;
  monthly_fee_usd: string;
  scope: string;
  highlights: string[];
}

export interface SolutionTamSummary {
  tam_usd: string;
  sam_usd: string;
  som_y3_usd: string;
  som_y5_usd: string;
  cagr: string;
  bottom_up_formula: string;
  key_drivers: string[];
}

export interface SolutionSummaryItem {
  slug: string;
  pack_id: string;
  brand_name: string;
  vertical_title: string;
  buyer_persona: string;
  tagline: string;
  accent_hex: string;
  secondary_hex: string;
  version: string;
  asset_count: number;
  zone_count: number;
  compliance_frameworks: string[];
  headline_kpi: string;
  tam_summary: SolutionTamSummary;
}

export interface SolutionDetailItem extends SolutionSummaryItem {
  problem_statement: string;
  solution_pillars: Array<{ title: string; detail: string }>;
  differentiators: string[];
  wave_capabilities: string[];
  pricing_tiers: SolutionPricingTierItem[];
  pack_nodes: Array<Record<string, unknown>>;
  pack_assets: Array<Record<string, unknown>>;
  compliance_controls: Array<Record<string, unknown>>;
  sentinel_rules: Array<Record<string, unknown>>;
  protocol_gaps: Array<Record<string, unknown>>;
  artifacts: SolutionArtifactItem[];
}

export interface SolutionLeadCreatePayload {
  organization: string;
  contact_name: string;
  email: string;
  role_title?: string;
  site_count?: number;
  notes?: string;
}

export type SolutionLeadStatus =
  | "new"
  | "contacted"
  | "pilot_scheduled"
  | "qualified"
  | "archived";

export interface SolutionLeadItem {
  id: string;
  slug: string;
  brand_name: string;
  organization: string;
  contact_name: string;
  email: string;
  role_title: string;
  site_count: number;
  notes: string;
  status: SolutionLeadStatus;
  created_at: string;
}

export function fetchSolutions(): Promise<SolutionSummaryItem[]> {
  return fetchWithRetry<SolutionSummaryItem[]>("/api/backend/api/v1/solutions");
}

export function fetchSolutionDetail(slug: string): Promise<SolutionDetailItem> {
  return fetchWithRetry<SolutionDetailItem>(
    `/api/backend/api/v1/solutions/${encodeURIComponent(slug)}`
  );
}

export function solutionArtifactUrl(slug: string, artifactKey: string): string {
  return `/api/backend/api/v1/solutions/${encodeURIComponent(slug)}/artifacts/${encodeURIComponent(artifactKey)}`;
}

export function submitSolutionLead(
  slug: string,
  payload: SolutionLeadCreatePayload
): Promise<SolutionLeadItem> {
  return fetchWithRetry<SolutionLeadItem>(
    `/api/backend/api/v1/solutions/${encodeURIComponent(slug)}/leads`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function fetchSolutionLeads(): Promise<SolutionLeadItem[]> {
  return fetchWithRetry<SolutionLeadItem[]>("/api/backend/api/v1/solutions/leads");
}

export function updateSolutionLeadStatus(
  leadId: string,
  status: SolutionLeadStatus
): Promise<SolutionLeadItem> {
  return fetchWithRetry<SolutionLeadItem>(
    `/api/backend/api/v1/solutions/leads/${encodeURIComponent(leadId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }
  );
}

// --- Wave 4 (v2.5.0) Layer-7 OT Wire Proxy & KMS Auto-Unseal ---

export type OTProtocolKind = "modbus_tcp" | "dnp3" | "opcua" | "iec61850";

export interface OTInspectionVerdictItem {
  protocol: OTProtocolKind;
  allowed: boolean;
  action: "ALLOW" | "BLOCK";
  operation: string;
  function_code: string;
  reason: string;
  read_only_enforced: boolean;
  response_frame_hex: string;
}

export interface OTProxySessionItem {
  id: string;
  protocol: OTProtocolKind;
  target_host: string;
  target_port: number;
  listen_host: string;
  listen_port: number;
  zone: string;
  read_only: boolean;
  actor: string;
  started_at: string;
  frames_inspected: number;
  frames_blocked: number;
  status: "active" | "stopped";
}

export interface KmsStatusResponse {
  provider: "local" | "openbao_transit" | "aws_kms" | "azure_keyvault" | "pkcs11_hsm";
  configured: boolean;
  key_id: string;
  endpoint: string;
  fips_aligned: boolean;
  auto_unseal_ready: boolean;
  last_verified_at: string;
  detail: string;
}

export interface KmsRoundtripResponse {
  provider: KmsStatusResponse["provider"];
  passed: boolean;
  ciphertext_prefix: string;
  latency_ms: number;
  checked_at: string;
  detail: string;
}

export function fetchOTL7Sessions(): Promise<OTProxySessionItem[]> {
  return fetchWithRetry<OTProxySessionItem[]>("/api/backend/api/v1/gateways/ot-l7/sessions");
}

export function startOTL7Session(payload: {
  protocol: OTProtocolKind;
  target_host: string;
  target_port: number;
  zone?: string;
  read_only?: boolean;
}): Promise<OTProxySessionItem> {
  return fetchWithRetry<OTProxySessionItem>("/api/backend/api/v1/gateways/ot-l7/sessions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function stopOTL7Session(sessionId: string): Promise<{ stopped: boolean; id: string }> {
  return fetchWithRetry<{ stopped: boolean; id: string }>(
    `/api/backend/api/v1/gateways/ot-l7/sessions/${encodeURIComponent(sessionId)}`,
    { method: "DELETE" }
  );
}

export function inspectOTL7Frame(payload: {
  protocol: OTProtocolKind;
  preset?: string;
  payload_hex?: string;
  read_only?: boolean;
  zone?: string;
}): Promise<OTInspectionVerdictItem> {
  return fetchWithRetry<OTInspectionVerdictItem>("/api/backend/api/v1/gateways/ot-l7/inspect", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchKMSStatus(): Promise<KmsStatusResponse> {
  return fetchWithRetry<KmsStatusResponse>("/api/backend/api/v1/admin/kms/status");
}

export function runKMSRoundtripTest(): Promise<KmsRoundtripResponse> {
  return fetchWithRetry<KmsRoundtripResponse>("/api/backend/api/v1/admin/kms/test-roundtrip", {
    method: "POST",
  });
}

export interface TicketRecord {
  ticket_ref: string;
  provider: string;
  title: string;
  description?: string;
  requester: string;
  asset_id: string;
  zone: string;
  priority?: string;
  status: string;
  notes?: string[];
  created_at: string;
  updated_at?: string;
  closed_at?: string | null;
  external_url?: string;
}

export interface TicketVerificationResult {
  valid: boolean;
  ticket_ref: string;
  provider: string;
  status: string;
  summary: string;
  maintenance_window_active?: boolean;
  break_glass_bypass?: boolean;
  external_url?: string;
}

export interface DeliveryResultItem {
  delivery_id: string;
  channel: string;
  provider: string;
  recipient: string;
  subject: string;
  status: "sent" | "not_configured" | "failed" | string;
  detail: string;
  preview_text: string;
  created_at: string;
}

export interface BundledShareAsset {
  asset_id: string;
  asset_name: string;
  zone: string;
  protocol: string;
  protocols?: string[];
  http_url?: string;
  access_mode: string;
  read_only: boolean;
}

export interface VendorShareSessionInfo {
  active: boolean;
  share_id: string;
  session_id: string;
  guard_session_id?: string;
  asset_id: string;
  asset_name: string;
  zone: string;
  protocols: string[];
  bundled_assets?: BundledShareAsset[];
  sentinel_mode?: string;
  host_username: string;
  vendor_email: string;
  ticket_ref?: string;
  expires_at: number;
  phase?: string;
  frozen?: boolean;
  frozen_reason?: string;
  read_only?: boolean;
  remaining_seconds?: number;
  window_extensions?: number;
  latest_activity?: LiveGlassActivityEntry | null;
}

export function fetchTickets(status = "all", query = ""): Promise<TicketRecord[]> {
  const params = new URLSearchParams();
  if (status && status !== "all") params.set("status", status);
  if (query.trim()) params.set("query", query.trim());
  const qs = params.toString();
  return fetchWithRetry<TicketRecord[]>(
    `/api/backend/api/v1/tickets${qs ? `?${qs}` : ""}`
  );
}

export function createTicketApi(payload: {
  title: string;
  requester: string;
  asset_id: string;
  zone: string;
  reason?: string;
  description?: string;
  priority?: string;
}): Promise<TicketRecord> {
  return fetchWithRetry<TicketRecord>("/api/backend/api/v1/tickets", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function verifyTicketApi(
  ticketRef: string,
  assetId = "",
  zone = "ot-scada"
): Promise<TicketVerificationResult> {
  const params = new URLSearchParams({ asset_id: assetId, zone });
  return fetchWithRetry<TicketVerificationResult>(
    `/api/backend/api/v1/tickets/${encodeURIComponent(ticketRef)}/verify?${params.toString()}`
  );
}

export function closeTicketApi(
  ticketRef: string,
  payload: { comment?: string; session_summary?: string }
): Promise<TicketRecord> {
  return fetchWithRetry<TicketRecord>(
    `/api/backend/api/v1/tickets/${encodeURIComponent(ticketRef)}/close`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function testItsmProviderApi(): Promise<{
  ok: boolean;
  provider: string;
  status?: string;
  detail: string;
}> {
  return fetchWithRetry("/api/backend/api/v1/admin/itsm/test", { method: "POST" });
}

export function sendTestNotificationEmailApi(to_email: string): Promise<DeliveryResultItem> {
  return fetchWithRetry<DeliveryResultItem>("/api/backend/api/v1/admin/notifications/test", {
    method: "POST",
    body: JSON.stringify({ to_email }),
  });
}

export function sendTestNtfyPushApi(payload?: {
  topic?: string;
  message?: string;
}): Promise<DeliveryResultItem> {
  return fetchWithRetry<DeliveryResultItem>("/api/backend/api/v1/admin/notifications/ntfy/test", {
    method: "POST",
    body: JSON.stringify(payload ?? {}),
  });
}

export function fetchNotificationDeliveriesApi(): Promise<DeliveryResultItem[]> {
  return fetchWithRetry<DeliveryResultItem[]>("/api/backend/api/v1/admin/notifications/log");
}

export function fetchSessionAlertsApi(): Promise<Array<Record<string, unknown>>> {
  return fetchWithRetry<Array<Record<string, unknown>>>("/api/backend/api/v1/sessions/alerts");
}

export function fetchVendorShareSession(shareId: string): Promise<VendorShareSessionInfo> {
  return fetchWithRetry<VendorShareSessionInfo>(
    `/api/backend/api/v1/single-use/shares/${encodeURIComponent(shareId)}/session`
  );
}

export type ConciergeSpecialistId =
  | "field_concierge"
  | "dispatch_coordinator"
  | "policy_architect"
  | "audit_investigator";

export interface ConciergeSpecialistInfo {
  id: ConciergeSpecialistId;
  name: string;
  subtitle: string;
  focus_tools: string[];
}

export interface ConciergeStatus {
  enabled: boolean;
  provider: string;
  model: string;
  specialists: ConciergeSpecialistInfo[];
}

export interface ConciergeThread {
  thread_id: string;
  username: string;
  role: string;
  specialist: ConciergeSpecialistId;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ConciergeMessage {
  message_id: string;
  thread_id: string;
  sender: "user" | "assistant" | "system";
  content: string;
  tool_calls: Array<Record<string, unknown>>;
  created_at: string;
}

export interface ConciergeAction {
  action_id: string;
  thread_id: string;
  username: string;
  specialist: ConciergeSpecialistId;
  tool_name: string;
  title: string;
  summary: string;
  args: Record<string, unknown>;
  status: "pending_confirmation" | "executed" | "rejected" | "failed";
  result: Record<string, unknown>;
  created_at: string;
  resolved_at: string | null;
}

export interface ConciergeThreadDetail {
  thread: ConciergeThread;
  messages: ConciergeMessage[];
  actions: ConciergeAction[];
}

export interface ConciergeTurn {
  thread: ConciergeThread;
  user_message: ConciergeMessage;
  assistant_message: ConciergeMessage;
  proposed_actions: ConciergeAction[];
}

export function fetchConciergeStatus(): Promise<ConciergeStatus> {
  return fetchWithRetry<ConciergeStatus>("/api/backend/api/v1/concierge/status");
}

export function fetchConciergeThreads(): Promise<ConciergeThread[]> {
  return fetchWithRetry<ConciergeThread[]>("/api/backend/api/v1/concierge/threads");
}

export function fetchConciergeThreadDetail(threadId: string): Promise<ConciergeThreadDetail> {
  return fetchWithRetry<ConciergeThreadDetail>(
    `/api/backend/api/v1/concierge/threads/${encodeURIComponent(threadId)}`
  );
}

export function createConciergeThread(payload: {
  specialist: ConciergeSpecialistId;
  title: string;
}): Promise<ConciergeThread> {
  return fetchWithRetry<ConciergeThread>("/api/backend/api/v1/concierge/threads", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteConciergeThread(threadId: string): Promise<{ deleted: boolean; thread_id: string }> {
  return fetchWithRetry<{ deleted: boolean; thread_id: string }>(
    `/api/backend/api/v1/concierge/threads/${encodeURIComponent(threadId)}`,
    { method: "DELETE" }
  );
}

export function sendConciergeMessage(threadId: string, content: string): Promise<ConciergeTurn> {
  return fetchWithRetry<ConciergeTurn>(
    `/api/backend/api/v1/concierge/threads/${encodeURIComponent(threadId)}/messages`,
    {
      method: "POST",
      body: JSON.stringify({ content }),
    }
  );
}

export function confirmConciergeAction(actionId: string): Promise<ConciergeAction> {
  return fetchWithRetry<ConciergeAction>(
    `/api/backend/api/v1/concierge/actions/${encodeURIComponent(actionId)}/confirm`,
    { method: "POST" }
  );
}

export function rejectConciergeAction(actionId: string): Promise<ConciergeAction> {
  return fetchWithRetry<ConciergeAction>(
    `/api/backend/api/v1/concierge/actions/${encodeURIComponent(actionId)}/reject`,
    { method: "POST" }
  );
}

export type OnboardingApprovalMode =
  | "auto"
  | "single_approver"
  | "dual_4eyes"
  | "break_glass";

export interface OnboardingGapItem {
  check: string;
  status: "ok" | "missing" | "warning";
  detail: string;
}

export interface AccessOnboardingDraft {
  asset_id: string;
  asset_name: string;
  zone: string;
  address: string;
  protocols: string[];
  criticality: number;
  subjects: string[];
  actions: string[];
  allow_vendor_guest_share: boolean;
  vault_username: string;
  create_vault_secret?: string | null;
  approval_mode: OnboardingApprovalMode;
  approvers: string[];
  require_ticket: boolean;
  require_step_up_mfa: boolean;
  auto_rotate_after_close: boolean;
  ttl_minutes: number;
  allow_cidrs: string[];
  utc_hour_start: number;
  utc_hour_end: number;
  ot_soft_exit: boolean;
  blocked_command_patterns: string[];
  allow_copy: boolean;
  allow_paste: boolean;
  allow_upload: boolean;
  allow_download: boolean;
  read_only_sis: boolean;
  convert_standing_to_jit: boolean;
  blueprint_name?: string | null;
}

export interface AccessOnboardingRecommendOut {
  node_id: string;
  asset_id: string;
  asset_name: string;
  zone: string;
  gaps: OnboardingGapItem[];
  draft: AccessOnboardingDraft;
  ai_used: boolean;
  rationale: string;
  presets: Array<{ id: string; label: string; summary: string }>;
  existing_vault_accounts: Array<Record<string, unknown>>;
  existing_workflows: Array<Record<string, unknown>>;
  available_approvers: string[];
}

export interface ProvisionAccessPathOut {
  provisioned: boolean;
  asset_id: string;
  zone: string;
  workflow_id: string;
  created_policy_ids: Record<string, unknown>;
  vault_account_id: string | null;
  converted_standing_edges: number;
  blueprint_id: string | null;
  audit_event_ids: string[];
  steps: Array<{ step: string; detail: string }>;
}

export interface TestGateResult {
  gate_id: string;
  title: string;
  passed: boolean;
  status: "pass" | "warn" | "fail";
  detail: string;
  evidence: Record<string, unknown>;
}

export interface TestAccessPathOut {
  asset_id: string;
  asset_name: string;
  zone: string;
  overall_ready: boolean;
  passed_count: number;
  total_count: number;
  gates: TestGateResult[];
  audit_chain_verified: boolean;
  certificate_id: string;
  tested_at: string;
}

export interface OnboardingBlueprintOut {
  id: string;
  name: string;
  description: string;
  sector_pack: string;
  draft: AccessOnboardingDraft;
  created_at: string;
}

export function recommendAccessOnboarding(payload: {
  node_id: string;
  asset_id?: string | null;
  persona?: string;
  preset?: string | null;
  use_ai?: boolean;
}): Promise<AccessOnboardingRecommendOut> {
  return fetchWithRetry<AccessOnboardingRecommendOut>(
    "/api/backend/api/v1/graph/onboarding/recommend",
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function provisionAccessPath(
  draft: AccessOnboardingDraft
): Promise<ProvisionAccessPathOut> {
  return fetchWithRetry<ProvisionAccessPathOut>(
    "/api/backend/api/v1/graph/onboarding/provision",
    {
      method: "POST",
      body: JSON.stringify(draft),
    }
  );
}

export function testAccessPath(payload: {
  asset_id: string;
  zone?: string | null;
  test_subject?: string;
  test_source_ip?: string;
  test_command?: string;
  send_test_email?: boolean;
  test_email_recipient?: string | null;
}): Promise<TestAccessPathOut> {
  return fetchWithRetry<TestAccessPathOut>("/api/backend/api/v1/graph/onboarding/test", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listOnboardingBlueprints(): Promise<OnboardingBlueprintOut[]> {
  return fetchWithRetry<OnboardingBlueprintOut[]>(
    "/api/backend/api/v1/graph/onboarding/blueprints"
  );
}

export function deleteOnboardingBlueprint(
  blueprintId: string
): Promise<{ deleted: boolean; id: string }> {
  return fetchWithRetry<{ deleted: boolean; id: string }>(
    `/api/backend/api/v1/graph/onboarding/blueprints/${encodeURIComponent(blueprintId)}`,
    { method: "DELETE" }
  );
}

export interface OnboardingSeedPackSummary {
  id: string;
  name: string;
  zone: string;
  description: string;
  asset_count: number;
  blueprint_count: number;
  installed: boolean;
}

export interface OnboardingSeedPackApplyResult {
  pack_id: string;
  zone: string;
  node_id: string;
  assets_created: string[];
  vault_accounts_created: string[];
  workflow_id: string;
  blueprint_ids: string[];
  graph_nodes_added: number;
  graph_edges_added: number;
  audit_event_id: string;
  already_installed: boolean;
}

export function listOnboardingSeedPacks(): Promise<OnboardingSeedPackSummary[]> {
  return fetchWithRetry<OnboardingSeedPackSummary[]>(
    "/api/backend/api/v1/graph/onboarding/seed-packs"
  );
}

export function applyOnboardingSeedPack(
  packId: string
): Promise<OnboardingSeedPackApplyResult> {
  return fetchWithRetry<OnboardingSeedPackApplyResult>(
    `/api/backend/api/v1/graph/onboarding/seed-packs/${encodeURIComponent(packId)}`,
    { method: "POST" }
  );
}

export function removeOnboardingSeedPack(
  packId: string
): Promise<{
  pack_id: string;
  zone: string;
  node_id: string;
  assets_removed: string[];
  graph_nodes_removed: number;
  audit_event_id: string;
  was_installed: boolean;
}> {
  return fetchWithRetry(
    `/api/backend/api/v1/graph/onboarding/seed-packs/${encodeURIComponent(packId)}`,
    { method: "DELETE" }
  );
}

export interface LabParameterField {
  key: string;
  label: string;
  field_type: "number" | "boolean" | "select";
  unit: string;
  min_value?: number | null;
  max_value?: number | null;
  step: number;
  options: string[];
  default: number | boolean | string;
  description: string;
}

export interface LabScenarioPreset {
  id: string;
  name: string;
  description: string;
  severity: "nominal" | "stress" | "attack" | "audit";
  parameters: Record<string, unknown>;
  pam_overrides: Record<string, unknown>;
}

export interface LabPamOverrides {
  approval_mode: "single_approver" | "dual_4eyes";
  ttl_minutes: number;
  require_ticket: boolean;
  ot_soft_exit: boolean;
  read_only_sis: boolean;
  malcolm_forwarding_enabled: boolean;
}

export interface LabEnvironment {
  id: string;
  name: string;
  sector: "energy" | "water" | "transportation" | "chemical" | "electric_coop";
  description: string;
  upstream_projects: string[];
  protocols: string[];
  malcolm_parsers: string[];
  seed_pack_id: string | null;
  primary_hmi_asset_id: string;
  primary_plc_asset_id: string;
  zone: string;
  default_endpoint_url: string;
  docker_service: string;
  docker_compose_cmd: string;
  parameter_schema: LabParameterField[];
  presets: LabScenarioPreset[];
  active: boolean;
  active_preset_id: string;
  endpoint_url: string;
  parameters: Record<string, unknown>;
  pam_overrides: LabPamOverrides;
  last_sync_status: string;
  installed_assets_count: number;
  expected_assets_count: number;
  updated_by: string;
  updated_at: string;
}

export interface LabProfileLabEntry {
  active: boolean;
  preset_id: string;
  parameters: Record<string, unknown>;
  pam_overrides: Record<string, unknown>;
}

export interface LabConfigProfile {
  id: string;
  name: string;
  description: string;
  builtin: boolean;
  labs: Record<string, LabProfileLabEntry>;
  updated_at: string;
}

export interface LabCatalogResponse {
  labs: LabEnvironment[];
  profiles: LabConfigProfile[];
}

export interface LabLiveStatus {
  lab_id: string;
  endpoint_url: string;
  reachable: boolean;
  mode: string;
  telemetry: Record<string, unknown>;
  error: string;
  checked_at: string;
}

export interface LabActionReceipt {
  lab_id: string;
  action: string;
  active: boolean;
  active_preset_id: string;
  sync_status: string;
  assets_affected: string[];
  audit_event_id: string;
  lab: LabEnvironment;
  telemetry: Record<string, unknown>;
}

export interface LabProfileLoadReceipt {
  profile_id: string;
  profile_name: string;
  activated_labs: string[];
  deactivated_labs: string[];
  audit_event_id: string;
  labs: LabEnvironment[];
}

export function fetchAdminLabs(): Promise<LabCatalogResponse> {
  return fetchWithRetry<LabCatalogResponse>("/api/backend/api/v1/admin/labs");
}

export function probeAdminLabStatus(labId: string): Promise<LabLiveStatus> {
  return fetchWithRetry<LabLiveStatus>(
    `/api/backend/api/v1/admin/labs/${encodeURIComponent(labId)}/status`
  );
}

export function activateAdminLab(
  labId: string,
  presetId?: string | null
): Promise<LabActionReceipt> {
  return fetchWithRetry<LabActionReceipt>(
    `/api/backend/api/v1/admin/labs/${encodeURIComponent(labId)}/activate`,
    {
      method: "POST",
      body: JSON.stringify(presetId ? { preset_id: presetId } : {}),
    }
  );
}

export function deactivateAdminLab(labId: string): Promise<LabActionReceipt> {
  return fetchWithRetry<LabActionReceipt>(
    `/api/backend/api/v1/admin/labs/${encodeURIComponent(labId)}/deactivate`,
    { method: "POST" }
  );
}

export function updateAdminLabConfig(
  labId: string,
  payload: {
    parameters?: Record<string, unknown>;
    pam_overrides?: Partial<LabPamOverrides>;
    endpoint_url?: string;
  }
): Promise<LabActionReceipt> {
  return fetchWithRetry<LabActionReceipt>(
    `/api/backend/api/v1/admin/labs/${encodeURIComponent(labId)}/config`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export function applyAdminLabPreset(
  labId: string,
  presetId: string
): Promise<LabActionReceipt> {
  return fetchWithRetry<LabActionReceipt>(
    `/api/backend/api/v1/admin/labs/${encodeURIComponent(labId)}/preset/${encodeURIComponent(presetId)}`,
    { method: "POST" }
  );
}

export function saveAdminLabProfile(payload: {
  id?: string;
  name: string;
  description?: string;
  labs?: Record<string, LabProfileLabEntry>;
}): Promise<LabConfigProfile> {
  return fetchWithRetry<LabConfigProfile>("/api/backend/api/v1/admin/labs/profiles", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function loadAdminLabProfile(profileId: string): Promise<LabProfileLoadReceipt> {
  return fetchWithRetry<LabProfileLoadReceipt>(
    `/api/backend/api/v1/admin/labs/profiles/${encodeURIComponent(profileId)}/load`,
    { method: "POST" }
  );
}

export function deleteAdminLabProfile(
  profileId: string
): Promise<{ deleted: boolean; id: string }> {
  return fetchWithRetry<{ deleted: boolean; id: string }>(
    `/api/backend/api/v1/admin/labs/profiles/${encodeURIComponent(profileId)}`,
    { method: "DELETE" }
  );
}
