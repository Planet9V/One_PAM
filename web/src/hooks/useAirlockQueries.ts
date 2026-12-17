"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ActiveSessionGuardItem,
  activateAdminLab,
  activateSectorPack,
  AiProviderProbePayload,
  applyAdminLabPreset,
  askOperatorCopilot,
  AssetItem,
  AssetTreeNode,
  AuthProviderConfig,
  BoardCard,
  changeMyPassword,
  closeTicketApi,
  closeoutWorkflowRunApi,
  commitAssetImport,
  ConciergeSpecialistId,
  confirmConciergeAction,
  consumeSingleUseAccess,
  convertEdgeToJitApi,
  createAsset,
  createAssetNode,
  createConciergeThread,
  createDbWireSession,
  createEdgeNode,
  createFleetNode,
  createGuestShare,
  createScimToken,
  createTicketApi,
  createUser,
  createVaultAccount,
  DbWireSessionCreatePayload,
  deactivateAdminLab,
  decideJitRequestApi,
  deleteAdminLabProfile,
  deleteAsset,
  deleteAssetNode,
  deleteBoardCardApi,
  deleteCaCert,
  deleteConciergeThread,
  deleteEdgeNode,
  deleteFleetNode,
  deletePasskey,
  deletePolicyAcl,
  deleteScimGroup,
  deleteScimToken,
  deleteUser,
  deleteVaultAccount,
  discoverAiModels,
  drainRotationJobs,
  EdgeNodeCreatePayload,
  emergencyStopSession,
  enrollPhoneTotp,
  evaluateCommand,
  extendSessionWindow,
  fetchActiveSectorPack,
  fetchActiveSessions,
  fetchAdminDiagnostics,
  fetchAdminLabs,
  fetchWorkflowRunStateApi,
  retryWorkflowProvisioningApi,
  validateWorkflowApi,
  fetchAdminSettings,
  fetchAiPresets,
  fetchAllPolicies,
  fetchAssetConnectProfile,
  fetchAssets,
  fetchAssetsReachability,
  fetchAssetTree,
  fetchAuditEvents,
  fetchAuthProviders,
  fetchBoardBlueprint,
  fetchCaCerts,
  fetchCdtPublicKey,
  fetchConciergeStatus,
  fetchConciergeThreadDetail,
  fetchConciergeThreads,
  fetchDbWireSessions,
  fetchEdgeNodes,
  fetchFipsStatus,
  fetchFleetNodes,
  fetchFleetSummary,
  fetchGatewayStatus,
  fetchHaStatus,
  fetchHealth,
  fetchImporterSources,
  fetchImportRuns,
  fetchJitRequests,
  fetchKMSStatus,
  fetchMcpClients,
  fetchMeta,
  fetchNotificationDeliveriesApi,
  fetchOTL7Sessions,
  fetchRotationJobs,
  fetchScimGroups,
  fetchScimTokens,
  fetchSearchStatus,
  fetchSectorPacks,
  fetchSessionAlertsApi,
  fetchSessions,
  fetchSftpAvConfig,
  fetchSolutionDetail,
  fetchSolutionLeads,
  fetchSolutions,
  fetchStorageFiles,
  fetchTickets,
  fetchTopology,
  fetchUsers,
  fetchVaultAccounts,
  fetchWorkflows,
  FleetNodeCreatePayload,
  flushCdtProvenance,
  generateWorkstationBackground,
  initializeSetup,
  WorkstationBgGeneratePayload,
  inspectOTL7Frame,
  issueDynamicDbLease,
  issueSingleUseAccess,
  LabPamOverrides,
  LabProfileLabEntry,
  listGuestShares,
  listPasskeys,
  LiveGlassDemoPreset,
  loadAdminLabProfile,
  OTLiveProbePayload,
  OTProtocolKind,
  pauseSessionExit,
  PolicyAclKind,
  pollAllFleetNodes,
  pollFleetNode,
  previewAssetImport,
  queryHistorianSql,
  rejectConciergeAction,
  reindexSearch,
  resetBoardDefaultsApi,
  runKMSRoundtripTest,
  runOtL7LiveProbe,
  resetUserMfa,
  revokeEdgeNode,
  revokeGuestShare,
  rotateEdgeNodeToken,
  rotateSshCa,
  rotateSshHostKey,
  rotateVaultAccount,
  runFipsSelfTest,
  saveAdminLabProfile,
  ScimGroupUpsertPayload,
  searchAirlock,
  SearchScope,
  sendConciergeMessage,
  sendTestNotificationEmailApi,
  sendTestNtfyPushApi,
  setupStatus,
  SetupInitializePayload,
  SftpAvConfigItem,
  simulateWhatIfApi,
  simulateLiveGlassSession,
  SingleUseMode,
  softFreezeSession,
  SolutionLeadCreatePayload,
  SolutionLeadStatus,
  startOTL7Session,
  stopDbWireSession,
  stopOTL7Session,
  submitJitRequestApi,
  submitSolutionLead,
  testAiProvider,
  testItsmProviderApi,
  testSftpAvScan,
  triggerInstantOffboard,
  unlockSessionGuard,
  updateAdminLabConfig,
  updateAdminSettings,
  updateAsset,
  updateAssetNode,
  updateSftpAvConfig,
  updateSolutionLeadStatus,
  updateUser,
  updateVaultAccount,
  uploadCaCert,
  upsertAccessAcl,
  upsertAssetPermission,
  upsertAuthProvider,
  upsertBoardCardApi,
  upsertClipboardAcl,
  upsertCommandAcl,
  upsertFileAcl,
  upsertLoginAcl,
  upsertScimGroup,
  upsertWorkflowApi,
  UserCreatePayload,
  UserUpdatePayload,
  VaultAccountCreatePayload,
  VaultAccountUpdatePayload,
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
  activeSessions: ["airlock", "active-sessions"] as const,
  providers: ["airlock", "providers"] as const,
  assetTree: ["airlock", "asset-tree"] as const,
  assets: ["airlock", "assets"] as const,
  assetsReachability: ["airlock", "assets-reachability"] as const,
  assetConnectProfile: (assetId: string) => ["airlock", "asset-connect-profile", assetId] as const,
  accounts: ["airlock", "accounts"] as const,
  workflows: ["airlock", "workflows"] as const,
  jitRequests: ["airlock", "jit-requests"] as const,
  mcpClients: ["airlock", "mcp-clients"] as const,
  auditVerify: ["airlock", "audit-verify"] as const,
  auditEvents: ["airlock", "audit-events"] as const,
  storageFiles: ["airlock", "storage-files"] as const,
  guestShares: ["airlock", "guest-shares"] as const,
  policies: ["airlock", "policies"] as const,
  sectorPacks: ["airlock", "sector-packs"] as const,
  activePack: ["airlock", "active-pack"] as const,
  gatewayStatus: ["airlock", "gateway-status"] as const,
  haStatus: ["airlock", "ha-status"] as const,
  cdtPublicKey: ["airlock", "cdt-public-key"] as const,
  setupStatus: ["airlock", "setup-status"] as const,
  adminSettings: ["airlock", "admin-settings"] as const,
  adminLabs: ["airlock", "admin-labs"] as const,
  aiPresets: ["airlock", "ai-presets"] as const,
  caCerts: ["airlock", "ca-certs"] as const,
  adminDiagnostics: ["airlock", "admin-diagnostics"] as const,
  users: ["airlock", "users"] as const,
  passkeys: (username: string) => ["airlock", "passkeys", username] as const,
  edgeNodes: ["airlock", "edge-nodes"] as const,
  scimTokens: ["airlock", "scim-tokens"] as const,
  scimGroups: ["airlock", "scim-groups"] as const,
  importerSources: ["airlock", "importer-sources"] as const,
  importRuns: ["airlock", "import-runs"] as const,
  fipsStatus: ["airlock", "fips-status"] as const,
  sftpAvConfig: ["airlock", "sftp-av-config"] as const,
  dbWireSessions: ["airlock", "db-wire-sessions"] as const,
  fleetSummary: ["airlock", "fleet-summary"] as const,
  fleetNodes: ["airlock", "fleet-nodes"] as const,
  solutions: ["airlock", "solutions"] as const,
  solutionDetail: (slug: string) => ["airlock", "solution-detail", slug] as const,
  solutionLeads: ["airlock", "solution-leads"] as const,
  otL7Sessions: ["airlock", "ot-l7-sessions"] as const,
  kmsStatus: ["airlock", "kms-status"] as const,
  tickets: ["airlock", "tickets"] as const,
  notificationDeliveries: ["airlock", "notification-deliveries"] as const,
  sessionAlerts: ["airlock", "session-alerts"] as const,
  conciergeStatus: ["airlock", "concierge-status"] as const,
  conciergeThreads: ["airlock", "concierge-threads"] as const,
  conciergeThreadDetail: (threadId: string) => ["airlock", "concierge-thread", threadId] as const,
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

