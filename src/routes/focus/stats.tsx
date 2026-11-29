import { createFileRoute } from "@tanstack/react-router";
import type { SessionKind } from "../../../shared/focus/schemas";
import type { Period } from "../../../shared/metrics/periods";
import { METRICS, type MetricDef } from "../../../shared/metrics/registry";
import { bucketValues, periodValue } from "../../../shared/metrics/series";
import type { MetricBucketRow } from "../../../shared/metrics/types";
import { useFocusSettings } from "../../features/focus/api";
import { KIND_LABEL } from "../../features/focus/Summary";
import { KindMark, kindColor } from "../../features/focus/Timeline";
import { useMetrics } from "../../features/stats/api";
import { useStatsDensity } from "../../features/stats/density";
import { MetricSection } from "../../features/stats/MetricSection";
import { StatsScreen } from "../../features/stats/PeriodBar";
import { usePeriod } from "../../features/stats/period";
import { fmtAxis, fmtBucket, fmtDay, fmtInt, fmtNum } from "../../lib/format";
import { Heatmap } from "../../ui/charts/Heatmap";
import { Line } from "../../ui/charts/Line";
import { Row, SectionLabel } from "../../ui/Row";

export const Route = createFileRoute("/focus/stats")({ component: FocusStats });

const M = METRICS;
const IDS = [
  M.focusDeep,
  M.focusDeepSessions,
  M.focusModerate,
  M.focusUnfocus,
  M.focusCall,
  M.focusRelax,
  M.focusNap,
  M.focusGoalSessions,
  M.focusGoalMin,
  M.focusMinEnergy,
  M.focusLowSuggest,
  M.focusLowRecommend,
  M.focusLowUrgent,
  M.sleepQuality,
  M.whoopRecovery,
  M.whoopHrv,
  M.whoopSleep,
  M.focusRelaxHrDelta,
].map((m) => m.id);

const SLEEP = ["", "Bad", "OK", "Good"];
const fmtHours = (min: number) =>
  `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, "0")}`;

/** Compact: time by kind on one bar in the kinds' colors, then the moderate tags in one line. */
function KindSplit({
  rows,
  p,
  today,
  tags,
}: {
  rows: MetricBucketRow[];
  p: Period;
  today: string;
  tags: string[];
}) {
  const kinds: [SessionKind, MetricDef][] = [
    ["deep", M.focusDeep],
    ["moderate", M.focusModerate],
    ["call", M.focusCall],
    ["unfocus", M.focusUnfocus],
    ["relax", M.focusRelax],
    ["nap", M.focusNap],
  ];
  const parts = kinds
    .map(([kind, def]) => ({ kind, min: periodValue(rows, def, p, { today }) ?? 0 }))
    .filter((x) => x.min > 0);
  const total = parts.reduce((n, x) => n + x.min, 0);
  if (total === 0) return null;
  const tagLine = tags
    .map((t) => ({
      t: t || "–",
      min: periodValue(rows, M.focusModerate, p, { today, dimension: t }) ?? 0,
    }))
    .filter((x) => x.min > 0)
    .sort((a, b) => b.min - a.min);
  return (
    <section className="mt-2">
      <SectionLabel>Time by kind · a day</SectionLabel>
      <div className="flex h-3 gap-px" aria-hidden>
        {parts.map((x) => (
          <span
            key={x.kind}
            style={{ width: `${(x.min / total) * 100}%`, background: kindColor(x.kind) }}
          />
        ))}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-x-2 gap-y-3">
        {parts.map((x) => (
          <div key={x.kind}>
            <div className="num text-[17px] font-semibold">{fmtHours(x.min)}</div>
            <div className="flex items-center gap-1.5 text-[12px] text-ink-2">
              <KindMark kind={x.kind} />
              {KIND_LABEL[x.kind]}
            </div>
          </div>
        ))}
      </div>
      {tagLine.length > 0 && (
        <div className="num mt-3 text-[13px] text-ink-2">
          {tagLine.map((x) => `${x.t} ${fmtHours(x.min)}`).join(" · ")}
        </div>
      )}
    </section>
  );
}

