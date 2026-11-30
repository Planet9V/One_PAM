"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  activateSectorPack,
  askOperatorCopilot,
  BoardCard,
  consumeSingleUseAccess,
  convertEdgeToJitApi,
  decideJitRequestApi,
  deleteBoardCardApi,
  drainRotationJobs,
  enrollPhoneTotp,
  evaluateCommand,
  fetchActiveSectorPack,
  fetchAssets,
  fetchAssetTree,
  fetchAuthProviders,
  fetchBoardBlueprint,
  fetchCdtPublicKey,
  fetchGatewayStatus,
  fetchHaStatus,
  fetchHealth,
  fetchJitRequests,
  fetchMcpClients,
  fetchMeta,
  fetchRotationJobs,
  fetchSearchStatus,
  fetchSectorPacks,
  fetchSessions,
  fetchTopology,
  fetchVaultAccounts,
  fetchWorkflows,
  flushCdtProvenance,
  issueSingleUseAccess,
  queryHistorianSql,
  reindexSearch,
  resetBoardDefaultsApi,
  searchAirlock,
  SearchScope,
  simulateWhatIfApi,
  SingleUseMode,
  submitJitRequestApi,
  upsertBoardCardApi,
  upsertWorkflowApi,
  verifyAuditChain,
  verifyPhoneTotp,
  WorkflowDefinition,
} from "@/lib/api";

export const AIRLOCK_QUERY_KEYS = {
  health: ["airlock", "health"] as const,
  meta: ["airlock", "meta"] as const,
  topology: ["airlock", "topology"] as const,
  board: ["airlock", "board"] as const,
  rotations: ["airlock", "rotations"] as const,
  searchStatus: ["airlock", "search-status"] as const,
  sessions: ["airlock", "sessions"] as const,
  providers: ["airlock", "providers"] as const,
  assetTree: ["airlock", "asset-tree"] as const,
  assets: ["airlock", "assets"] as const,
  accounts: ["airlock", "accounts"] as const,
  workflows: ["airlock", "workflows"] as const,
  jitRequests: ["airlock", "jit-requests"] as const,
  mcpClients: ["airlock", "mcp-clients"] as const,
  auditVerify: ["airlock", "audit-verify"] as const,
  sectorPacks: ["airlock", "sector-packs"] as const,
  activePack: ["airlock", "active-pack"] as const,
  gatewayStatus: ["airlock", "gateway-status"] as const,
  haStatus: ["airlock", "ha-status"] as const,
  cdtPublicKey: ["airlock", "cdt-public-key"] as const,
};

export function useHealthQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.health,
    queryFn: fetchHealth,
    refetchInterval: 30_000,
  });
}

export function useMetaQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.meta, queryFn: fetchMeta });
}

export function useTopologyQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.topology, queryFn: fetchTopology });
}

export function useBoardBlueprintQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.board, queryFn: fetchBoardBlueprint });
}

export function useSearchStatusQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.searchStatus, queryFn: fetchSearchStatus });
}

export function useSessionsQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.sessions, queryFn: fetchSessions });
}

export function useAuthProvidersQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.providers, queryFn: fetchAuthProviders });
}

export function useAssetTreeQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.assetTree, queryFn: fetchAssetTree });
}

export function useAssetsQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.assets, queryFn: fetchAssets });
}

export function useVaultAccountsQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.accounts, queryFn: fetchVaultAccounts });
}

export function useWorkflowsQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.workflows, queryFn: fetchWorkflows });
}

export function useJitRequestsQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.jitRequests, queryFn: fetchJitRequests });
}

export function useMcpClientsQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.mcpClients, queryFn: fetchMcpClients });
}

export function useAuditVerifyQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.auditVerify, queryFn: verifyAuditChain });
}

export function useSearchMutation() {
  return useMutation({
    mutationFn: ({ query, scope }: { query: string; scope: SearchScope }) =>
      searchAirlock(query, scope),
  });
}