export function useAssetsReachabilityQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.assetsReachability,
    queryFn: fetchAssetsReachability,
    refetchInterval: 15000,
  });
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

export function useValidateWorkflowMutation() {
  return useMutation({
    mutationFn: (wf: WorkflowDefinition) => validateWorkflowApi(wf),
  });
}

export function useWorkflowRunStateQuery(
  workflowId: string,
  requestId: string,
  enabled = true
) {
  return useQuery({
    queryKey: ["workflowRunState", workflowId, requestId] as const,
    queryFn: () => fetchWorkflowRunStateApi(workflowId, requestId),
    enabled: Boolean(enabled && workflowId && requestId),
    refetchInterval: 2000,
    staleTime: 1000,
  });
}

export function useRetryProvisioningMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (requestId: string) => retryWorkflowProvisioningApi(requestId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.jitRequests }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.guestShares }),
        queryClient.invalidateQueries({ queryKey: ["workflowRunState"] }),
      ]);
    },
  });
}

export function useCloseoutRunMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, summary }: { requestId: string; summary?: string }) =>
      closeoutWorkflowRunApi(requestId, summary),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.jitRequests }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.guestShares }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.activeSessions }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.tickets }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.auditEvents }),
        queryClient.invalidateQueries({ queryKey: ["workflowRunState"] }),
      ]);
    },
  });
}

