import type { CSSProperties } from "react";
import { type BlockResult, blockPoints } from "../../../shared/score/model";
import type { BlockKey } from "../../../shared/score/settings";
import type { WeekScoreDto } from "../../../shared/score/types";
import { fmtDuration } from "../../lib/format";
import { cx } from "../../ui/cx";
import { CheckIcon } from "../../ui/icons";
import { BLOCK_LABEL } from "./api";

// Week screen layouts besides the plain list. Each block carries its feature's color (--bc).
// `gains`: the points split by block on one bar with the level marks, then the blocks ordered by the
// points they can still add. `tiles`: one tile per block.

const BLOCK_COLOR: Record<BlockKey, string> = {
  kcal: "var(--h-ochre)",
  protein: "var(--h-brown)",
  water: "var(--h-teal)",
  sets: "var(--h-blue)",
  focus: "var(--h-rose)",
  habits: "var(--h-olive)",
};

const bc = (k: BlockKey) => ({ "--bc": BLOCK_COLOR[k] }) as CSSProperties;

/** "4/6 days", "34/90", "2/4", "1:30 / 10:00", "75%". */
export function detail(b: BlockResult) {
  if (b.unit === "%") return `${b.done}%`;
  if (b.unit === "min")
    return `${fmtDuration(b.done * 60_000)} / ${fmtDuration(b.target * 60_000)}`;
  if (b.unit === "days") return `${b.done}/${b.target} days`;
  return `${b.done}/${b.target}`;
}

const on = (b: BlockResult) => b.score !== null && b.weight > 0;

/** A block's points now and at most (its weight's share of 1000). */
function points(b: BlockResult, blocks: readonly BlockResult[]) {
  const total = blocks.filter(on).reduce((n, x) => n + x.weight, 0);
  const max = on(b) && total > 0 ? Math.round((1000 * b.weight) / total) : 0;
  const now = blockPoints(b, blocks) ?? 0;
  return { now, max, gain: Math.max(0, max - now) };
}

/** "level 2 · 120 to level 3", or "level 5". */
function levelText(s: WeekScoreDto, levels: readonly number[] | undefined) {
  const next = levels?.[s.level - 1];
  return next === undefined
    ? `level ${s.level}`
    : `level ${s.level} · ${next - s.points} to level ${s.level + 1}`;
}

/** The week's points on one 0–1000 bar, split by block in their colors, with the level marks. */
function SplitBar({ s, levels }: { s: WeekScoreDto; levels?: readonly number[] }) {
  return (
    <div className="relative mt-3">
      <div className="flex h-3 bg-line">
        {s.blocks.filter(on).map((b) => (
          <span
            key={b.key}
            style={{ ...bc(b.key), width: `${points(b, s.blocks).now / 10}%` }}
            className="h-full bg-(--bc)"
          />
        ))}
      </div>
      {levels?.map((t) => (
        <span
          key={t}
          aria-hidden
          className="absolute -top-1 h-5 w-px bg-ink-3"
          style={{ left: `${t / 10}%` }}
        />
      ))}
    </div>
  );
}

function Header({ s, levels }: { s: WeekScoreDto; levels?: readonly number[] }) {
  return (
    <>
      <div className="mt-3 flex items-baseline gap-2">
        <span className="num text-[52px] leading-none font-semibold">{s.points}</span>
        <span className="num text-[15px] text-ink-2">/ 1000</span>
      </div>
      <SplitBar s={s} levels={levels} />
      <div className="num mt-2 text-[13px] text-ink-2">{levelText(s, levels)}</div>
    </>
  );
}

/** Blocks by the points they can still add; full ones sink, ones that don't apply come last. */
export function GainsLayout({ s, levels }: { s: WeekScoreDto; levels?: readonly number[] }) {
  const rank = (b: BlockResult) => (on(b) ? points(b, s.blocks).gain : -1);
  const blocks = [...s.blocks].sort((a, b) => rank(b) - rank(a));
  return (
    <>
      <Header s={s} levels={levels} />
      <div className="mt-6">
        {blocks.map((b) => {
          const p = points(b, s.blocks);
          const full = on(b) && p.gain === 0;
          return (
            <div
              key={b.key}
              style={bc(b.key)}
              className="flex min-h-15 items-center gap-3 border-b border-line py-2"
            >
              <span
                aria-hidden
                className={cx("w-1 self-stretch", on(b) ? "bg-(--bc)" : "bg-line")}
              />
              <div className="min-w-0 flex-1">
                <div className={cx("text-[17px]", !on(b) && "text-ink-3")}>
                  {BLOCK_LABEL[b.key]}
                </div>
                {on(b) && <div className="num text-[13px] text-ink-2">{detail(b)}</div>}
              </div>
              {on(b) &&
                (full ? (
                  <span className="flex items-center gap-1 text-ok">
                    <CheckIcon className="size-5" />
                    <span className="num text-[17px] font-semibold">{p.now}</span>
                  </span>
                ) : (
                  <span className="text-right">
                    <span className="num block text-[17px] font-semibold">+{p.gain}</span>
                    <span className="num block text-[12px] text-ink-2">{p.now} now</span>
                  </span>
                ))}
            </div>
          );
        })}
      </div>
    </>
  );
}

/** One tile per block: its points, what it measured, and a strip of how full it is. */
export function TilesLayout({ s, levels }: { s: WeekScoreDto; levels?: readonly number[] }) {
  return (
    <>
      <Header s={s} levels={levels} />
      <div className="mt-6 grid grid-cols-2 gap-2">
        {s.blocks.map((b) => {
          const p = points(b, s.blocks);
          return (
            <div
              key={b.key}
              style={bc(b.key)}
              className={cx(
                "relative flex h-26 flex-col justify-between overflow-hidden rounded-md p-3",
                on(b) ? "bg-(--bc)/12" : "bg-surface",
              )}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className={cx("text-[15px] font-medium", !on(b) && "text-ink-3")}>
                  {BLOCK_LABEL[b.key]}
                </span>
                {on(b) && (
                  <span className="num text-[13px] text-ink-2">
                    {p.now}/{p.max}
                  </span>
                )}
              </div>
              {on(b) ? (
                <div className="num text-[22px] leading-none font-semibold">{detail(b)}</div>
              ) : (
                <div className="text-[13px] text-ink-3">–</div>
              )}
              {on(b) && (
                <span
                  aria-hidden
                  className="absolute bottom-0 left-0 h-1 bg-(--bc)"
                  style={{ width: `${(b.score ?? 0) * 100}%` }}
                />
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
