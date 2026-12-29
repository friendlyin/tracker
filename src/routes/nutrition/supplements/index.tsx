import { createFileRoute, Link } from "@tanstack/react-router";
import { amountsText, SUPPLEMENT_KEYS } from "../../../features/nutrition/amounts";
import { useSupplements } from "../../../features/nutrition/api";
import { ChevronIcon, PlusIcon } from "../../../ui/icons";
import { Screen } from "../../../ui/Screen";

export const Route = createFileRoute("/nutrition/supplements/")({ component: SupplementsScreen });

/** The user's supplements and what one dose contains. */
function SupplementsScreen() {
  const { data } = useSupplements();
  return (
    <Screen
      tone="nutrition"
      back="/nutrition"
      title="Supplements"
      footer={
        <Link
          to="/nutrition/supplements/$id"
          params={{ id: "new" }}
          className="mb-3 flex h-13 items-center justify-center gap-2 rounded-md bg-ink text-[17px] font-semibold text-on-ink active:opacity-70"
        >
          <PlusIcon className="size-5" />
          Supplement
        </Link>
      }
    >
      <div className="mt-2">
        {data?.map((s) => (
          <Link
            key={s.id}
            to="/nutrition/supplements/$id"
            params={{ id: s.id }}
            className="flex min-h-14 items-center gap-3 border-b border-line py-2 active:opacity-60"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[17px]">{s.name}</span>
              <span className="num block text-[13px] text-ink-2">
                {amountsText(s.nutrients, SUPPLEMENT_KEYS)}
              </span>
            </span>
            <ChevronIcon className="shrink-0 text-ink-3" width={18} height={18} />
          </Link>
        ))}
      </div>
    </Screen>
  );
}