export function useSubmitJitMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: submitJitRequestApi,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.jitRequests }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.guestShares }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.auditEvents }),
      ]);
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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.jitRequests }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.guestShares }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.auditEvents }),
      ]);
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

// --- v2.2.0 Hooks & Mutations ---

export function useSetupStatusQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.setupStatus, queryFn: setupStatus });
}

export function useInitializeSetupMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      payload,
      bootstrapToken,
    }: {
      payload: SetupInitializePayload;
      bootstrapToken: string;
    }) => initializeSetup(payload, bootstrapToken),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.setupStatus }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.meta }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.sectorPacks }),
      ]);
    },
  });
}

export function useAdminSettingsQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.adminSettings,
    queryFn: fetchAdminSettings,
  });
}

export function useUpdateAdminSettingsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: Record<string, unknown>) => updateAdminSettings(settings),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.adminSettings }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.adminDiagnostics }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.meta }),
      ]);
    },
  });
}

export function useGenerateWorkstationBackgroundMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: WorkstationBgGeneratePayload) => generateWorkstationBackground(payload),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.meta }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.adminSettings }),
      ]);
    },
  });
}

export function useCaCertsQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.caCerts, queryFn: fetchCaCerts });
}

export function useUploadCaCertMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: uploadCaCert,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.caCerts });
    },
  });
}

