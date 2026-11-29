import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { WhoopStatusDto, WhoopSyncDto } from "../../../shared/whoop/types";
import { api, apiNow } from "../../lib/api";

// WHOOP syncs on demand: the sync talks to WHOOP, so it needs a connection and is not queued in the
// outbox (like registering a device for push).

const key = ["whoop", "status"] as const;

export const useWhoopStatus = () =>
  useQuery({ queryKey: key, queryFn: () => api<WhoopStatusDto>("/whoop/status") });

/** Pulls new WHOOP data, then refetches everything (wake times, energy, naps change). */
export function useWhoopSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiNow<WhoopSyncDto>("/whoop/sync", "POST"),
    onSettled: () => qc.invalidateQueries(),
  });
}

export function useWhoopDisconnect() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiNow("/whoop", "DELETE"),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}

/** Connecting leaves the app for WHOOP's login and comes back to Settings. */
export const connectWhoop = () => {
  window.location.href = "/api/whoop/connect";
};
