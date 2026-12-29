import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { uuidv7 } from "../../../shared/id";
import type { DayTypeChoice, SupplementNutrients } from "../../../shared/nutrition/schemas";
import {
  applyNutritionSettingsPatch,
  type NutritionSettings,
  type NutritionSettingsPatch,
} from "../../../shared/nutrition/settings";
import { dayStatus } from "../../../shared/nutrition/summary";
import type {
  NutritionDayDto,
  SupplementDto,
  SupplementEntryDto,
} from "../../../shared/nutrition/types";
import { zonedInstant } from "../../../shared/schedule";
import { isoInZone, localDate } from "../../../shared/time";
import { api, deviceTimeZone, queueWrite } from "../../lib/api";

// Meals are written by Claude (MCP), so these queries refetch when the app comes back into focus.

export const nkeys = {
  all: ["nutrition"] as const,
  day: (date: string) => ["nutrition", "day", date] as const,
  settings: ["nutrition", "settings"] as const,
  supplements: ["nutrition", "supplements"] as const,
};

export const todayLocal = () => localDate(Date.now(), deviceTimeZone());

export const nutritionDayQuery = (date: string) =>
  queryOptions({
    queryKey: nkeys.day(date),
    queryFn: () => api<NutritionDayDto>(`/nutrition/day?date=${date}`),
    // Claude logs meals from outside the app: refetch on every open and focus (cache shows first).
    staleTime: 0,
  });
export const useNutritionDay = (date: string) => useQuery(nutritionDayQuery(date));

export const useNutritionSettings = () =>
  useQuery({
    queryKey: nkeys.settings,
    queryFn: () => api<NutritionSettings>("/nutrition/settings"),
  });

function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: nkeys.all });
    qc.invalidateQueries({ queryKey: ["home"] });
  };
}

export function useSetDayType(date: string) {
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (type: DayTypeChoice) =>
      queueWrite(`/nutrition/day/${date}/type`, { method: "PUT", body: { type } }),
    onMutate: (type) => {
      // Optimistic for a manual choice; "auto" is resolved by the server once the write is sent.
      if (type === "auto") return;
      qc.setQueryData<NutritionDayDto>(nkeys.day(date), (d) =>
        d ? { ...d, dayType: type, dayTypeSource: "manual" } : d,
      );
    },
    onSettled: invalidate,
  });
}

export function useUpdateNutritionSettings() {
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (patch: NutritionSettingsPatch) =>
      queueWrite("/nutrition/settings", { method: "PATCH", body: patch }),
    onMutate: (patch) =>
      qc.setQueryData<NutritionSettings>(nkeys.settings, (s) =>
        s ? applyNutritionSettingsPatch(s, patch) : s,
      ),
    onSettled: invalidate,
  });
}

// ---------- supplements ----------

export const supplementsQuery = queryOptions({
  queryKey: nkeys.supplements,
  queryFn: () => api<SupplementDto[]>("/supplements"),
  staleTime: 0,
});
export const useSupplements = () => useQuery(supplementsQuery);

/** Changes to the user's list, optimistic and queued. */
export function useEditSupplements() {
  const qc = useQueryClient();
  const write = useMutation({
    mutationFn: (v: {
      method: "POST" | "PATCH" | "DELETE";
      path: string;
      body?: unknown;
      patch: (list: SupplementDto[]) => SupplementDto[];
    }) => queueWrite(v.path, { method: v.method, body: v.body }),
    onMutate: async ({ patch }) => {
      await qc.cancelQueries({ queryKey: nkeys.supplements });
      qc.setQueryData<SupplementDto[]>(nkeys.supplements, (l) => patch(l ?? []));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: nkeys.supplements }),
  });
  type Fields = { name: string; nutrients: SupplementNutrients };
  return {
    create(f: Fields, id = uuidv7()) {
      const s = { id, ...f };
      write.mutate({ method: "POST", path: "/supplements", body: s, patch: (l) => [...l, s] });
    },
    update(id: string, f: Fields) {
      write.mutate({
        method: "PATCH",
        path: `/supplements/${id}`,
        body: f,
        patch: (l) => l.map((s) => (s.id === id ? { ...s, ...f } : s)),
      });
    },
    remove(id: string) {
      write.mutate({
        method: "DELETE",
        path: `/supplements/${id}`,
        patch: (l) => l.filter((s) => s.id !== id),
      });
    },
  };
}

/** Takes a supplement on `date` (now, or noon of a past day) or undoes one; the totals follow. */
export function useTakeSupplement(date: string) {
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  const write = useMutation({
    mutationFn: (v: {
      request: () => Promise<void>;
      patch: (l: SupplementEntryDto[]) => SupplementEntryDto[];
    }) => v.request(),
    onMutate: async ({ patch }) => {
      await qc.cancelQueries({ queryKey: nkeys.day(date) });
      qc.setQueryData<NutritionDayDto>(nkeys.day(date), (d) => {
        if (!d) return d;
        const supplements = patch(d.supplements);
        return { ...d, supplements, ...dayStatus(d.meals, supplements, d.targets) };
      });
    },
    onSettled: invalidate,
  });
  return {
    take(s: SupplementDto) {
      const id = uuidv7();
      const tz = deviceTimeZone();
      const at = date === todayLocal() ? Date.now() : zonedInstant(date, "12:00", tz);
      write.mutate({
        request: () =>
          queueWrite("/supplements/entries", {
            body: { id, supplementId: s.id, time: isoInZone(at, tz) },
          }),
        patch: (l) => [
          ...l,
          {
            id,
            supplementId: s.id,
            name: s.name,
            nutrients: s.nutrients,
            count: 1,
            takenAt: at,
            localDate: date,
            source: "app",
          },
        ],
      });
    },
    undo(id: string) {
      write.mutate({
        request: () => queueWrite(`/supplements/entries/${id}`, { method: "DELETE" }),
        patch: (l) => l.filter((e) => e.id !== id),
      });
    },
  };
}