export function useDeleteCaCertMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (certId: string) => deleteCaCert(certId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.caCerts });
    },
  });
}

export function useAdminDiagnosticsQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.adminDiagnostics,
    queryFn: fetchAdminDiagnostics,
  });
}

export function useAiPresetsQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.aiPresets,
    queryFn: fetchAiPresets,
  });
}

export function useTestAiProviderMutation() {
  return useMutation({
    mutationFn: (payload: AiProviderProbePayload) => testAiProvider(payload),
  });
}

export function useDiscoverAiModelsMutation() {
  return useMutation({
    mutationFn: (payload: AiProviderProbePayload) => discoverAiModels(payload),
  });
}

export function useRotateSshHostKeyMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: rotateSshHostKey,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.adminDiagnostics }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.auditVerify }),
      ]);
    },
  });
}

export function useRotateSshCaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: rotateSshCa,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.adminDiagnostics }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.auditVerify }),
      ]);
    },
  });
}

export function useUsersQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.users, queryFn: fetchUsers });
}

export function useCreateUserMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: UserCreatePayload) => createUser(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.users });
    },
  });
}

export function useUpdateUserMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ username, payload }: { username: string; payload: UserUpdatePayload }) =>
      updateUser(username, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.users });
    },
  });
}

export function useDeleteUserMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (username: string) => deleteUser(username),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.users });
    },
  });
}

export function useResetUserMfaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (username: string) => resetUserMfa(username),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.users });
    },
  });
}

export function useChangeMyPasswordMutation() {
  return useMutation({
    mutationFn: changeMyPassword,
  });
}

export function usePasskeysQuery(username: string, enabled = true) {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.passkeys(username),
    queryFn: () => listPasskeys(username),
    enabled: enabled && Boolean(username),
  });
}

export function useDeletePasskeyMutation(username: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (credId: string) => deletePasskey(credId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: AIRLOCK_QUERY_KEYS.passkeys(username),
      });
    },
  });
}

export function useUpsertAuthProviderMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: AuthProviderConfig) => upsertAuthProvider(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.providers });
    },
  });
}

export function useCreateAssetNodeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: AssetTreeNode) => createAssetNode(payload),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.assetTree }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.assets }),
      ]);
    },
  });
}

export function useUpdateAssetNodeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ nodeId, payload }: { nodeId: string; payload: Partial<AssetTreeNode> }) =>
      updateAssetNode(nodeId, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.assetTree });
    },
  });
}

export function useDeleteAssetNodeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (nodeId: string) => deleteAssetNode(nodeId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.assetTree }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.assets }),
      ]);
    },
  });
}

export function useCreateAssetMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: AssetItem) => createAsset(payload),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.assets }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.topology }),
      ]);
    },
  });
}

export function useUpdateAssetMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ assetId, payload }: { assetId: string; payload: Partial<AssetItem> }) =>
      updateAsset(assetId, payload),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.assets }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.topology }),
      ]);
    },
  });
}

export function useDeleteAssetMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (assetId: string) => deleteAsset(assetId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.assets }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.topology }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.accounts }),
      ]);
    },
  });
}

export function useAssetConnectProfileQuery(assetId: string) {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.assetConnectProfile(assetId),
    queryFn: () => fetchAssetConnectProfile(assetId),
    enabled: Boolean(assetId),
  });
}

export function useCreateVaultAccountMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: VaultAccountCreatePayload) => createVaultAccount(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.accounts });
    },
  });
}

export function useUpdateVaultAccountMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      accountId,
      payload,
    }: {
      accountId: string;
      payload: VaultAccountUpdatePayload;
    }) => updateVaultAccount(accountId, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.accounts });
    },
  });
}

export function useDeleteVaultAccountMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (accountId: string) => deleteVaultAccount(accountId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.accounts });
    },
  });
}

export function useRotateVaultAccountMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (accountId: string) => rotateVaultAccount(accountId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.accounts }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.rotations }),
      ]);
    },
  });
}

