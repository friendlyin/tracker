import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { type Amounts, NUTRIENTS, type NutrientKey } from "../../../shared/nutrition/nutrients";
import type { SupplementNutrients } from "../../../shared/nutrition/schemas";
import type { SupplementDto } from "../../../shared/nutrition/types";
import { useVariant } from "../../dev/variants";
import { AmountRow } from "../../features/nutrition/AmountRow";
import { amountsText, SUPPLEMENT_KEYS } from "../../features/nutrition/amounts";
import { useEditSupplements, useSupplements } from "../../features/nutrition/api";
import { Button } from "../../ui/Button";
import { ChevronIcon, CloseIcon, PlusIcon } from "../../ui/icons";
import { Screen } from "../../ui/Screen";
import { Sheet, SheetActions } from "../../ui/Sheet";

export const Route = createFileRoute("/nutrition/supplements")({ component: SupplementsScreen });

// The user's supplements and what one dose contains. Variant `supplements.form`: `picker`
// (only the nutrients added) or `fields` (every nutrient, blank unless filled in).

interface FormProps {
  value: Amounts;
  set: (k: NutrientKey, v: number | null) => void;
}

function Fields({ value, set }: FormProps) {
  return (
    <div className="mt-3">
      {SUPPLEMENT_KEYS.map((k) => (
        <AmountRow key={k} k={k} value={value[k] ?? null} onChange={(v) => set(k, v)} />
      ))}
    </div>
  );
}

function Picker({ value, set }: FormProps) {
  const [shown, setShown] = useState(() => SUPPLEMENT_KEYS.filter((k) => value[k] != null));
  const [added, setAdded] = useState<NutrientKey | null>(null);
  const rest = SUPPLEMENT_KEYS.filter((k) => !shown.includes(k));
  return (
    <div className="mt-3">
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
      <div className="mt-3 flex flex-wrap gap-2">
        {rest.map((k) => (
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
    </div>
  );
}

/** Create (no `supplement`) or edit one. */
function EditSheet({ supplement, onClose }: { supplement?: SupplementDto; onClose: () => void }) {
  const edit = useEditSupplements();
  const [name, setName] = useState(supplement?.name ?? "");
  const [amounts, setAmounts] = useState<Amounts>(supplement?.nutrients ?? {});
  const Form = useVariant("supplements.form", { picker: Picker, fields: Fields });

  const save = () => {
    const nutrients = Object.fromEntries(
      Object.entries(amounts).filter(([, v]) => v != null),
    ) as SupplementNutrients;
    const fields = { name: name.trim(), nutrients };
    if (supplement) edit.update(supplement.id, fields);
    else edit.create(fields);
    onClose();
  };

  return (
    <div className="pb-4">
      <input
        aria-label="Name"
        className="h-12 w-full border-b border-line bg-transparent text-[20px] font-semibold outline-none"
        value={name}
        placeholder="Name"
        maxLength={80}
        onChange={(e) => setName(e.target.value)}
      />
      <div className="mt-5 text-[13px] font-medium text-ink-3">One dose</div>
      <Form value={amounts} set={(k, v) => setAmounts((a) => ({ ...a, [k]: v }))} />
      <SheetActions>
        <Button disabled={name.trim() === ""} onClick={save}>
          {supplement ? "Save" : "Add"}
        </Button>
      </SheetActions>
      {supplement && (
        <Button
          variant="danger"
          className="mt-6"
          onClick={() => {
            edit.remove(supplement.id);
            onClose();
          }}
        >
          Remove
        </Button>
      )}
    </div>
  );
}

function SupplementsScreen() {
  const { data } = useSupplements();
  const [editing, setEditing] = useState<SupplementDto | "new" | null>(null);
  return (
    <Screen
      tone="nutrition"
      back="/nutrition"
      title="Supplements"
      footer={
        <div className="pb-3">
          <Button onClick={() => setEditing("new")}>
            <PlusIcon className="size-5" />
            Supplement
          </Button>
        </div>
      }
    >
      <div className="mt-2">
        {data?.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setEditing(s)}
            className="flex min-h-14 w-full items-center gap-3 border-b border-line py-2 text-left active:opacity-60"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[17px]">{s.name}</span>
              <span className="num block text-[13px] text-ink-2">
                {amountsText(s.nutrients, SUPPLEMENT_KEYS)}
              </span>
            </span>
            <ChevronIcon className="shrink-0 text-ink-3" width={18} height={18} />
          </button>
        ))}
      </div>
      <Sheet open={editing !== null} onClose={() => setEditing(null)}>
        {editing !== null && (
          <EditSheet
            key={editing === "new" ? "new" : editing.id}
            supplement={editing === "new" ? undefined : editing}
            onClose={() => setEditing(null)}
          />
        )}
      </Sheet>
    </Screen>
  );
}
