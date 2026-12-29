import { type ReactNode, useEffect, useRef, useState } from "react";
import { uuidv7 } from "../../../shared/id";
import {
  type Amounts,
  NUTRIENTS,
  type NutrientKey,
  VITAMIN_D_IU_PER_UG,
} from "../../../shared/nutrition/nutrients";
import type { SupplementNutrients } from "../../../shared/nutrition/schemas";
import type { SupplementDto } from "../../../shared/nutrition/types";
import { Button } from "../../ui/Button";
import { cx } from "../../ui/cx";
import { BackspaceIcon, CloseIcon, PlusIcon } from "../../ui/icons";
import { Screen } from "../../ui/Screen";
import { AmountRow } from "./AmountRow";
import { SUPPLEMENT_KEYS } from "./amounts";
import { useEditSupplements } from "./api";
import { type KeypadKey, pressKey } from "./keypad";

// Add or edit a supplement on its own screen. Variant `supplements.editor`:
// - `keypad`: every nutrient, typed on the app's own number pad; nothing on the screen moves;
// - `save`: a page with the nutrients added, saved from the header;
// - `auto`: the same page without a button, saved as it is filled in.

interface EditorProps {
  /** None: a new one. */
  supplement?: SupplementDto;
  onDone: () => void;
}

function useDraft(supplement?: SupplementDto) {
  const [name, setName] = useState(supplement?.name ?? "");
  const [amounts, setAmounts] = useState<Amounts>(supplement?.nutrients ?? {});
  return {
    name,
    setName,
    amounts,
    set: (k: NutrientKey, v: number | null) => setAmounts((a) => ({ ...a, [k]: v })),
  };
}

const known = (a: Amounts) =>
  Object.fromEntries(Object.entries(a).filter(([, v]) => v != null)) as SupplementNutrients;

function NameInput({
  value,
  onChange,
  onFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  onFocus?: () => void;
}) {
  return (
    <input
      // Not "Name": iOS would offer the user's own contact card.
      aria-label="Supplement"
      placeholder="Supplement"
      autoComplete="off"
      enterKeyHint="done"
      className="h-14 w-full border-b border-line bg-transparent text-[20px] font-semibold outline-none placeholder:text-ink-3"
      value={value}
      maxLength={80}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      onFocus={onFocus}
    />
  );
}

function RemoveButton({ supplement, onDone }: { supplement: SupplementDto; onDone: () => void }) {
  const edit = useEditSupplements();
  return (
    <Button
      variant="danger"
      className="mt-8"
      onClick={() => {
        edit.remove(supplement.id);
        onDone();
      }}
    >
      Remove
    </Button>
  );
}

/** The nutrients added so far, and buttons for the others. */
function Picker({
  value,
  set,
}: {
  value: Amounts;
  set: (k: NutrientKey, v: number | null) => void;
}) {
  const [shown, setShown] = useState(() => SUPPLEMENT_KEYS.filter((k) => value[k] != null));
  const [added, setAdded] = useState<NutrientKey | null>(null);
  return (
    <>
      {shown.map((k) => (
        <AmountRow
          key={k}
          k={k}
          value={value[k] ?? null}
          onChange={(v) => set(k, v)}
          autoFocus={k === added}
          end={
            <button
              type="button"
              aria-label={`Remove ${NUTRIENTS[k].label}`}
              onClick={() => {
                set(k, null);
                setShown(shown.filter((x) => x !== k));
              }}
              className="-mr-2 grid size-11 place-items-center text-ink-3 active:opacity-60"
            >
              <CloseIcon className="size-5" />
            </button>
          }
        />
      ))}
      <div className="mt-4 flex flex-wrap gap-2">
        {SUPPLEMENT_KEYS.filter((k) => !shown.includes(k)).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setShown([...shown, k]);
              setAdded(k);
            }}
            className="flex h-11 items-center gap-1 rounded-md bg-surface px-3 text-[15px] active:opacity-60"
          >
            <PlusIcon className="size-4 text-ink-3" />
            {NUTRIENTS[k].label}
          </button>
        ))}
      </div>
    </>
  );
}