export function useIssueDynamicDbLeaseMutation() {
  return useMutation({
    mutationFn: ({ role, ttlSeconds }: { role: string; ttlSeconds?: number }) =>
      issueDynamicDbLease(role, ttlSeconds),
  });
}

export function usePoliciesQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.policies, queryFn: fetchAllPolicies });
}

export function useUpsertPolicyMutations() {
  const queryClient = useQueryClient();
  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.policies });
  };
  return {
    upsertAssetPermission: useMutation({ mutationFn: upsertAssetPermission, onSuccess: invalidate }),
    upsertLoginAcl: useMutation({ mutationFn: upsertLoginAcl, onSuccess: invalidate }),
    upsertAccessAcl: useMutation({ mutationFn: upsertAccessAcl, onSuccess: invalidate }),
    upsertCommandAcl: useMutation({ mutationFn: upsertCommandAcl, onSuccess: invalidate }),
    upsertClipboardAcl: useMutation({ mutationFn: upsertClipboardAcl, onSuccess: invalidate }),
    upsertFileAcl: useMutation({ mutationFn: upsertFileAcl, onSuccess: invalidate }),
    deletePolicyAcl: useMutation({
      mutationFn: ({ kind, aclId }: { kind: PolicyAclKind; aclId: string }) =>
        deletePolicyAcl(kind, aclId),
      onSuccess: invalidate,
    }),
  };
}

export function useActiveSessionsQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.activeSessions,
    queryFn: fetchActiveSessions,
    refetchInterval: 2500,
    refetchOnWindowFocus: true,
  });
}

export function usePauseSessionExitMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ sessionId, extraSeconds }: { sessionId: string; extraSeconds?: number }) =>
      pauseSessionExit(sessionId, extraSeconds),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.activeSessions });
    },
  });
}

export function useUnlockSessionGuardMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) => unlockSessionGuard(sessionId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.activeSessions }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.auditEvents }),
      ]);
    },
  });
}

export function useEmergencyStopSessionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      sessionId,
      confirm_ot_kill,
      reason,
    }: {
      sessionId: string;
      confirm_ot_kill: boolean;
      reason: string;
    }) => emergencyStopSession(sessionId, { confirm_ot_kill, reason }),
    onSuccess: async (_data, variables) => {
      queryClient.setQueryData<ActiveSessionGuardItem[]>(
        AIRLOCK_QUERY_KEYS.activeSessions,
        (prev) => (prev ? prev.filter((s) => s.session_id !== variables.sessionId) : prev)
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.activeSessions }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.auditEvents }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.guestShares }),
      ]);
    },
  });
}

export function useSoftFreezeSessionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ sessionId, reason }: { sessionId: string; reason?: string }) =>
      softFreezeSession(sessionId, reason),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.activeSessions }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.sessionAlerts }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.auditEvents }),
      ]);
    },
  });
}

export function useExtendSessionWindowMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ sessionId, extraMinutes }: { sessionId: string; extraMinutes?: number }) =>
      extendSessionWindow(sessionId, extraMinutes),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.activeSessions }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.auditEvents }),
      ]);
    },
  });
}

export function useSimulateLiveGlassMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (preset: LiveGlassDemoPreset) => simulateLiveGlassSession(preset),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.activeSessions }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.auditEvents }),
      ]);
    },
  });
}

export function useAuditEventsQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.auditEvents, queryFn: fetchAuditEvents });
}

export function useStorageFilesQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.storageFiles, queryFn: fetchStorageFiles });
}

export function useGuestSharesQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.guestShares, queryFn: listGuestShares });
}

export function useCreateGuestShareMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createGuestShare,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.guestShares });
    },
  });
}

export function useRevokeGuestShareMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (shareId: string) => revokeGuestShare(shareId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.guestShares });
    },
  });
}

// --- Wave 2 (v2.3.0): airlock-edge Connectors ---

