import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import type { HabitStatsDto } from "../../../shared/habits/types";
import type { Period } from "../../../shared/metrics/periods";
import { METRICS } from "../../../shared/metrics/registry";
import { addDays } from "../../../shared/time";
import { useMetrics } from "../../features/stats/api";
import { MetricSection } from "../../features/stats/MetricSection";
import { StatsScreen } from "../../features/stats/PeriodBar";
import { usePeriod } from "../../features/stats/period";
import { api } from "../../lib/api";
import { fmtDay } from "../../lib/format";
import { Heatmap } from "../../ui/charts/Heatmap";
import { cx } from "../../ui/cx";
import { SectionLabel } from "../../ui/Row";

export const Route = createFileRoute("/habits/stats")({ component: HabitStats });

const IDS = [METRICS.habitsAttainment.id];
const pct = (v: number) => `${Math.round(v * 100)}`;

const useHabitStats = (p: Period) =>
  useQuery({
    queryKey: ["stats", "habits", p.from, p.to],
    queryFn: () => api<HabitStatsDto>(`/habits/stats?from=${p.from}&to=${p.to}`),
    placeholderData: keepPreviousData,
  });

type HabitStat = HabitStatsDto["habits"][number];

/** A weekly habit: one square per week, shaded by how much of the goal was done. */
function Weeks({ h }: { h: HabitStat }) {
  return (
    <div className="flex flex-wrap gap-1">
      {h.units.map((u) => (
        <span
          key={u.date}
          title={u.date}
          className={cx("size-4 rounded-sm", u.done >= 1 ? "bg-ok" : "bg-surface")}
          style={
            u.done > 0 && u.done < 1
              ? {
                  background: `color-mix(in oklab, var(--color-ok) ${Math.round(u.done * 70)}%, var(--color-surface))`,
                }
              : undefined
          }
        />
      ))}
    </div>
  );
}

function HabitSection({ h, p, today }: { h: HabitStat; p: Period; today: string }) {
  const byDate = new Map(h.units.map((u) => [u.date, u.done]));
  const days = p.bucket === "day" && h.period === "day";
  const values = days
    ? Array.from({ length: p.buckets.length }, (_, i) => byDate.get(addDays(p.from, i)) ?? null)
    : [];
  return (
    <section className="mt-2">
      <SectionLabel>{h.name}</SectionLabel>
      <div className="flex items-baseline gap-1.5">
        <span className="num text-[28px] leading-none font-semibold">
          {h.completion === null ? "–" : pct(h.completion)}
        </span>
        <span className="text-[15px] text-ink-2">%</span>
        <span className="num ml-auto text-[13px] text-ink-2">
          {h.streak.current} · best {h.streak.best}
        </span>
      </div>
      <div className="mt-3">
        {days ? (
          <Heatmap
            from={p.from}
            values={values}
            max={1}
            today={today}
            readout={(i) => {
              if (i === null) return null;
              const v = values[i];
              return `${fmtDay(addDays(p.from, i))} · ${v === null || v === undefined ? "–" : `${pct(v)}%`}`;
            }}
          />
        ) : (
          h.period === "week" && <Weeks h={h} />
        )}
      </div>
    </section>
  );
}

/** How much of the planned habits got done: overall per day, and per habit with its streak. */
function HabitStats() {
  const { period: p, today } = usePeriod();
  const rows = useMetrics(IDS, p).data?.rows ?? [];
  const stats = useHabitStats(p).data;
  return (
    <StatsScreen back="/habits" title="Habits">
      <MetricSection
        def={METRICS.habitsAttainment}
        rows={rows}
        p={p}
        today={today}
        unit="%"
        format={(v) => String(Math.round(v))}
      />
      {stats?.habits.map((h) => (
        <HabitSection key={h.id} h={h} p={p} today={today} />
      ))}
    </StatsScreen>
  );
}