function PageEditor({
  draft,
  right,
  children,
}: {
  draft: ReturnType<typeof useDraft>;
  right?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Screen tone="nutrition" back="/nutrition/supplements" title="One dose" right={right}>
      <NameInput value={draft.name} onChange={draft.setName} />
      <Picker value={draft.amounts} set={draft.set} />
      {children}
    </Screen>
  );
}

export function SaveEditor({ supplement, onDone }: EditorProps) {
  const edit = useEditSupplements();
  const draft = useDraft(supplement);
  return (
    <PageEditor
      draft={draft}
      right={
        <button
          type="button"
          disabled={draft.name.trim() === ""}
          onClick={() => {
            const f = { name: draft.name.trim(), nutrients: known(draft.amounts) };
            if (supplement) edit.update(supplement.id, f);
            else edit.create(f);
            onDone();
          }}
          className="mr-1 h-11 rounded-md bg-ink px-5 text-[15px] font-semibold text-on-ink active:opacity-70 disabled:opacity-40"
        >
          {supplement ? "Save" : "Add"}
        </button>
      }
    >
      {supplement && <RemoveButton supplement={supplement} onDone={onDone} />}
    </PageEditor>
  );
}

export function AutoEditor({ supplement, onDone }: EditorProps) {
  const edit = useEditSupplements();
  const draft = useDraft(supplement);
  const [newId] = useState(uuidv7);
  const nutrients = known(draft.amounts);
  // Without a name: the one it had, or what is in it.
  const name =
    draft.name.trim() ||
    supplement?.name ||
    SUPPLEMENT_KEYS.filter((k) => nutrients[k] !== undefined)
      .map((k) => NUTRIENTS[k].label)
      .join(", ")
      .slice(0, 80);
  const now = JSON.stringify({ name, nutrients });
  const saved = useRef(now);
  const exists = useRef(supplement !== undefined);
  const save = () => {
    if (name === "" || now === saved.current) return;
    saved.current = now;
    if (exists.current) edit.update(supplement?.id ?? newId, { name, nutrients });
    else edit.create({ name, nutrients }, newId);
    exists.current = true;
  };
  const latest = useRef(save);
  latest.current = save;

  // Shortly after the last change, and at once when leaving the screen or the app.
  // biome-ignore lint/correctness/useExhaustiveDependencies: restarts on every change
  useEffect(() => {
    const t = setTimeout(() => latest.current(), 800);
    return () => clearTimeout(t);
  }, [now]);
  useEffect(() => {
    const flush = () => latest.current();
    document.addEventListener("visibilitychange", flush);
    return () => {
      document.removeEventListener("visibilitychange", flush);
      flush();
    };
  }, []);

  return (
    <PageEditor draft={draft}>
      {supplement && (
        <RemoveButton
          supplement={supplement}
          onDone={() => {
            saved.current = now;
            onDone();
          }}
        />
      )}
    </PageEditor>
  );
}

