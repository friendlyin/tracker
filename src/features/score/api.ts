import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  applyScoreSettingsPatch,
  type BlockKey,
  type ScoreSettings,
  type ScoreSettingsPatch,
} from "../../../shared/score/settings";
import type { WeekScoreDto, WeekSummaryDto } from "../../../shared/score/types";
import { api, queueWrite } from "../../lib/api";

// The weekly score is read-only: it follows the other features' data. It refetches with everything
// else once queued writes have synced.

export const skeys = {
  all: ["score"] as const,
  week: (week?: string) => ["score", "week", week ?? "now"] as const,
  weeks: (from: string, to: string) => ["score", "weeks", from, to] as const,
  settings: ["score", "settings"] as const,
};

export const useWeekScore = (week?: string) =>
  useQuery({
    queryKey: skeys.week(week),
    queryFn: () => api<WeekScoreDto>(week ? `/score/week?week=${week}` : "/score/week"),
    placeholderData: keepPreviousData,
  });

export const useWeekScores = (from: string, to: string) =>
  useQuery({
    queryKey: skeys.weeks(from, to),
    queryFn: () => api<WeekSummaryDto[]>(`/score/weeks?from=${from}&to=${to}`),
    placeholderData: keepPreviousData,
  });

export const useScoreSettings = () =>
  useQuery({ queryKey: skeys.settings, queryFn: () => api<ScoreSettings>("/score/settings") });

export function useUpdateScoreSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: ScoreSettingsPatch) =>
      queueWrite("/score/settings", { method: "PATCH", body: patch }),
    onMutate: (patch) => {
      qc.setQueryData<ScoreSettings>(skeys.settings, (s) =>
        s ? applyScoreSettingsPatch(s, patch) : s,
      );
    },
    onError: () => qc.invalidateQueries({ queryKey: skeys.all }),
  });
}

export const BLOCK_LABEL: Record<BlockKey, string> = {
  kcal: "Calories",
  protein: "Protein",
  water: "Water",
  sets: "Sets",
  focus: "Deep focus",
  habits: "Habits",
};