export function useEdgeNodesQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.edgeNodes, queryFn: fetchEdgeNodes });
}

export function useCreateEdgeNodeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: EdgeNodeCreatePayload) => createEdgeNode(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.edgeNodes });
    },
  });
}

export function useRotateEdgeNodeTokenMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (nodeId: string) => rotateEdgeNodeToken(nodeId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.edgeNodes });
    },
  });
}

export function useRevokeEdgeNodeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (nodeId: string) => revokeEdgeNode(nodeId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.edgeNodes });
    },
  });
}

export function useDeleteEdgeNodeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (nodeId: string) => deleteEdgeNode(nodeId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.edgeNodes });
    },
  });
}

// --- Wave 2 (v2.3.0): SCIM 2.0 Provisioning & Instant Kill-Switch ---

export function useScimTokensQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.scimTokens, queryFn: fetchScimTokens });
}

export function useCreateScimTokenMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (label: string) => createScimToken(label),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.scimTokens });
    },
  });
}

export function useDeleteScimTokenMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (tokenId: string) => deleteScimToken(tokenId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.scimTokens });
    },
  });
}

export function useScimGroupsQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.scimGroups, queryFn: fetchScimGroups });
}

export function useUpsertScimGroupMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ScimGroupUpsertPayload) => upsertScimGroup(payload),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.scimGroups }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.users }),
      ]);
    },
  });
}

export function useDeleteScimGroupMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (groupId: string) => deleteScimGroup(groupId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.scimGroups });
    },
  });
}

export function useTriggerInstantOffboardMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (username: string) => triggerInstantOffboard(username),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.users }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.sessions }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.activeSessions }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.jitRequests }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.scimGroups }),
      ]);
    },
  });
}

// --- Wave 2 (v2.3.0): Read-Only OT & CMDB Importers ---

export function useImporterSourcesQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.importerSources, queryFn: fetchImporterSources });
}

export function useImportRunsQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.importRuns, queryFn: fetchImportRuns });
}

export function usePreviewAssetImportMutation() {
  return useMutation({
    mutationFn: previewAssetImport,
  });
}

export function useCommitAssetImportMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: commitAssetImport,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.importRuns }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.assets }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.assetTree }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.topology }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.board }),
      ]);
    },
  });
}

// --- Wave 3 (v2.4.0): FIPS 140-3, SFTP AV/CDR, DB Wire Proxy, Fleet Dashboard ---

export function useFipsStatusQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.fipsStatus, queryFn: fetchFipsStatus });
}

export function useRunFipsSelfTestMutation() {
  return useMutation({ mutationFn: runFipsSelfTest });
}

export function useSftpAvConfigQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.sftpAvConfig, queryFn: fetchSftpAvConfig });
}

export function useUpdateSftpAvConfigMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: SftpAvConfigItem) => updateSftpAvConfig(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.sftpAvConfig });
    },
  });
}

export function useTestSftpAvScanMutation() {
  return useMutation({ mutationFn: testSftpAvScan });
}

export function useDbWireSessionsQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.dbWireSessions, queryFn: fetchDbWireSessions });
}

export function useCreateDbWireSessionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: DbWireSessionCreatePayload) => createDbWireSession(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.dbWireSessions });
    },
  });
}

export function useStopDbWireSessionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) => stopDbWireSession(sessionId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.dbWireSessions });
    },
  });
}

export function useFleetSummaryQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.fleetSummary, queryFn: fetchFleetSummary });
}

export function useFleetNodesQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.fleetNodes, queryFn: fetchFleetNodes });
}

export function useCreateFleetNodeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: FleetNodeCreatePayload) => createFleetNode(payload),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.fleetNodes }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.fleetSummary }),
      ]);
    },
  });
}

export function useDeleteFleetNodeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (nodeId: string) => deleteFleetNode(nodeId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.fleetNodes }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.fleetSummary }),
      ]);
    },
  });
}

