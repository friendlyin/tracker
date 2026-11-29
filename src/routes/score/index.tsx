import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import type { BlockResult } from "../../../shared/score/model";
import { blockPoints } from "../../../shared/score/model";
import { addDays, localDate, weekRange } from "../../../shared/time";
import { useVariant } from "../../dev/variants";
import {
  BLOCK_LABEL,
  useScoreSettings,
  useWeekScore,
  useWeekScores,
} from "../../features/score/api";
import { detail, GainsLayout, TilesLayout } from "../../features/score/Layouts";
import { deviceTimeZone } from "../../lib/api";
import { fmtAxis, fmtDay } from "../../lib/format";
import { Bars } from "../../ui/charts/Bars";
import { cx } from "../../ui/cx";
import { ChevronIcon, SlidersIcon } from "../../ui/icons";
import { ProgressBar } from "../../ui/ProgressBar";
import { SectionLabel } from "../../ui/Row";
import { IconLink, Screen } from "../../ui/Screen";

export const Route = createFileRoute("/score/")({ component: ScoreScreen });

/** Weeks of history in the chart. */
const WEEKS = 12;

function Block({ b, blocks }: { b: BlockResult; blocks: BlockResult[] }) {
  const pts = blockPoints(b, blocks);
  const off = b.score === null || b.weight === 0;
  return (
    <div className="border-b border-line py-3">
      <div className="flex items-baseline gap-2">
        <span className={cx("flex-1 text-[17px]", off && "text-ink-3")}>{BLOCK_LABEL[b.key]}</span>
        {!off && <span className="num text-[13px] text-ink-2">{detail(b)}</span>}
        <span className="num w-12 text-right text-[17px] font-semibold">{pts ?? "–"}</span>
      </div>
      {!off && (
        <ProgressBar
          className="mt-2"
          value={b.score ?? 0}
          max={1}
          tone={(b.score ?? 0) >= 1 ? "ok" : "accent"}
        />
      )}
    </div>
  );
}

function ScoreScreen() {
  const today = localDate(Date.now(), deviceTimeZone());
  const current = weekRange(today).start;
  const [week, setWeek] = useState<string | null>(null);
  const { data: s } = useWeekScore(week ?? undefined);
  const from = addDays(current, -7 * (WEEKS - 1));
  const history = useWeekScores(from, addDays(current, 6)).data ?? [];
  const mondays = Array.from({ length: WEEKS }, (_, i) => addDays(from, 7 * i));
  const values = mondays.map((m) => history.find((h) => h.weekStart === m)?.points ?? null);
  const shown = week ?? current;
  // `list`: a row per block; `gains`: the points split by block, blocks by points still to gain;
  // `tiles`: a tile per block.
  const layout = useVariant("score.layout", {
    list: "list",
    gains: "gains",
    tiles: "tiles",
  } as const);
  const levels = useScoreSettings().data?.levels;

  return (
    <Screen
      tone="week"
      back="/"
      title="Week"
      right={
        <IconLink to="/score/settings" label="Score settings" className="-mr-1">
          <SlidersIcon />
        </IconLink>
      }
    >
      <div className="-mx-2 flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous week"
          className="grid size-11 place-items-center text-ink-2 active:opacity-60"
          onClick={() => setWeek(addDays(shown, -7))}
        >
          <ChevronIcon className="size-5 rotate-180" />
        </button>
        <span className="num text-[15px] font-medium">
          {fmtDay(shown)} – {fmtDay(addDays(shown, 6))}
        </span>
        <button
          type="button"
          aria-label="Next week"
          disabled={week === null}
          className="grid size-11 place-items-center text-ink-2 active:opacity-60 disabled:opacity-25"
          onClick={() => setWeek(addDays(shown, 7) >= current ? null : addDays(shown, 7))}
        >
          <ChevronIcon className="size-5" />
        </button>
      </div>
      {s && layout === "gains" && <GainsLayout s={s} levels={levels} />}
      {s && layout === "tiles" && <TilesLayout s={s} levels={levels} />}
      {s && layout === "list" && (
        <>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="num text-[52px] leading-none font-semibold">{s.points}</span>
            <span className="num text-[15px] text-ink-2">/ 1000 · level {s.level}</span>
          </div>
          <ProgressBar className="mt-3" value={s.points} max={1000} />
          <div className="mt-6">
            {s.blocks.map((b) => (
              <Block key={b.key} b={b} blocks={s.blocks} />
            ))}
          </div>
        </>
      )}
      <section className="mt-6">
        <SectionLabel>Weeks</SectionLabel>
        <Bars
          values={values}
          format={(v) => String(Math.round(v))}
          axis={[fmtAxis(mondays[0] as string, "week"), fmtAxis(mondays.at(-1) as string, "week")]}
          readout={(i) => {
            if (i === null) return null;
            const v = values[i];
            return `${fmtDay(mondays[i] as string)} · ${v ?? "–"}`;
          }}
          onOpen={(i) => {
            const m = mondays[i] as string;
            setWeek(m === current ? null : m);
          }}
        />
      </section>
    </Screen>
  );
}
