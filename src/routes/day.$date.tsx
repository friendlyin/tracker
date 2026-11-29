import { createFileRoute, Link, type LinkProps } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { METRICS } from "../../shared/metrics/registry";
import { addDays } from "../../shared/time";
import { useVariant } from "../dev/variants";
import { todayLocal } from "../features/nutrition/api";
import { useDayStats } from "../features/stats/api";
import { fmtDay, fmtInt, fmtSets } from "../lib/format";
import { cx } from "../ui/cx";
import { ChevronIcon } from "../ui/icons";
import { ProgressBar } from "../ui/ProgressBar";
import { SectionLabel } from "../ui/Row";
import { Screen } from "../ui/Screen";
import { type Tone, useToneOf } from "../ui/tone";

export const Route = createFileRoute("/day/$date")({ component: Day });

const M = METRICS;
const SLEEP = ["", "Bad", "OK", "Good"];
const fmtHours = (min: number) =>
  `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, "0")}`;

/** One day across features, from the rollups. */
function Day() {
  const { date } = Route.useParams();
  const today = todayLocal();
  const { data } = useDayStats(date);
  const get = (id: string) => {
    const rows = data?.rows.filter((r) => r.metric === id) ?? [];
    return rows.length ? rows.reduce((a, r) => a + r.value, 0) : null;
  };
  const kcal = get(M.kcal.id);
  const water = get(M.waterIntake.id);
  const sleep = get(M.sleepQuality.id);

  const layout = useVariant("day.layout", { list: "list", summary: "summary" } as const);
  if (layout === "summary")
    return (
      <Screen back="/stats" title={fmtDay(date)} footer={<DayNav date={date} today={today} />}>
        {data && <Summary date={date} data={data} get={get} />}
      </Screen>
    );
  return (
    <Screen back="/stats" title={fmtDay(date)} footer={<DayNav date={date} today={today} />}>
      <SectionLabel>Workouts</SectionLabel>
      {data?.workouts.length ? (
        data.workouts.map((w) => (
          <Link
            key={w.id}
            to="/workouts/history/$workoutId"
            params={{ workoutId: w.id }}
            className="flex min-h-12 items-center gap-3 border-b border-line active:opacity-60"
          >
            <span className="min-w-0 flex-1 truncate text-[15px]">{w.exercises.join(", ")}</span>
            <span className="num text-[15px] text-ink-2">{w.workingSets}</span>
            <ChevronIcon className="text-ink-3" width={18} height={18} />
          </Link>
        ))
      ) : (
        <Value label="–" value={null} />
      )}

      <SectionLabel>Nutrition</SectionLabel>
      <Value
        to="/nutrition"
        search={{ date }}
        label={M.kcal.label}
        value={kcal}
        target={get(M.kcalTarget.id)}
        unit="kcal"
        format={fmtInt}
        better="lower"
      />
      <Value
        to="/nutrition"
        search={{ date }}
        label={M.protein.label}
        value={get(M.protein.id)}
        target={get(M.proteinTarget.id)}
        unit="g"
        format={fmtInt}
      />

      <SectionLabel>Water</SectionLabel>
      <Value
        label={M.waterIntake.label}
        value={water ?? (data ? 0 : null)}
        target={get(M.waterTarget.id)}
        unit="ml"
        format={fmtInt}
      />
      <Value label={M.waterAtCap.label} value={get(M.waterAtCap.id)} unit="h" format={fmtHours} />

      <SectionLabel>Focus</SectionLabel>
      <Value label={M.sleepQuality.label} value={sleep} format={(v) => SLEEP[v] ?? ""} />
      <Value label={M.focusDeep.label} value={get(M.focusDeep.id)} unit="h" format={fmtHours} />
      <Value
        label={M.focusModerate.label}
        value={get(M.focusModerate.id)}
        unit="h"
        format={fmtHours}
      />
      <Value
        label={M.focusUnfocus.label}
        value={get(M.focusUnfocus.id)}
        unit="h"
        format={fmtHours}
      />
      <Value label={M.focusMinEnergy.label} value={get(M.focusMinEnergy.id)} format={fmtInt} />

      <SectionLabel>Habits</SectionLabel>
      <Value
        label={M.habitsAttainment.label}
        value={get(M.habitsAttainment.id)}
        unit="%"
        format={fmtInt}
      />
    </Screen>
  );
}

type DayData = NonNullable<ReturnType<typeof useDayStats>["data"]>;

/** A feature's block in the summary: a stripe in its color, its name, and what it measured. */
function Block({
  tone,
  label,
  to,
  search,
  children,
}: {
  tone: Tone;
  label: string;
  to?: LinkProps["to"];
  search?: LinkProps["search"];
  children: ReactNode;
}) {
  const style = useToneOf()(tone);
  const body = (
    <>
      <span aria-hidden className="w-1 self-stretch bg-accent" />
      <div className="min-w-0 flex-1 py-3">
        <div className="text-[13px] font-medium text-ink-2">{label}</div>
        {children}
      </div>
      {to && <ChevronIcon className="-mr-1 self-center text-ink-3" width={18} height={18} />}
    </>
  );
  const cls = "flex gap-3 border-b border-line";
  return to ? (
    <Link to={to} search={search} style={style} className={cx(cls, "active:opacity-60")}>
      {body}
    </Link>
  ) : (
    <div style={style} className={cls}>
      {body}
    </div>
  );
}