export function usePollFleetNodeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (nodeId: string) => pollFleetNode(nodeId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.fleetNodes }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.fleetSummary }),
      ]);
    },
  });
}

export function usePollAllFleetNodesMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: pollAllFleetNodes,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.fleetNodes }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.fleetSummary }),
      ]);
    },
  });
}

// --- Vertical Business Sites (/api/v1/solutions) ---

export function useSolutionsQuery() {
  return useQuery({ queryKey: AIRLOCK_QUERY_KEYS.solutions, queryFn: fetchSolutions });
}

export function useSolutionDetailQuery(
  slug: string,
  initialData?: Awaited<ReturnType<typeof fetchSolutionDetail>> | null
) {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.solutionDetail(slug),
    queryFn: () => fetchSolutionDetail(slug),
    enabled: Boolean(slug),
    initialData: initialData ?? undefined,
  });
}

export function useSubmitSolutionLeadMutation(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: SolutionLeadCreatePayload) => submitSolutionLead(slug, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.solutionLeads });
    },
  });
}

export function useSolutionLeadsQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.solutionLeads,
    queryFn: fetchSolutionLeads,
  });
}

export function useUpdateSolutionLeadStatusMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ leadId, status }: { leadId: string; status: SolutionLeadStatus }) =>
      updateSolutionLeadStatus(leadId, status),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.solutionLeads });
    },
  });
}

export function useOTL7SessionsQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.otL7Sessions,
    queryFn: fetchOTL7Sessions,
  });
}

export function useStartOTL7SessionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      protocol: OTProtocolKind;
      target_host: string;
      target_port: number;
      zone?: string;
      read_only?: boolean;
    }) => startOTL7Session(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.otL7Sessions });
    },
  });
}

export function useStopOTL7SessionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) => stopOTL7Session(sessionId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.otL7Sessions });
    },
  });
}

export function useInspectOTL7Mutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      protocol: OTProtocolKind;
      preset?: string;
      payload_hex?: string;
      read_only?: boolean;
      zone?: string;
    }) => inspectOTL7Frame(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.auditEvents });
    },
  });
}

export function useOtL7LiveProbeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: OTLiveProbePayload) => runOtL7LiveProbe(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.auditEvents });
    },
  });
}

export function useKMSStatusQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.kmsStatus,
    queryFn: fetchKMSStatus,
  });
}

export function useKMSRoundtripMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: runKMSRoundtripTest,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.kmsStatus }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.auditEvents }),
      ]);
    },
  });
}

export function useTicketsQuery(status = "all", query = "") {
  return useQuery({
    queryKey: [...AIRLOCK_QUERY_KEYS.tickets, status, query],
    queryFn: () => fetchTickets(status, query),
  });
}

export function useCreateTicketMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createTicketApi,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.tickets });
    },
  });
}

export function useCloseTicketMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      ticketRef,
      comment,
      session_summary,
    }: {
      ticketRef: string;
      comment?: string;
      session_summary?: string;
    }) => closeTicketApi(ticketRef, { comment, session_summary }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.tickets });
    },
  });
}

export function useTestItsmMutation() {
  return useMutation({
    mutationFn: testItsmProviderApi,
  });
}

export function useNotificationDeliveriesQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.notificationDeliveries,
    queryFn: fetchNotificationDeliveriesApi,
  });
}

export function useSendTestEmailMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (toEmail: string) => sendTestNotificationEmailApi(toEmail),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.notificationDeliveries });
    },
  });
}

export function useSendTestNtfyMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload?: { topic?: string; message?: string }) => sendTestNtfyPushApi(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.notificationDeliveries });
    },
  });
}

export function useSessionAlertsQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.sessionAlerts,
    queryFn: fetchSessionAlertsApi,
  });
}

export function useConciergeStatusQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.conciergeStatus,
    queryFn: fetchConciergeStatus,
  });
}

