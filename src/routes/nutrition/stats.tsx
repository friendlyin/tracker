import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { METRICS, type MetricDef } from "../../../shared/metrics/registry";
import { periodValue } from "../../../shared/metrics/series";
import { NUTRIENT_METRICS } from "../../../shared/nutrition/metrics";
import { NUTRIENT_KEYS, NUTRIENTS } from "../../../shared/nutrition/nutrients";
import { useMetrics } from "../../features/stats/api";
import { MetricSection } from "../../features/stats/MetricSection";
import { StatsScreen } from "../../features/stats/PeriodBar";
import { usePeriod } from "../../features/stats/period";
import { fmtAmount, fmtInt } from "../../lib/format";
import { Row } from "../../ui/Row";

export const Route = createFileRoute("/nutrition/stats")({ component: NutritionStats });

const M = METRICS;
const IDS = NUTRIENT_KEYS.flatMap((k) => [
  NUTRIENT_METRICS[k].amount.id,
  NUTRIENT_METRICS[k].target.id,
]);
const ROWS = NUTRIENT_KEYS.filter((k) => k !== "kcal" && k !== "proteinG");

/** Daily averages over logged days against the targets that applied. */
function NutritionStats() {
  const { period: p, today } = usePeriod();
  const rows = useMetrics(IDS, p).data?.rows ?? [];
  const navigate = useNavigate();
  const openDay = (date: string) => navigate({ to: "/nutrition", search: { date } });
  const avg = (def: MetricDef) => periodValue(rows, def, p, { today, mode: "daily" });

  return (
    <StatsScreen tone="nutrition" back="/nutrition" title="Nutrition">
      <MetricSection
        def={M.kcal}
        rows={rows}
        p={p}
        today={today}
        unit="kcal"
        format={fmtInt}
        onOpenDay={openDay}
      />
      <MetricSection
        def={M.protein}
        rows={rows}
        p={p}
        today={today}
        unit="g"
        format={fmtInt}
        onOpenDay={openDay}
      />
      <div className="mt-6 text-right text-[12px] text-ink-3">a day / target</div>
      <div className="mt-1 border-t border-line">
        {ROWS.map((k) => {
          const v = avg(NUTRIENT_METRICS[k].amount);
          const target = avg(NUTRIENT_METRICS[k].target);
          if (v === null && target === null) return null;
          return (
            <Row key={k}>
              <span className="flex-1 text-[15px]">{NUTRIENTS[k].label}</span>
              <span className="num text-[15px]">
                {v === null ? "–" : fmtAmount(v)}
                <span className="text-ink-2">
                  {target !== null && ` / ${fmtAmount(target)}`} {NUTRIENTS[k].unit}
                </span>
              </span>
            </Row>
          );
        })}
      </div>
    </StatsScreen>
  );
}