function FocusStats() {
  const { period: p, today } = usePeriod();
  const rows = useMetrics(IDS, p).data?.rows ?? [];
  const thresholds = useFocusSettings().data?.thresholds;
  const avg = (def: MetricDef, dimension?: string) =>
    periodValue(rows, def, p, { today, mode: "daily", dimension });

  // Lowest energy of the day (or the bucket's average low): a line against the thresholds.
  const lows = bucketValues(rows, M.focusMinEnergy, p, { today });
  const lowPoints = lows.flatMap((v, i) =>
    v === null ? [] : [{ x: p.buckets.length > 1 ? i / (p.buckets.length - 1) : 0.5, y: v, i }],
  );
  const tags = [
    ...new Set(rows.filter((r) => r.metric === M.focusModerate.id).map((r) => r.dimension)),
  ];
  const sleep = bucketValues(rows, M.sleepQuality, p, { today });
  const compact = useStatsDensity() === "compact";
  const lowRows: [MetricDef, number | undefined][] = [
    [M.focusLowSuggest, thresholds?.suggest],
    [M.focusLowRecommend, thresholds?.recommend],
    [M.focusLowUrgent, thresholds?.urgent],
  ];

  return (
    <StatsScreen tone="focus" back="/focus" title="Focus">
      <MetricSection def={M.focusDeep} rows={rows} p={p} today={today} unit="h" format={fmtHours}>
        <div className="mt-2 flex justify-between text-[13px] text-ink-2">
          <span>Sessions</span>
          <span className="num">{fmtNum(avg(M.focusDeepSessions) ?? 0)} a day</span>
        </div>
        <div className="mt-1 flex justify-between text-[13px] text-ink-2">
          <span>15+ min</span>
          <span className="num">
            {fmtInt(periodValue(rows, M.focusGoalSessions, p, { today, mode: "total" }) ?? 0)} ·{" "}
            {fmtHours(periodValue(rows, M.focusGoalMin, p, { today, mode: "total" }) ?? 0)} h
          </span>
        </div>
      </MetricSection>

      <section className="mt-2">
        <SectionLabel>{M.focusMinEnergy.label}</SectionLabel>
        <Line
          height={compact ? 80 : 140}
          series={[{ id: "low", tone: "ink", dots: true, points: lowPoints }]}
          guides={thresholds ? [thresholds.suggest, thresholds.recommend, thresholds.urgent] : []}
          domain={[0, 100]}
          format={fmtInt}
          axis={[
            fmtAxis(p.buckets[0] as string, p.bucket),
            fmtAxis(p.buckets.at(-1) as string, p.bucket),
          ]}
          readout={(i) => {
            const pt = i === null ? undefined : lowPoints[i];
            return pt
              ? `${fmtBucket(p.buckets[pt.i] as string, p.bucket)} · ${fmtInt(pt.y)}`
              : null;
          }}
        />
        {compact ? (
          <div className="mt-3 grid grid-cols-3 gap-2">
            {lowRows.map(([def, level]) => {
              const v = avg(def);
              return (
                <div key={def.id}>
                  <div className="num text-[17px] font-semibold">
                    {v === null ? "–" : fmtHours(v)}
                  </div>
                  <div className="num text-[12px] text-ink-2">≤ {level ?? ""} · h a day</div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mt-3">
            {lowRows.map(([def, level]) => {
              const v = avg(def);
              return (
                <Row key={def.id}>
                  <span className="num flex-1 text-[15px] text-ink-2">≤ {level ?? ""}</span>
                  <span className="num text-[15px]">
                    {v === null ? "–" : fmtHours(v)}
                    <span className="text-ink-2"> h a day</span>
                  </span>
                </Row>
              );
            })}
          </div>
        )}
      </section>

      {compact && <KindSplit rows={rows} p={p} today={today} tags={tags} />}
      {!compact && tags.length > 0 && (
        <section className="mt-2">
          <SectionLabel>{M.focusModerate.label}</SectionLabel>
          {tags.map((t) => (
            <Row key={t}>
              <span className="flex-1 text-[15px]">{t || "–"}</span>
              <span className="num text-[15px]">
                {fmtHours(periodValue(rows, M.focusModerate, p, { today, dimension: t }) ?? 0)}
              </span>
            </Row>
          ))}
          {[M.focusUnfocus, M.focusRelax, M.focusNap, M.focusCall].map((def) => {
            const v = periodValue(rows, def, p, { today }) ?? 0;
            return v > 0 || def === M.focusUnfocus ? (
              <Row key={def.id}>
                <span className="flex-1 text-[15px]">{def.label}</span>
                <span className="num text-[15px]">{fmtHours(v)}</span>
              </Row>
            ) : null;
          })}
        </section>
      )}

      <section className="mt-2">
        <SectionLabel>{M.sleepQuality.label}</SectionLabel>
        {p.bucket === "day" ? (
          <Heatmap
            from={p.buckets[0] as string}
            values={sleep}
            max={3}
            today={today}
            readout={(i) =>
              i === null
                ? null
                : `${fmtDay(p.buckets[i] as string)} · ${SLEEP[sleep[i] ?? 0] || "–"}`
            }
          />
        ) : (
          <div className="num text-[15px]">
            {fmtNum(periodValue(rows, M.sleepQuality, p, { today }) ?? 0)}
            <span className="text-ink-2"> / 3</span>
          </div>
        )}
      </section>
      {/* WHOOP, once there is data. */}
      {rows.some((r) => r.metric === M.whoopRecovery.id) && (
        <MetricSection
          def={M.whoopRecovery}
          rows={rows}
          p={p}
          today={today}
          unit="%"
          format={fmtInt}
        />
      )}
      {rows.some((r) => r.metric === M.whoopHrv.id) && (
        <MetricSection def={M.whoopHrv} rows={rows} p={p} today={today} unit="ms" format={fmtInt} />
      )}
      {rows.some((r) => r.metric === M.whoopSleep.id) && (
        <MetricSection
          def={M.whoopSleep}
          rows={rows}
          p={p}
          today={today}
          unit="h"
          format={fmtHours}
        />
      )}
      {rows.some((r) => r.metric === M.focusRelaxHrDelta.id) && (
        <MetricSection
          def={M.focusRelaxHrDelta}
          rows={rows}
          p={p}
          today={today}
          unit="bpm"
          format={fmtNum}
        />
      )}
    </StatsScreen>
  );
}