const KEYS: KeypadKey[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"];

export function KeypadEditor({ supplement, onDone }: EditorProps) {
  const edit = useEditSupplements();
  const draft = useDraft(supplement);
  const [texts, setTexts] = useState(
    () =>
      Object.fromEntries(
        Object.entries(known(draft.amounts)).map(([k, v]) => [k, String(v)]),
      ) as Partial<Record<NutrientKey, string>>,
  );
  const [active, setActive] = useState<NutrientKey | null>(null);
  const [fresh, setFresh] = useState(true);
  const [iu, setIu] = useState(false);
  const rows = useRef<Partial<Record<NutrientKey, HTMLDivElement | null>>>({});
  const factor = (k: NutrientKey) => (k === "vitaminDUg" && iu ? VITAMIN_D_IU_PER_UG : 1);

  const open = (k: NutrientKey) => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setActive(k);
    setFresh(true);
    rows.current[k]?.scrollIntoView({ block: "nearest" });
  };
  const press = (key: KeypadKey) => {
    const k = active ?? SUPPLEMENT_KEYS[0];
    if (!k) return;
    const text = pressKey(
      texts[k] ?? "",
      key,
      fresh || active === null,
      NUTRIENTS[k].max * factor(k),
    );
    setActive(k);
    setFresh(false);
    setTexts({ ...texts, [k]: text });
    draft.set(k, text === "" ? null : Number(text) / factor(k));
  };
  const next = () => {
    const i = active ? SUPPLEMENT_KEYS.indexOf(active) : -1;
    const k = SUPPLEMENT_KEYS[(i + 1) % SUPPLEMENT_KEYS.length];
    if (k) open(k);
  };
  const toUnit = (on: boolean) => {
    if (on === iu) return;
    const v = draft.amounts.vitaminDUg;
    setIu(on);
    setTexts({
      ...texts,
      vitaminDUg:
        v == null ? "" : String(Math.round(v * (on ? VITAMIN_D_IU_PER_UG : 1) * 100) / 100),
    });
    open("vitaminDUg");
  };

  const key =
    "num grid h-12 place-items-center rounded-md bg-surface text-[20px] font-medium active:opacity-60";
  return (
    <Screen
      tone="nutrition"
      back="/nutrition/supplements"
      title="One dose"
      footer={
        <div className="grid grid-cols-4 gap-1.5 pb-1">
          <div className="col-span-3 grid grid-cols-3 gap-1.5">
            {KEYS.map((k) => (
              <button
                key={k}
                type="button"
                aria-label={k === "back" ? "Delete" : k}
                onClick={() => press(k)}
                className={key}
              >
                {k === "back" ? <BackspaceIcon /> : k}
              </button>
            ))}
          </div>
          <div className="grid grid-rows-2 gap-1.5">
            <button type="button" onClick={next} className={cx(key, "h-auto text-[17px]")}>
              Next
            </button>
            <button
              type="button"
              disabled={draft.name.trim() === ""}
              onClick={() => {
                const f = { name: draft.name.trim(), nutrients: known(draft.amounts) };
                if (supplement) edit.update(supplement.id, f);
                else edit.create(f);
                onDone();
              }}
              className="rounded-md bg-ink text-[17px] font-semibold text-on-ink active:opacity-70 disabled:opacity-40"
            >
              {supplement ? "Save" : "Add"}
            </button>
          </div>
        </div>
      }
    >
      <NameInput value={draft.name} onChange={draft.setName} onFocus={() => setActive(null)} />
      {SUPPLEMENT_KEYS.map((k) => {
        const text = texts[k] ?? "";
        const on = k === active;
        return (
          <div
            key={k}
            ref={(el) => {
              rows.current[k] = el;
            }}
            // Clear of the header and the pad when scrolled to.
            className={cx(
              "-mx-4 flex min-h-12 scroll-mt-32 scroll-mb-72 items-center px-4",
              on && "bg-surface",
            )}
          >
            <button
              type="button"
              aria-pressed={on}
              onClick={() => open(k)}
              className="flex h-12 min-w-0 flex-1 items-center gap-2 text-left text-[17px]"
            >
              <span className="flex-1">{NUTRIENTS[k].label}</span>
              <span
                className={cx(
                  "num border-b-2 px-0.5",
                  on ? "border-ink" : "border-transparent",
                  text === "" && "text-ink-3",
                  on && fresh && text !== "" && "bg-line",
                )}
              >
                {text || "–"}
              </span>
              {k !== "vitaminDUg" && (
                <span className="w-16 pl-1 text-[15px] text-ink-2">{NUTRIENTS[k].unit}</span>
              )}
            </button>
            {k === "vitaminDUg" && (
              <span className="ml-2 flex w-16 pl-1">
                {[false, true].map((u) => (
                  <button
                    key={String(u)}
                    type="button"
                    aria-pressed={iu === u}
                    onClick={() => toUnit(u)}
                    className={cx(
                      "h-12 flex-1 text-left text-[15px]",
                      iu === u ? "text-ink" : "text-ink-3",
                    )}
                  >
                    {u ? "IU" : "µg"}
                  </button>
                ))}
              </span>
            )}
          </div>
        );
      })}
      {supplement && <RemoveButton supplement={supplement} onDone={onDone} />}
    </Screen>
  );
}
