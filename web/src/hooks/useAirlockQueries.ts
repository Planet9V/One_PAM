"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  evaluateCommand,
  fetchBoardBlueprint,
  fetchHealth,
  fetchMeta,
  fetchSearchStatus,
  fetchSessions,
  fetchTopology,
  reindexSearch,
  searchAirlock,
  SearchScope,
} from "@/lib/api";

export const AIRLOCK_QUERY_KEYS = {
  health: ["airlock", "health"] as const,
  meta: ["airlock", "meta"] as const,
  topology: ["airlock", "topology"] as const,
  board: ["airlock", "board"] as const,
  searchStatus: ["airlock", "search-status"] as const,
  sessions: ["airlock", "sessions"] as const,
};

export function useHealthQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.health,
    queryFn: fetchHealth,
    refetchInterval: 30_000,
  });
}

export function useMetaQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.meta,
    queryFn: fetchMeta,
  });
}

export function useTopologyQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.topology,
    queryFn: fetchTopology,
  });
}

export function useBoardBlueprintQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.board,
    queryFn: fetchBoardBlueprint,
  });
}

export function useSearchStatusQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.searchStatus,
    queryFn: fetchSearchStatus,
  });
}

export function useSessionsQuery() {
  return useQuery({
    queryKey: AIRLOCK_QUERY_KEYS.sessions,
    queryFn: fetchSessions,
  });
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