export function useConciergeThreadsQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.conciergeThreads,
    queryFn: fetchConciergeThreads,
  });
}

export function useConciergeThreadDetailQuery(threadId: string) {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.conciergeThreadDetail(threadId),
    queryFn: () => fetchConciergeThreadDetail(threadId),
    enabled: Boolean(threadId),
  });
}

export function useCreateConciergeThreadMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { specialist: ConciergeSpecialistId; title: string }) =>
      createConciergeThread(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.conciergeThreads });
    },
  });
}

export function useDeleteConciergeThreadMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (threadId: string) => deleteConciergeThread(threadId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.conciergeThreads });
    },
  });
}

export function useSendConciergeMessageMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ threadId, content }: { threadId: string; content: string }) =>
      sendConciergeMessage(threadId, content),
    onSuccess: async (_, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.conciergeThreads }),
        queryClient.invalidateQueries({
          queryKey: AIRLOCK_QUERY_KEYS.conciergeThreadDetail(variables.threadId),
        }),
      ]);
    },
  });
}

export function useConfirmConciergeActionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ actionId }: { actionId: string; threadId: string }) =>
      confirmConciergeAction(actionId),
    onSuccess: async (_, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: AIRLOCK_QUERY_KEYS.conciergeThreadDetail(variables.threadId),
        }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.tickets }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.jitRequests }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.workflows }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.policies }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.guestShares }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.notificationDeliveries }),
      ]);
    },
  });
}

export function useRejectConciergeActionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ actionId }: { actionId: string; threadId: string }) =>
      rejectConciergeAction(actionId),
    onSuccess: async (_, variables) => {
      await queryClient.invalidateQueries({
        queryKey: AIRLOCK_QUERY_KEYS.conciergeThreadDetail(variables.threadId),
      });
    },
  });
}

export function useAdminLabsQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.adminLabs,
    queryFn: fetchAdminLabs,
  });
}

async function invalidateLabControlCaches(queryClient: ReturnType<typeof useQueryClient>) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.adminLabs }),
    queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.topology }),
    queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.assets }),
    queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.assetTree }),
    queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.accounts }),
    queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.workflows }),
    queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.policies }),
  ]);
}

export function useActivateAdminLabMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ labId, presetId }: { labId: string; presetId?: string | null }) =>
      activateAdminLab(labId, presetId),
    onSuccess: async () => {
      await invalidateLabControlCaches(queryClient);
    },
  });
}

export function useDeactivateAdminLabMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (labId: string) => deactivateAdminLab(labId),
    onSuccess: async () => {
      await invalidateLabControlCaches(queryClient);
    },
  });
}

export function useUpdateAdminLabConfigMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      labId,
      parameters,
      pam_overrides,
      endpoint_url,
    }: {
      labId: string;
      parameters?: Record<string, unknown>;
      pam_overrides?: Partial<LabPamOverrides>;
      endpoint_url?: string;
    }) => updateAdminLabConfig(labId, { parameters, pam_overrides, endpoint_url }),
    onSuccess: async () => {
      await invalidateLabControlCaches(queryClient);
    },
  });
}

export function useApplyAdminLabPresetMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ labId, presetId }: { labId: string; presetId: string }) =>
      applyAdminLabPreset(labId, presetId),
    onSuccess: async () => {
      await invalidateLabControlCaches(queryClient);
    },
  });
}

export function useLoadAdminLabProfileMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (profileId: string) => loadAdminLabProfile(profileId),
    onSuccess: async () => {
      await invalidateLabControlCaches(queryClient);
    },
  });
}

export function useSaveAdminLabProfileMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      id?: string;
      name: string;
      description?: string;
      labs?: Record<string, LabProfileLabEntry>;
    }) => saveAdminLabProfile(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.adminLabs });
    },
  });
}

export function useDeleteAdminLabProfileMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (profileId: string) => deleteAdminLabProfile(profileId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.adminLabs });
    },
  });
}
