import { Link } from "@tanstack/react-router";
import { useState } from "react";
import type {
  NutritionDayDto,
  SupplementDto,
  SupplementEntryDto,
} from "../../../shared/nutrition/types";
import { fmtTime } from "../../lib/format";
import { Button } from "../../ui/Button";
import { cx } from "../../ui/cx";
import { CheckIcon, CloseIcon, PlusIcon, SlidersIcon } from "../../ui/icons";
import { Sheet } from "../../ui/Sheet";
import { amountsText, SUPPLEMENT_KEYS } from "./amounts";
import { useSupplements, useTakeSupplement } from "./api";

// The day's supplements, one tap to take. Variant `nutrition.supplements`: `checklist` (a row each: the
// check takes it or undoes it, + takes another), `buttons` (a grid in the screen) or `dock` (a strip
// above the day pager, in thumb reach). In the last two a taken one opens its sheet, to undo or repeat.

export const SUPPLEMENT_VIEWS = {
  checklist: "checklist",
  buttons: "buttons",
  dock: "dock",
} as const;

interface Item {
  key: string;
  name: string;
  /** Null: taken, but not in the user's list (logged by Claude, or removed since). */
  supplement: SupplementDto | null;
  entries: SupplementEntryDto[];
  count: number;
}

function toItems(list: SupplementDto[], entries: SupplementEntryDto[]): Item[] {
  const item = (key: string, name: string, s: SupplementDto | null, es: SupplementEntryDto[]) => ({
    key,
    name,
    supplement: s,
    entries: es,
    count: es.reduce((n, e) => n + e.count, 0),
  });
  const known = new Set(list.map((s) => s.id));
  const others = new Map<string, SupplementEntryDto[]>();
  for (const e of entries) {
    if (e.supplementId && known.has(e.supplementId)) continue;
    const key = e.supplementId ?? e.name;
    others.set(key, [...(others.get(key) ?? []), e]);
  }
  return [
    ...list.map((s) =>
      item(
        s.id,
        s.name,
        s,
        entries.filter((e) => e.supplementId === s.id),
      ),
    ),
    ...[...others].map(([key, es]) => item(key, es[0]?.name ?? "", null, es)),
  ];
}

/** What it contains, the doses taken that day (with undo), and taking one. */
function ItemSheet({ item, date, onClose }: { item: Item; date: string; onClose: () => void }) {
  const { take, undo } = useTakeSupplement(date);
  const s = item.supplement;
  const contents = s?.nutrients ?? item.entries[0]?.nutrients ?? {};
  return (
    <div className="pb-2">
      <div className="text-[17px] font-semibold">{item.name}</div>
      <div className="num mt-1 text-[15px] text-ink-2">
        {amountsText(contents, SUPPLEMENT_KEYS)}
      </div>
      {item.entries.length > 0 && (
        <div className="mt-3">
          {item.entries.map((e) => (
            <div key={e.id} className="flex min-h-12 items-center gap-3 border-b border-line">
              <span className="num flex-1 text-[15px] text-ink-2">{fmtTime(e.takenAt)}</span>
              {e.count !== 1 && <span className="num text-[15px]">× {e.count}</span>}
              <button
                type="button"
                aria-label={`Undo ${item.name}`}
                onClick={() => {
                  undo(e.id);
                  if (item.entries.length === 1) onClose();
                }}
                className="-mr-2 grid size-11 place-items-center text-ink-3 active:opacity-60"
              >
                <CloseIcon className="size-5" />
              </button>
            </div>
          ))}
        </div>
      )}
      {s && (
        <Button
          className="mt-4"
          onClick={() => {
            take(s);
            onClose();
          }}
        >
          {item.count > 0 ? "Take another" : "Take"}
        </Button>
      )}
    </div>
  );
}

/** The items and the sheet of the open one. */
function useItems(d: NutritionDayDto) {
  const { data } = useSupplements();
  const [open, setOpen] = useState<string | null>(null);
  const items = toItems(data ?? [], d.supplements);
  const current = items.find((i) => i.key === open);
  const close = () => setOpen(null);
  return {
    items,
    open: setOpen,
    sheet: (
      <Sheet open={!!current} onClose={close}>
        {current && <ItemSheet item={current} date={d.date} onClose={close} />}
      </Sheet>
    ),
  };
}

const square = "grid size-11 shrink-0 place-items-center rounded-md active:opacity-60";

