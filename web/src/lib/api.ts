export interface HealthResponse {
  status: "ok" | "degraded";
  brand: string;
  version: string;
  postgres: {
    healthy: boolean;
    pgvector: boolean;
    ltree: boolean;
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

async function fetchWithRetry<T>(url: string, init?: RequestInit, retries = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          ...(init?.headers || {}),
        },
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} from ${url}`);
      }
      return (await response.json()) as T;
    } catch (error) {
      lastError = error;
      console.error(`[onepam-web] API request failed (${attempt}/${retries}) ${url}:`, error);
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

export function evaluateCommand(command: string, zone: string): Promise<SentinelAssessment> {
  return fetchWithRetry<SentinelAssessment>("/api/backend/api/v1/sentinel/evaluate", {
    method: "POST",
    body: JSON.stringify({ command, zone }),
  });
}
