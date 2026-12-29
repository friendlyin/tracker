import { DAILY_KEYS, type DailyKey, NUTRIENTS } from "../../../shared/nutrition/nutrients";
import type { NutritionDayDto } from "../../../shared/nutrition/types";
import { useVariant } from "../../dev/variants";
import { fmtAmount } from "../../lib/format";
import { cx } from "../../ui/cx";
import { ProgressBar } from "../../ui/ProgressBar";

// Fiber, vitamins and minerals against their targets, with the 7-day average. Only the ones whose
// target is on. "≥" marks a total with meals whose amount is unknown. Variant `nutrition.nutrients`:
// rows with bars, a dense table, or two columns of tiles.

interface Item {
  key: DailyKey;
  label: string;
  unit: string;
  target: number;
  /** "≥ 12.5", or "–" when nothing is known. */
  text: string;
  total: number;
  reached: boolean;
  avg: string | null;
}

function items(d: NutritionDayDto): Item[] {
  return DAILY_KEYS.flatMap((key) => {
    const target = d.targets[key];
    if (target === null) return [];
    const total = d.totals[key];
    const avg = d.average7[key];
    const { label, unit } = NUTRIENTS[key];
    return [
      {
        key,
        label,
        unit,
        target,
        text: total === null ? "–" : `${d.unknownMeals[key] ? "≥ " : ""}${fmtAmount(total)}`,
        total: total ?? 0,
        reached: (total ?? 0) >= target,
        avg: avg === null ? null : fmtAmount(avg),
      },
    ];
  });
}

const tone = (i: Item) => (i.reached ? "ok" : "accent");

function Bars({ list }: { list: Item[] }) {
  return (
    <div>
      {list.map((i) => (
        <div key={i.key} className="border-b border-line py-2.5">
          <div className="flex items-baseline gap-2 text-[15px]">
            <span className="flex-1">{i.label}</span>
            <span className="num">
              <span className={cx("font-semibold", i.reached && "text-ok")}>{i.text}</span>
              <span className="text-ink-2">
                {" "}
                / {fmtAmount(i.target)} {i.unit}
              </span>
            </span>
          </div>
          <div className="mt-1.5 flex items-center gap-3">
            <ProgressBar className="flex-1" value={i.total} max={i.target} tone={tone(i)} />
            <span className="num w-20 text-right text-[12px] leading-none text-ink-3">
              7-day {i.avg ?? "–"}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

function Table({ list }: { list: Item[] }) {
  return (
    <table className="num w-full text-[15px]">
      <thead className="text-[12px] text-ink-3">
        <tr>
          <th aria-label="Nutrient" />
          <th className="pb-1 text-right font-normal">day</th>
          <th className="pb-1 text-right font-normal">target</th>
          <th className="pb-1 text-right font-normal">7-day</th>
        </tr>
      </thead>
      <tbody>
        {list.map((i) => (
          <tr key={i.key} className="h-9 border-b border-line">
            <td>
              {i.label} <span className="text-[12px] text-ink-3">{i.unit}</span>
            </td>
            <td className={cx("text-right font-semibold", i.reached && "text-ok")}>{i.text}</td>
            <td className="w-16 text-right text-ink-2">{fmtAmount(i.target)}</td>
            <td className="w-16 text-right text-ink-2">{i.avg ?? "–"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Tiles({ list }: { list: Item[] }) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-4 pt-1">
      {list.map((i) => (
        <div key={i.key}>
          <div className="text-[13px] text-ink-2">{i.label}</div>
          <div className="num mt-0.5">
            <span className={cx("text-[22px] leading-none font-semibold", i.reached && "text-ok")}>
              {i.text}
            </span>
            <span className="text-[13px] text-ink-2">
              {" "}
              / {fmtAmount(i.target)} {i.unit}
            </span>
          </div>
          <ProgressBar className="mt-1.5" value={i.total} max={i.target} tone={tone(i)} />
          <div className="num mt-1.5 text-[12px] text-ink-3">7-day {i.avg ?? "–"}</div>
        </div>
      ))}
    </div>
  );
}

export function Nutrients({ d }: { d: NutritionDayDto }) {
  const View = useVariant("nutrition.nutrients", { bars: Bars, table: Table, tiles: Tiles });
  const list = items(d);
  if (list.length === 0) return null;
  return (
    <div className="mt-8">
      <View list={list} />
    </div>
  );
}
