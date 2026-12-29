import { useRef, useState } from "react";
import { uuidv7 } from "../../../shared/id";
import { type Amounts, NUTRIENTS, type NutrientKey } from "../../../shared/nutrition/nutrients";
import type { SupplementNutrients } from "../../../shared/nutrition/schemas";
import type { SupplementDto } from "../../../shared/nutrition/types";
import { useAutosave } from "../../lib/useAutosave";
import { Button } from "../../ui/Button";
import { CloseIcon, PlusIcon } from "../../ui/icons";
import { NameInput } from "../../ui/NameInput";
import { Screen } from "../../ui/Screen";
import { AmountRow } from "./AmountRow";
import { SUPPLEMENT_KEYS } from "./amounts";
import { useEditSupplements } from "./api";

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

/** Add (no `supplement`) or edit one: its name and what one dose contains. Saved as it is filled in. */
export function SupplementEditor({
  supplement,
  onDone,
}: {
  supplement?: SupplementDto;
  onDone: () => void;
}) {
  const edit = useEditSupplements();
  const [id] = useState(() => supplement?.id ?? uuidv7());
  const exists = useRef(supplement !== undefined);
  const [typed, setTyped] = useState(supplement?.name ?? "");
  const [amounts, setAmounts] = useState<Amounts>(supplement?.nutrients ?? {});
  const nutrients = Object.fromEntries(
    Object.entries(amounts).filter(([, v]) => v != null),
  ) as SupplementNutrients;
  // Without a typed name: the one it had, or what is in it.
  const fallback =
    supplement?.name ??
    SUPPLEMENT_KEYS.filter((k) => nutrients[k] !== undefined)
      .map((k) => NUTRIENTS[k].label)
      .join(", ")
      .slice(0, 80);
  const name = typed.trim() || fallback;

  const stop = useAutosave(name === "" ? null : { name, nutrients }, (f) => {
    if (exists.current) edit.update(id, f);
    else edit.create(f, id);
    exists.current = true;
  });

  return (
    <Screen tone="nutrition" back="/nutrition/supplements" title="One dose">
      <NameInput
        label="Supplement"
        placeholder={fallback || undefined}
        value={typed}
        onChange={setTyped}
        maxLength={80}
      />
      <Picker value={amounts} set={(k, v) => setAmounts((a) => ({ ...a, [k]: v }))} />
      {supplement && (
        <Button
          variant="danger"
          className="mt-8"
          onClick={() => {
            stop();
            edit.remove(id);
            onDone();
          }}
        >
          Remove
        </Button>
      )}
    </Screen>
  );
}
