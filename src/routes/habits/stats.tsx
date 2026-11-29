import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import type { CSSProperties } from "react";
import type { HabitStatsDto } from "../../../shared/habits/types";
import { bucketOf, type Period } from "../../../shared/metrics/periods";
import { METRICS } from "../../../shared/metrics/registry";
import { addDays, weekRange } from "../../../shared/time";
import { useVariant } from "../../dev/variants";
import { HabitGlyph } from "../../features/habits/look";
import { useMetrics } from "../../features/stats/api";
import { MetricSection } from "../../features/stats/MetricSection";
import { StatsScreen } from "../../features/stats/PeriodBar";
import { usePeriod } from "../../features/stats/period";
import { api } from "../../lib/api";
import { fmtAxis, fmtDay } from "../../lib/format";
import { Heatmap } from "../../ui/charts/Heatmap";
import { cx } from "../../ui/cx";
import { SectionLabel } from "../../ui/Row";

export const Route = createFileRoute("/habits/stats")({ component: HabitStats });

// Variant `habits.stats`: `calendars` (a calendar per habit in its color) or `matrix` (one row per
// habit, a cell per day — per week or month in longer periods — shaded in its color).

const IDS = [METRICS.habitsAttainment.id];
const pct = (v: number) => `${Math.round(v * 100)}`;

const useHabitStats = (p: Period) =>
  useQuery({
    queryKey: ["stats", "habits", p.from, p.to],
    queryFn: () => api<HabitStatsDto>(`/habits/stats?from=${p.from}&to=${p.to}`),
    placeholderData: keepPreviousData,
  });

type HabitStat = HabitStatsDto["habits"][number];

/** The habit's color as the accent (calendars) and as --hc. */
const colorStyle = (h: HabitStat) =>
  ({ "--accent": `var(--h-${h.color})`, "--hc": `var(--h-${h.color})` }) as CSSProperties;

/** The habit's color over the surface by how much of a unit was done. */
const shade = (done: number) =>
  done <= 0
    ? "var(--color-surface)"
    : `color-mix(in oklab, var(--hc) ${Math.round(25 + Math.min(1, done) * 75)}%, var(--color-surface))`;

/** A weekly habit: one square per week, shaded by how much of the goal was done. */
function Weeks({ h }: { h: HabitStat }) {
  return (
    <div className="flex flex-wrap gap-1">
      {h.units.map((u) => (
        <span
          key={u.date}
          title={u.date}
          className="size-4 rounded-sm"
          style={{ background: shade(u.done) }}
        />
      ))}
    </div>
  );
}

function Head({ h }: { h: HabitStat }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <span className="num text-[28px] leading-none font-semibold">
        {h.completion === null ? "–" : pct(h.completion)}
      </span>
      <span className="text-[15px] text-ink-2">%</span>
      <span className="num ml-auto text-[13px] text-ink-2">
        {h.streak.current} · best {h.streak.best}
      </span>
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
    <section className="mt-2" style={colorStyle(h)}>
      <SectionLabel>{h.name}</SectionLabel>
      <Head h={h} />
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

/**
 * One cell per bucket of the period (days for a week or month). A weekly habit's cell spans its
 * week's days. A cell is the mean share done of the units in it; no cell when nothing was due.
 */
function cells(h: HabitStat, p: Period): { col: number; span: number; done: number }[] {
  const index = new Map(p.buckets.map((b, i) => [b, i]));
  if (h.period === "week" && p.bucket === "day") {
    return h.units.flatMap((u) => {
      const { start } = weekRange(u.date);
      // Dates as strings: the later of the week start and the period start, the earlier of the ends.
      const col = index.get([start, p.from].sort()[1] as string);
      const end = index.get([u.date, p.to].sort()[0] as string);
      return col === undefined || end === undefined
        ? []
        : [{ col, span: end - col + 1, done: u.done }];
    });
  }
  const sums = new Map<number, { n: number; done: number }>();
  for (const u of h.units) {
    const col = index.get(bucketOf(u.date, p.bucket));
    if (col === undefined) continue;
    const s = sums.get(col) ?? { n: 0, done: 0 };
    sums.set(col, { n: s.n + 1, done: s.done + u.done });
  }
  return [...sums].map(([col, s]) => ({ col, span: 1, done: s.done / s.n }));
}

function Matrix({ habits, p }: { habits: HabitStat[]; p: Period }) {
  const grid: CSSProperties = {
    gridTemplateColumns: `repeat(${p.buckets.length}, minmax(0, 1fr))`,
  };
  return (
    <section className="mt-6">
      {habits.map((h) => (
        <div key={h.id} style={colorStyle(h)} className="py-2">
          <div className="flex items-center gap-2">
            <span className="text-(--hc)">
              <HabitGlyph h={h} className="size-5 text-[16px]" />
            </span>
            <span className={cx("min-w-0 flex-1 truncate text-[15px]", h.archived && "text-ink-3")}>
              {h.name}
            </span>
            <span className="num text-[15px] font-semibold">
              {h.completion === null ? "–" : `${pct(h.completion)}%`}
            </span>
            <span className="num w-12 text-right text-[12px] text-ink-2">
              {h.streak.current}/{h.streak.best}
            </span>
          </div>
          <div className="mt-1.5 grid h-5 gap-px" style={grid}>
            {cells(h, p).map((c) => (
              <span
                key={c.col}
                className="rounded-[2px]"
                style={{ gridColumn: `${c.col + 1} / span ${c.span}`, background: shade(c.done) }}
              />
            ))}
          </div>
        </div>
      ))}
      <div className="num mt-1 flex justify-between text-[11px] text-ink-3">
        <span>{fmtAxis(p.buckets[0] as string, p.bucket)}</span>
        <span>streak / best</span>
        <span>{fmtAxis(p.buckets.at(-1) as string, p.bucket)}</span>
      </div>
    </section>
  );
}

/** How much of the planned habits got done: overall per day, and per habit with its streak. */
function HabitStats() {
  const { period: p, today } = usePeriod();
  const rows = useMetrics(IDS, p).data?.rows ?? [];
  const habits = useHabitStats(p).data?.habits ?? [];
  const layout = useVariant("habits.stats", { calendars: "calendars", matrix: "matrix" } as const);
  return (
    <StatsScreen tone="habits" back="/habits" title="Habits">
      <MetricSection
        def={METRICS.habitsAttainment}
        rows={rows}
        p={p}
        today={today}
        unit="%"
        format={(v) => String(Math.round(v))}
      />
      {layout === "matrix" ? (
        <Matrix habits={habits} p={p} />
      ) : (
        habits.map((h) => <HabitSection key={h.id} h={h} p={p} today={today} />)
      )}
    </StatsScreen>
  );
}
