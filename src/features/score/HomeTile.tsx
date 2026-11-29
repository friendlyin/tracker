import { Link } from "@tanstack/react-router";
import type { WeekScoreDto } from "../../../shared/score/types";
import { useVariant } from "../../dev/variants";
import { cx } from "../../ui/cx";
import { ProgressBar } from "../../ui/ProgressBar";
import { useWeekScore } from "./api";

// Home tile: this week's points so far and the level. Variant `score.tile`: the number with a
// 0–1000 bar, or one thin bar per block.

function Points({ s }: { s: WeekScoreDto }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <span className="num text-[40px] leading-none font-semibold">{s.points}</span>
      <span className="num text-[13px] text-ink-2">L{s.level}</span>
    </div>
  );
}

function NumberBody({ s }: { s: WeekScoreDto }) {
  return (
    <div>
      <Points s={s} />
      <ProgressBar className="mt-3" value={s.points} max={1000} />
    </div>
  );
}

function BlocksBody({ s }: { s: WeekScoreDto }) {
  const on = s.blocks.filter((b) => b.score !== null && b.weight > 0);
  return (
    <div>
      <Points s={s} />
      <div className="mt-2 space-y-1">
        {on.map((b) => (
          <ProgressBar
            key={b.key}
            value={b.score ?? 0}
            max={1}
            tone={(b.score ?? 0) >= 1 ? "ok" : "accent"}
          />
        ))}
      </div>
    </div>
  );
}

export function ScoreTile({ className }: { className: string }) {
  const { data: s } = useWeekScore();
  const Body = useVariant("score.tile", { number: NumberBody, blocks: BlocksBody });
  return (
    <Link to="/score" className={cx(className, "active:opacity-70")}>
      <div className="text-[15px] font-medium">Week</div>
      {s ? <Body s={s} /> : <div className="num text-[40px] leading-none font-semibold">–</div>}
    </Link>
  );
}
