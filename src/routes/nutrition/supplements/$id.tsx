import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useSupplements } from "../../../features/nutrition/api";
import { SupplementEditor } from "../../../features/nutrition/SupplementEditor";
import { Screen } from "../../../ui/Screen";

export const Route = createFileRoute("/nutrition/supplements/$id")({ component: EditSupplement });

/** Add (`new`) or edit a supplement. */
function EditSupplement() {
  const { id } = Route.useParams();
  const { data } = useSupplements();
  const navigate = useNavigate();
  const supplement = data?.find((s) => s.id === id);
  if (id !== "new" && !supplement) {
    return (
      <Screen tone="nutrition" back="/nutrition/supplements">
        {null}
      </Screen>
    );
  }
  return (
    <SupplementEditor
      key={id}
      supplement={supplement}
      onDone={() => navigate({ to: "/nutrition/supplements", replace: true })}
    />
  );
}