/** A number against its target, with a bar. */
function Against({
  value,
  target,
  unit,
  better = "higher",
}: {
  value: number;
  target: number | null;
  unit: string;
  better?: "higher" | "lower";
}) {
  const over = target !== null && better === "lower" && value > target;
  return (
    <div className="mt-1">
      <div className="num text-[17px]">
        <span className={cx("font-semibold", over && "text-warn")}>{fmtInt(value)}</span>
        {target !== null && <span className="text-ink-2"> / {fmtInt(target)}</span>}
        <span className="text-[13px] text-ink-2"> {unit}</span>
      </div>
      {target !== null && (
        <ProgressBar
          className="mt-1.5"
          value={value}
          max={target}
          tone={over ? "warn" : "accent"}
        />
      )}
    </div>
  );
}

/** Only the features with data that day, each in its color; the rest named in one line. */
function Summary({
  date,
  data,
  get,
}: {
  date: string;
  data: DayData;
  get: (id: string) => number | null;
}) {
  const kcal = get(M.kcal.id);
  const protein = get(M.protein.id);
  const water = get(M.waterIntake.id);
  const sleep = get(M.sleepQuality.id);
  const deep = get(M.focusDeep.id);
  const low = get(M.focusMinEnergy.id);
  const habits = get(M.habitsAttainment.id);
  const sets = data.workouts.reduce((n, w) => n + w.workingSets, 0);
  const empty: string[] = [];
  const focusParts = [
    sleep !== null && `Sleep ${SLEEP[sleep]?.toLowerCase()}`,
    deep !== null && deep > 0 && `deep ${fmtHours(deep)} h`,
    low !== null && `lowest ${fmtInt(low)}`,
  ].filter(Boolean);
  if (data.workouts.length === 0) empty.push("Workouts");
  if (kcal === null && protein === null) empty.push("Nutrition");
  if (!water) empty.push("Water");
  if (focusParts.length === 0) empty.push("Focus");
  if (habits === null) empty.push("Habits");
  return (
    <div className="mt-1">
      {data.workouts.length > 0 && (
        <Block tone="workouts" label="Workouts">
          {data.workouts.map((w) => (
            <Link
              key={w.id}
              to="/workouts/history/$workoutId"
              params={{ workoutId: w.id }}
              className="mt-1 flex items-baseline gap-2 active:opacity-60"
            >
              <span className="num text-[17px] font-semibold">{fmtSets(w.workingSets)}</span>
              <span className="text-[13px] text-ink-2">sets</span>
              <span className="min-w-0 flex-1 truncate text-[13px] text-ink-2">
                {w.exercises.join(", ")}
              </span>
            </Link>
          ))}
          {data.workouts.length > 1 && (
            <div className="num mt-1 text-[13px] text-ink-2">{fmtSets(sets)} sets in all</div>
          )}
        </Block>
      )}
      {(kcal !== null || protein !== null) && (
        <Block tone="nutrition" label="Nutrition" to="/nutrition" search={{ date }}>
          {kcal !== null && (
            <Against value={kcal} target={get(M.kcalTarget.id)} unit="kcal" better="lower" />
          )}
          {protein !== null && (
            <Against value={protein} target={get(M.proteinTarget.id)} unit="g protein" />
          )}
        </Block>
      )}
      {!!water && (
        <Block tone="water" label="Water">
          <Against value={water} target={get(M.waterTarget.id)} unit="ml" />
        </Block>
      )}
      {focusParts.length > 0 && (
        <Block tone="focus" label="Focus">
          <div className="num mt-1 text-[17px]">{focusParts.join(" · ")}</div>
        </Block>
      )}
      {habits !== null && (
        <Block tone="habits" label="Habits">
          <Against value={habits} target={100} unit="%" />
        </Block>
      )}
      {empty.length > 0 && (
        <div className="mt-4 text-[13px] text-ink-3">Nothing logged · {empty.join(", ")}</div>
      )}
    </div>
  );
}

function Value({
  label,
  value,
  target,
  unit = "",
  format = String,
  better = "higher",
  to,
  search,
}: {
  label: string;
  value: number | null;
  target?: number | null;
  unit?: string;
  format?: (v: number) => string;
  better?: "higher" | "lower";
  to?: LinkProps["to"];
  search?: LinkProps["search"];
}) {
  const met =
    value !== null && target != null
      ? better === "higher"
        ? value >= target
        : value <= target
      : null;
  const body: ReactNode = (
    <>
      <span className="min-w-0 flex-1 truncate text-[15px] text-ink-2">{label}</span>
      <span className={cx("num text-[15px]", met === false && "text-ink-2")}>
        {value === null ? "–" : format(value)}
        {target != null && <span className="text-ink-3"> / {format(target)}</span>}
        {unit && value !== null && <span className="text-ink-2"> {unit}</span>}
      </span>
      {to && <ChevronIcon className="-mr-1 text-ink-3" width={18} height={18} />}
    </>
  );
  const cls = "flex min-h-12 items-center gap-3 border-b border-line";
  return to ? (
    <Link to={to} search={search} className={cx(cls, "active:opacity-60")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function DayNav({ date, today }: { date: string; today: string }) {
  const prev = addDays(date, -1);
  const next = addDays(date, 1);
  const btn = "flex h-11 items-center gap-1 text-[15px] text-ink-2 active:opacity-60";
  return (
    <div className="flex items-center justify-between pb-3">
      <Link to="/day/$date" params={{ date: prev }} replace className={cx(btn, "-ml-2")}>
        <ChevronIcon className="rotate-180" />
        {fmtDay(prev)}
      </Link>
      {date < today && (
        <Link to="/day/$date" params={{ date: next }} replace className={cx(btn, "-mr-2")}>
          {fmtDay(next)}
          <ChevronIcon />
        </Link>
      )}
    </div>
  );
}