export function useReindexMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: reindexSearch,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.searchStatus }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.sessions }),
      ]);
    },
  });
}

export function useSentinelMutation() {
  return useMutation({
    mutationFn: ({ command, zone }: { command: string; zone: string }) =>
      evaluateCommand(command, zone),
  });
}

export function useUpsertBoardCardMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (card: BoardCard) => upsertBoardCardApi(card),
    onSuccess: (data) => {
      queryClient.setQueryData(AIRLOCK_QUERY_KEYS.board, data);
    },
  });
}

export function useDeleteBoardCardMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (cardId: string) => deleteBoardCardApi(cardId),
    onSuccess: (data) => {
      queryClient.setQueryData(AIRLOCK_QUERY_KEYS.board, data);
    },
  });
}

export function useResetBoardMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: resetBoardDefaultsApi,
    onSuccess: (data) => {
      queryClient.setQueryData(AIRLOCK_QUERY_KEYS.board, data);
    },
  });
}

export function useWhatIfMutation() {
  return useMutation({
    mutationFn: simulateWhatIfApi,
  });
}

export function useConvertJitMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ source, target }: { source: string; target: string }) =>
      convertEdgeToJitApi(source, target),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.topology });
    },
  });
}

export function useEnrollTotpMutation() {
  return useMutation({
    mutationFn: (username: string) => enrollPhoneTotp(username),
  });
}

export function useVerifyTotpMutation() {
  return useMutation({
    mutationFn: ({ username, code }: { username: string; code: string }) =>
      verifyPhoneTotp(username, code),
  });
}

export function useIssueSingleUseMutation() {
  return useMutation({
    mutationFn: (payload: {
      username: string;
      asset_id: string;
      account_id: string;
      protocol: string;
      mode: SingleUseMode;
    }) => issueSingleUseAccess(payload),
  });
}

export function useConsumeSingleUseMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (token_id: string) => consumeSingleUseAccess(token_id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.accounts });
    },
  });
}

export function useUpsertWorkflowMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (wf: WorkflowDefinition) => upsertWorkflowApi(wf),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.workflows });
    },
  });
}

export function useSubmitJitMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: submitJitRequestApi,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.jitRequests });
    },
  });
}

export function useDecideJitMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      requestId,
      approver,
      decision,
    }: {
      requestId: string;
      approver: string;
      decision: "approve" | "deny" | "revoke";
    }) => decideJitRequestApi(requestId, { approver, decision }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.jitRequests });
    },
  });
}

export function useCopilotMutation() {
  return useMutation({
    mutationFn: ({ question, zone }: { question: string; zone: string }) =>
      askOperatorCopilot(question, zone),
  });
}

export function useRotationJobsQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.rotations,
    queryFn: fetchRotationJobs,
  });
}

export function useDrainRotationsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: drainRotationJobs,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.rotations }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.accounts }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.auditVerify }),
      ]);
    },
  });
}

export function useSectorPacksQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.sectorPacks, queryFn: fetchSectorPacks });
}

export function useActivePackQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.activePack, queryFn: fetchActiveSectorPack });
}

export function useActivatePackMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (packId: string) => activateSectorPack(packId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.sectorPacks }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.activePack }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.assets }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.assetTree }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.topology }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.board }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.gatewayStatus }),
      ]);
    },
  });
}

export function useGatewayStatusQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.gatewayStatus, queryFn: fetchGatewayStatus });
}

export function useHaStatusQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.haStatus,
    queryFn: fetchHaStatus,
    refetchInterval: 30_000,
  });
}

export function useCdtPublicKeyQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.cdtPublicKey, queryFn: fetchCdtPublicKey });
}

export function useFlushCdtMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: flushCdtProvenance,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.auditVerify });
    },
  });
}

export function useHistorianQueryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ assetId, sql, maxRows }: { assetId: string; sql: string; maxRows?: number }) =>
      queryHistorianSql(assetId, sql, maxRows),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.auditVerify });
    },
  });
}