function CheckRow({ i, date, onOpen }: { i: Item; date: string; onOpen: () => void }) {
  const { take, undo } = useTakeSupplement(date);
  const s = i.supplement;
  const on = i.count > 0;
  const last = i.entries.at(-1);
  return (
    <div className="flex min-h-14 items-center gap-1.5 border-b border-line">
      <button
        type="button"
        onClick={onOpen}
        className="min-h-14 min-w-0 flex-1 text-left active:opacity-60"
      >
        <span className={cx("block truncate text-[17px]", on && "text-ink-2")}>{i.name}</span>
        {on && (
          <span className="num block text-[13px] text-ink-3">
            {i.count !== 1 && `× ${i.count} · `}
            {last && fmtTime(last.takenAt)}
          </span>
        )}
      </button>
      {on && s && (
        <button
          type="button"
          aria-label={`Another ${i.name}`}
          onClick={() => take(s)}
          className={cx(square, "text-ink-2")}
        >
          <PlusIcon className="size-5" />
        </button>
      )}
      <button
        type="button"
        aria-label={on ? `Undo ${i.name}` : `Take ${i.name}`}
        aria-pressed={on}
        onClick={() => (last ? undo(last.id) : s && take(s))}
        className={cx(square, on ? "bg-ok text-on-ink" : "bg-surface")}
      >
        <CheckIcon className="size-5" />
      </button>
    </div>
  );
}

/** One tap takes it; once taken, a tap opens its sheet. */
function TapButton({
  i,
  date,
  onOpen,
  className,
}: {
  i: Item;
  date: string;
  onOpen: () => void;
  className: string;
}) {
  const { take } = useTakeSupplement(date);
  const s = i.supplement;
  const on = i.count > 0;
  return (
    <button
      type="button"
      aria-label={on ? i.name : `Take ${i.name}`}
      onClick={() => (on || !s ? onOpen() : take(s))}
      className={cx(
        "flex min-w-0 items-center gap-2 rounded-md px-3 text-left text-[15px] font-medium active:opacity-60",
        on ? "bg-ok/12 text-ok" : "bg-surface",
        className,
      )}
    >
      <span className="min-w-0 flex-1 truncate">{i.name}</span>
      {on && i.count !== 1 && <span className="num shrink-0 text-[13px]">× {i.count}</span>}
      {on ? (
        <CheckIcon className="size-5 shrink-0" />
      ) : (
        <PlusIcon className="size-5 shrink-0 text-ink-3" />
      )}
    </button>
  );
}

/** `checklist` and `buttons`: a section of the screen; without supplements only its header. */
export function SupplementsSection({
  d,
  view,
}: {
  d: NutritionDayDto;
  view: "checklist" | "buttons";
}) {
  const { items, open, sheet } = useItems(d);
  return (
    <div className="mt-6">
      <div className="flex h-11 items-center">
        <span className="flex-1 text-[13px] font-medium text-ink-3">Supplements</span>
        <Link
          to="/nutrition/supplements"
          aria-label="Edit supplements"
          className="-mr-2.5 grid size-11 place-items-center text-ink-2 active:opacity-60"
        >
          {items.length > 0 ? <SlidersIcon className="size-5" /> : <PlusIcon className="size-5" />}
        </Link>
      </div>
      {view === "checklist" ? (
        items.map((i) => <CheckRow key={i.key} i={i} date={d.date} onOpen={() => open(i.key)} />)
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {items.map((i) => (
            <TapButton
              key={i.key}
              i={i}
              date={d.date}
              onOpen={() => open(i.key)}
              className="h-13"
            />
          ))}
        </div>
      )}
      {sheet}
    </div>
  );
}

/** `dock`: a sideways-scrolling strip for the footer. */
export function SupplementsDock({ d }: { d: NutritionDayDto }) {
  const { items, open, sheet } = useItems(d);
  return (
    <>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {items.map((i) => (
          <TapButton
            key={i.key}
            i={i}
            date={d.date}
            onOpen={() => open(i.key)}
            className="h-11 max-w-44 shrink-0"
          />
        ))}
        <Link
          to="/nutrition/supplements"
          aria-label="Edit supplements"
          className="flex h-11 shrink-0 items-center gap-2 rounded-md px-3 text-[15px] text-ink-2 active:opacity-60"
        >
          <SlidersIcon className="size-5" />
          {items.length === 0 && "Supplements"}
        </Link>
      </div>
      {sheet}
    </>
  );
}
