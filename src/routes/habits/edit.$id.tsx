import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useHabitsDay } from "../../features/habits/api";
import { HabitEditor } from "../../features/habits/HabitEditor";
import { Screen } from "../../ui/Screen";

export const Route = createFileRoute("/habits/edit/$id")({ component: EditHabit });

/** Add (`new`) or edit a habit. */
function EditHabit() {
  const { id } = Route.useParams();
  const { data } = useHabitsDay();
  const navigate = useNavigate();
  const habit = data?.habits.find((h) => h.id === id);
  // A new habit's color depends on the others', so it waits for them too.
  if (!data || (id !== "new" && !habit)) {
    return (
      <Screen tone="habits" back="/habits/settings">
        {null}
      </Screen>
    );
  }
  return (
    <HabitEditor
      key={id}
      habit={habit}
      used={data.habits.map((h) => h.color)}
      onDone={() => navigate({ to: "/habits/settings", replace: true })}
    />
  );
}
