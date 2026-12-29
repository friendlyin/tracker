# Requirements and iterations

Self-hosted personal health-tracking PWA for one person or a household. Each person has a separate,
private account.
Mobile-first, minimal, data-first UI (see principles in [CLAUDE.md](../CLAUDE.md)). The app has no AI;
Claude reads and writes data through the app's MCP server.

**Priority:** workouts → nutrition (kcal/protein) → water → focus energy, all built and used locally
first. Then deploy to Cloudflare and connect Claude, then stats, offline, habits, goals and timers,
a weekly score, WHOOP, mood.

**Order of work**

| # | Iteration | Status |
|---|---|---|
| 0 | Foundation | ✅ |
| 1 | Platform base (local) | ✅ |
| 2 | Workouts | ✅ |
| 3 | Nutrition + tracking engine + local MCP server | ✅ |
| 4 | Water + level engine | ✅ |
| 5 | Focus energy | ✅ |
| 6 | Deploy to Cloudflare, login, connect Claude | ✅ |
| 7 | Stats engine and Overview | ✅ |
| 8 | Offline-proof logging | ✅ |
| 9 | (WHOOP, moved to 14) | |
| 10 | Habits | ✅ |
| 11 | Mood and emotions | |
| 12 | Goals and timers | ✅ |
| 13 | Weekly score | ✅ |
| 14 | WHOOP | ✅ |
| 15 | Design picks, habit identity and a clearer habits screen | ✅ |
| 16 | Screen review: color, focus, week, stats, day, workouts options | ✅ |
| 17 | Nutrients, supplements and switchable targets | ✅ |

Until iteration 6 everything runs locally (`pnpm dev`, local D1, dev user). The phone can open the dev
server over the home network for testing (`pnpm dev --host`), but the PWA is installed for real only
after the deploy.

## Global requirements

- **Accounts:** a few users, closed registration, data never shared between accounts.
- **Navigation:** the home screen is a grid of feature widgets; tapping a widget opens the feature. No
  tabs or side menu. A top-right icon opens profile/settings. Feature settings live inside the feature.
- **Timezones:** the user's day follows the device's current timezone, so travel works.
- **Units:** kg, ml, kcal, grams. The week starts on Monday.
- **Day schedule:** one user setting, wake time and sleep time (default 07:00–23:00). Water and focus
  both use it for their day/night behaviour. Once WHOOP is connected (iteration 14), actual sleep and
  wake times replace these defaults day by day.
- **MCP:** the app exposes an authenticated MCP server so Claude can read data (for insights) and
  write data (meals, exercises, targets, etc.).
- **Design process:** UI elements are built in 2–3 variants with an in-app switcher; the maintainer picks one.
- **Open source:** the repository is public from day one. It contains no personal information about
  any user: no names, emails, health data, account ids or personal URLs. Default settings are generic
  product defaults, not personal data. Personal values live only in the deployed app's database,
  Cloudflare secrets and dashboard, and git-ignored local files. See "Open source and private data" in
  CLAUDE.md.
- **Shared engines:** features are built on three shared engines (below), not on one-off logic.
  A new tracker or chart should mostly be configuration.

## Shared engines

Each engine is built together with its first real feature and generalised when the second feature uses
it. Engines are not built up front without a user.

### Tracking engine (first user: nutrition, iteration 3)

One model for "things the user logs".
- **Tracker:** a definition with key, kind, unit, settings and targets. System trackers include water,
  meal, focus session, unfocus, sleep quality and habits. Habits are user-defined items of the
  system `habit` tracker (their definitions are in a `habit` table); fully user-defined trackers come
  later.
- **Entry:** one logged event, stored the same way for every tracker: tracker, time (UTC + timezone +
  local date), value, duration or start/end, tags, note, data (JSON for tracker-specific fields such as
  meal macros), source (app / mcp / whoop).
- **Entry kinds:**
  - **quantity:** water ml, meal kcal and macros
  - **session:** deep focus, moderate focus, unfocus; with a start/stop timer or minutes added
    afterwards
  - **check:** habit done
  - **choice/scale:** sleep quality, mood
- Shared UI building blocks: quick-log buttons, timer, entry list with edit/undo.
- MCP tools are domain-named (`log_meal`, later `log_water`), so it is obvious to Claude what to call.
  Generic `log_entry` / `list_entries` tools come only with user-defined trackers, so Claude never has
  two ways to log the same thing.
- **Implementation (iteration 3):**
  - System trackers are defined in code (`shared/tracking/trackers.ts`): key, kind, unit, a zod schema
    for `data`, and a function that rolls one day's entries into `metric_daily` rows.
  - There is no `tracker` table until user-defined trackers exist.
  - All entries live in one `entry` table. `worker/services/entries.ts` provides the generic
    log/update/delete/list functions and keeps the rollups current.

Workouts keep their own tables (exercises, sets, warm-ups need more structure), but they feed the same
metrics engine.

### Level engine (first user: water, iteration 4; second: focus energy, iteration 5)

A level that changes over time on its own and is moved by entries. It is a pure function in `shared/`:
`simulate(config, entries, from, to)` returns the level timeline, the current value and the state.
- **Drift:** change per hour, which can differ between day and night (from the day schedule) and while a
  session is active (deep focus drains fastest, moderate focus less).
- **Effects:** how an entry changes the level, with an optional response curve (for example, unfocus
  restores more when energy is higher).
- **Bounds:** min, max, and a per-day ceiling (bad sleep lowers the ceiling).
- **Daily start:** start value at wake time (for focus, set by sleep quality).
- **States:** thresholds that map the level to `ok / suggest / recommend / urgent`, including
  "stayed at threshold longer than N minutes" (water urgency).
- The home widget, feature screen and MCP state tool all read the same simulation output.

Water is a debt that rises over time and drinking lowers it. Focus energy falls over time and unfocus
and sleep raise it. Both are configurations of this one engine.

**Implementation (iteration 4):**
- `shared/level/engine.ts`: `simulate(model, { start, entries, to, clock })`.
  - A model has bounds, a rate per hour for each phase (awake / asleep) and an `apply(level, entry)`
    effect.
  - The clock says when the phase changes (from the day schedule, `shared/schedule.ts`).
  - The result is a piecewise-linear timeline, with a point wherever a bound is hit.
- Helpers on the timeline:
  - `durationWhere` (time at or past a threshold);
  - `heldSince`;
  - `classify` (threshold rules, most severe first, with an optional minimum time; held time can be
    limited to "since the last wake");
  - `firstReach`.
- The engine has no tables: it runs on every read over the entries and settings, in the Worker and in
  the PWA.

**Extensions (iteration 5, for focus energy):**
- **Spans:** entries can run for a while (`spans: {from, to, kind}`). The rate takes the phase and the
  set of active span kinds, so drift depends on what is happening.
- **Response curves:** a rate can be affine in the level (`{base, perLevel}`, dL/dt = base +
  perLevel × L).
  - It is solved in closed form, including the time a bound is hit.
  - Curved stretches get a point every 5 minutes, so the timeline stays piecewise linear and the
    helpers still apply.
- **Daily ceiling:** a feature that restarts each day builds its model per day, with `max` set to that
  day's ceiling. No extra engine concept is needed.
- **New helpers:** `firstFall` (for forecasts) and `minLevel`.
- **Shared finalisation:** rollups that keep changing while a day is open are written once the day is
  over. `worker/services/levels.ts` handles this for any level feature: a closed day is written on the
  first read of a new day, at most 14 days back, and a write to a finalised day writes it again.

### Metrics and stats engine (rollups from iteration 2; full UI in iteration 7)

- **Metric registry:** each feature registers metrics with an id, label, unit, how days combine into
  weeks and months (sum / avg / min / max), which direction is better, an optional dimension (muscle
  group, exercise, tag), what a day without a row means (`zero`: nothing drunk; `unknown`: nothing
  logged) and the metric holding its target. Targets are stored per day as their own metrics, because
  they depend on the day (workout vs rest day) and change over time.
- **Daily rollup:** a `metric_daily` table (user, local date, metric, dimension → value) updated on
  every write. Every stats query reads this small table, aggregated per bucket in SQL, which keeps D1
  reads and CPU low.
- **Periods:** calendar periods, paged with ‹ ›: week (Mon–Sun) and month (default) by day, 3 and 6
  calendar months by week, 12 months by month. Sums show totals or daily averages; averages count every
  elapsed day for `zero` metrics and only logged days for `unknown` ones.
- **Chart primitives** (hand-written SVG), shared everywhere: bars against a target, line, sparkline,
  calendar heatmap. Tap or slide to read a value; no hover.
- **Views:**
  - Feature stats screens are presets (a list of metrics) over the same engine.
  - An **Overview** screen shows all features for the selected period on one shared time axis. Tapping
    a day shows that day across all features.
- **MCP:** `list_metrics`, `get_metrics(metrics, from, to, bucket)`, `get_progression(from, to)`,
  `get_day(date)`. Generic tools let Claude analyse across features.

---

## Iteration 0: Foundation ✅

Project scaffold (React + Vite + Cloudflare Worker + D1), dependencies, git repository, project
principles (`CLAUDE.md`), infrastructure analysis and these docs.

## Iteration 1: Platform base (local) ✅

The app shell and everything a deploy needs, running locally. The deploy itself moved to iteration 6.

- Auth code: Cloudflare Access JWT verification (fails closed) and a dev user on localhost. Testing it
  for real happens in iteration 6.
- Open-source basics: public README with self-hosting instructions, LICENSE, private-data guard
  (pre-commit check against a local, git-ignored list of private terms).
- App user record: id, email, name, timezone, day schedule.
- App shell: home widget grid (placeholders), top-right profile/settings, timezone sync.
- Design foundations: tokens (color, type, spacing), base components, anti-generative-AI review.
- Dev variant switcher (`useVariant`), usable on the phone behind a dev-mode toggle.
- PWA: manifest, proper icons (incl. Apple touch icon), app-shell caching, install on iPhone.
- Query cache persistence (offline read).

## Iteration 2: Workouts ✅

Weekly-volume-driven gym logging where exercises are chosen in the gym.

**Muscle groups and targets**
- 9 groups: chest, back, shoulders, biceps, triceps, quads, hamstrings & glutes, core, calves.
- Each group has its own weekly working-set target, set in settings. Defaults: 12 for chest, back,
  shoulders, quads, hamstrings & glutes; 9 for biceps, triceps, core; 3 for calves.

**Exercises and muscle contributions**
- Each exercise has a contribution per muscle group: 1.0 for primary groups, 0.5 for secondary (0.25
  allowed for minor involvement). Example: bench press = chest 1.0, triceps 0.5, shoulders 0.5.
- Weekly sets for a group = Σ (working sets × contribution). Shown in 0.5 steps.
- Seeded library of basic exercises with contributions, recommended sets and reps.
- Add a custom exercise in the gym: name, muscle contributions (primary group required, secondary
  optional), recommended sets and reps.

**Sets**
- Each set is **warm-up** or **working**, with reps × weight (weight optional for bodyweight).
- Warm-ups are optional per exercise. They are recorded and shown as a reference (what weight to warm up
  with) but **do not count** toward weekly targets.

**Weekly budget and recommendations**
- Per group: working sets done vs target this week (Mon–Sun), remaining sets.
- Suggested sets today = remaining ÷ remaining planned workouts this week (workouts/week setting,
  default 3).
- Groups that are already complete drop to the bottom. Groups at risk (many sets left, few days left)
  are highlighted.

**Workout flow**
1. Start a workout.
2. The workout screen shows groups by priority, with today's suggested sets.
3. Tap a group to open its exercise list, most-used first.
4. Tap an exercise to open the logging screen. It shows the recommended sets × reps and the previous
   result for this exercise (warm-ups and working sets with reps and weight). Inputs are prefilled from
   the previous result, so a matching set is one tap.
5. Go back and add more exercises. Several per group are allowed.
6. Finish the workout. It becomes the baseline for next time and feeds stats.

**Other**
- Settings: a weekly set target per group, workouts per week, program mode (default
  "full body"; upper/lower and focus modes are in the backlog, and the data model is ready for them).
- Home widget: working sets done this week / remaining this week.
- Metrics: workouts count, working sets per group, per-exercise top set and estimated 1RM (lets weight
  progress be compared across different rep counts).
- MCP:
  - workout data: `get_weekly_volume`, `list_workouts(period)`, `get_workout(date)`,
    `get_exercise_history`, `log_workout`
  - exercise library: `list_exercises`, `create_exercise`, `update_exercise` (incl. muscle
    contributions), `archive_exercise`

**Status:** done (2026-11-19). The MCP tools above are
implemented as service functions in `worker/services/workouts.ts`; since iteration 3 they are MCP tools
(`worker/mcp/tools/workouts.ts`):

| MCP tool | Service function |
|---|---|
| `get_weekly_volume` | `getWeekPlan` |
| `list_workouts(period)` | `listWorkouts({ from, to })` |
| `get_workout(date)` | `listWorkouts` for the date + `getWorkout` |
| `get_exercise_history` | `getExerciseHistory` |
| `log_workout` | `logWorkout` |
| `list_exercises` / `create_exercise` / `update_exercise` / `archive_exercise` | same names |

**Implementation notes**
- Weekly sets per group are floored to 0.5 for display. Today's suggested sets are rounded up to whole
  sets.
- Remaining planned workouts = max(1, min(workouts per week − workouts done, days left in the week)).
  While a workout is active, today counts as one of them. Once today's workout is finished, the plan
  moves on to the next workout.
- Suggested today = what was left before today's workouts ÷ remaining planned workouts, rounded up, so
  it stays stable while logging. A group is at risk when that exceeds 1.5× a normal session
  (target ÷ workouts per week).
- Order: groups with sets left today first, then by remaining sets; completed groups last.
- Groups trained today (at least one working set today, in an active or finished workout) are marked
  in the budget grid with today's sets (`trainedToday` in the plan and in `get_weekly_volume`).
  Variants to pick on the phone (`workouts.today`): a dot before the label, an outline around the
  cell, or today's share as a dark segment of the progress bar.
- Group screen: primary exercises (contribution 1.0) first, then secondary ones; each list is most-used
  first (working sets in the last 8 weeks, then all time).
- Logging prefill: follows last session's set at the same position, carries today's values after a
  deviation (`shared/workouts/prefill.ts`). The default set kind is warm-up until last session's number
  of warm-ups is reached. No automatic weight progression.
- Logging the first set starts a workout automatically. A workout with no new set for 3 h is closed at
  its last set; a workout finished without sets is deleted.
- Weight steps: 2.5 kg for barbell and machine, 1 kg for dumbbell (per dumbbell) and cable.
- Design variants chosen (2026-11-19): home grid **tiles** (2-column square widgets), budget list
  **grid** (2-column cells per muscle group), set entry **steppers** (− / + around kg and reps).
  Rejected: home rows / lead, budget bars / big numbers, on-screen keypad.

## Iteration 3: Nutrition + tracking engine + local MCP server ✅

Meals are logged by Claude (MCP), mostly from meal photos. The app has no meal input: it shows the
day's budget and the meals.

- **Targets** (settings screen in the app, also via MCP): workout day 2600 kcal, rest day 2200 kcal,
  protein 180 g on both. (Fat, carbs and nutrient targets, and switching targets off: iteration 17.)
- **Day type:** "workout" when a workout is dated that day, otherwise "rest". A manual override (toggle on
  the nutrition screen, or `set_day_type`) wins; "Auto" removes it. It decides which targets apply.
- **Nutrition screen:**
  - kcal and protein: consumed / target, plus what is left.
  - Over the kcal target shows "+150 kcal over" in the warning colour. Protein at or above target is
    "reached" (ok colour), because going over is fine.
  - Fat and carbs consumed.
  - The meals, read-only (time, name, kcal, protein); tapping one shows its items.
  - Previous and next day in the footer.
- **Home widget:** kcal left (or over) and protein left for today.
- **Photos are never stored** or sent to the app. Claude sends only the estimated numbers.
- **MCP server (local):** `/mcp` with all tools so far (workouts and nutrition).
  - Locally it acts as the dev user without OAuth (localhost and private network addresses only).
    Connect with `claude mcp add --transport http tracker-dev http://localhost:5173/mcp`.
  - In production it answers 401 until OAuth lands in iteration 6.
- **MCP tools:**
  - meals:
    - `log_meal`: name, kcal and proteinG required; fatG, carbsG, items, time and note optional. Returns
      the meal and the day's totals, so the photo flow is one call.
    - `update_meal`, `delete_meal`, `list_meals(date | from–to)`.
  - day:
    - `get_day_summary(date)`: totals, day type, targets, remaining, over, meals.
    - `list_day_summaries(from, to)`: daily totals and the targets that applied.
    - `set_day_type(date, workout | rest | auto)`.
  - targets: `get_nutrition_targets`, `set_nutrition_targets`.
  - workouts: the iteration 2 tools (`get_weekly_volume`, `list_workouts`, `get_workout`,
    `get_exercise_history`, `log_workout`, `list_exercises`, `create_exercise`, `update_exercise`,
    `archive_exercise`), plus `get_workout_settings` / `set_workout_settings`.
- **Flow:** photo → Claude estimates → `log_meal` → Claude answers with what is left today.

**Status:** done (2026-11-19).

**Implementation notes**
- Meals are entries of the `meal` tracker: kcal in `entry.value`, name, macros and items in
  `entry.data`.
- Day overrides are stored in `day_type`; days without an override follow workouts.
- Rollups in `metric_daily`:
  - `nutrition.kcal`, `nutrition.protein_g`, `nutrition.fat_g` and `nutrition.carbs_g`.
  - `nutrition.kcal_target` and `nutrition.protein_target` are written only for days with meals, so
    stats compare against the target that applied then.
- When rollups change:
  - Changing the targets updates today's rollup only.
  - Creating or deleting a workout refreshes that day's targets, since it can change the automatic day type.
- MCP:
  - Stateless Streamable HTTP via `@modelcontextprotocol/sdk`: one server per request, bound to the
    authenticated user.
  - Times are exchanged as local ISO 8601 with offset; "today" follows the user's latest timezone from
    the app.
  - Domain errors (not found, invalid) come back as tool errors.
- Home and nutrition queries refetch every time the app opens or regains focus, because Claude changes
  the data from outside the app.
- Design variants chosen (2026-11-19): nutrition summary **big** (kcal and protein side by side with
  large numbers), home tile **split** (kcal and protein as two equal numbers with bars). Rejected:
  summary bars / compact rows, kcal-led home tile.

## Iteration 4: Water (+ level engine) ✅

Water "debt" that builds up through the day and is paid off by drinking. Unlike meals, water is
logged in the app (and by Claude).

- **Settings** (water settings screen, also via MCP):
  - daily target 3000 ml, cap 500 ml;
  - night factor 0.25, urgency delay 60 min;
  - credit factor 0.3, credit cap 200 ml;
  - quick amounts 250 / 500 ml.

  The day schedule (wake and sleep time) comes from the profile.
- **Model:** one level from −credit cap to +cap. Above zero it is pending water; below zero it is credit.
  - **Rate:** pending rises at a rate that adds up to the daily target over 24 h, slower while asleep:
    - day rate = target / (awake hours + night factor × asleep hours);
    - night rate = day rate × night factor;
    - with 07:00–23:00 and 3 l, that is 167 ml/h by day and 42 ml/h at night.
  - It stops at the cap.
  - **Drinking** pays off pending first. Water beyond that becomes credit: credit + extra × 0.3, at most
    200 ml.
    - Credit is used up at the build-up rate, so it delays the next build-up.
    - Example: 500 ml when 200 ml is pending gives 90 ml credit, about 32 min of delay.
    - The whole amount counts toward the day's total.
  - **Continuity:** the level carries over between days, so the night's build-up is there at wake.
    - The simulation starts at the previous day's wake time with nothing pending.
    - Any drink larger than what is pending clears the history, so this start is effectively exact.
- **States:**
  - `ok` below the cap.
  - `recommend` at the cap.
  - `urgent` at the cap for longer than the urgency delay. The delay counts from the last wake time, so
    a night at the cap does not make the morning urgent.
  - Only urgent highlights the home tile (solid warning colour).
- **Home tile:** pending ml, today's total against the target, and a one-tap button for the first quick
  amount (a glass from home in one tap). Tapping elsewhere opens the water screen.
- **Water screen:**
  - pending, plus credit as "+90 ml ahead · 32 min";
  - today's total / target;
  - the two quick buttons and a custom amount, all in the footer;
  - undo for 5 s after a tap;
  - today's entries, each with a delete button;
  - settings.
- **Metrics:**
  - `water.intake_ml` per day;
  - `water.target_ml`, written for days with water;
  - `water.at_cap_min`, awake minutes at the cap.
- **MCP tools:**
  - `log_water(ml, time?, id?)` returns the entry and the state.
  - `delete_water(id)` and `list_water(date | from–to)`.
  - `get_water_state`: pending, credit, `buildUpAt`, state, `cappedAt`, total vs target.
  - `get_water_settings` and `set_water_settings`.

**Status:** done (2026-11-19).

**Implementation notes**
- Drinks are entries of the `water` tracker (ml in `entry.value`, no data). No new table.
- The simulation lives in `shared/water/model.ts` and runs in the Worker (MCP) and in the PWA.
  - The API returns its inputs: settings, schedule, timezone, and entries for yesterday and today.
  - The PWA runs the simulation again every minute and after every write, so pending rises live
    without refetching.
  - Writes are optimistic, with client-generated ids.
- `water.at_cap_min` keeps changing while a day is open, so it is written only for closed days.
  - On the first water read or write of a new day, the days since the last run are finalised (at most
    14, never before the first water entry).
  - A write to an already finalised day recomputes that day and the next one.
  - The last finalised date is kept in `user_setting` key `water.finalized`.
- The app's quick amount and the MCP tools go through the same `logWater` service.
- Design variants chosen (2026-11-19):
  - Water screen: today's total is the big number, with what is due below it.
  - Home tile: led by what is due, with today's total below.
  - Rejected: a water screen led by what is due (with or without a curve of the day), and a home tile
    led by the total.

## Iteration 5: Focus energy ✅

The problem: knowledge work often means long stretches of focus and information intake without
deliberate unfocus, and the need for a break is noticed only when already exhausted. The app models a **focus energy** level and prompts for unfocus *before* it runs
out. It is a second configuration of the level engine.

**Model** (proposed defaults, all configurable; calibrate after 1–2 weeks of use)
- Scale 0–100.
- **Sleep** sets the day's start and ceiling. One tap in the morning:

  | Sleep | Start | Ceiling |
  |---|---|---|
  | good | 100 | 100 |
  | ok | 85 | 90 |
  | bad | 70 | 80 |

  Energy can never go above the day's ceiling. Later WHOOP sleep
  performance and recovery replace the manual choice.
- **Drain** while awake depends on what is happening. Three tiers, each a rate in total (not added on
  top of each other):

  | Tier | Examples | Drain per hour |
  |---|---|---|
  | baseline | ordinary activity, chores, commuting | 3 |
  | moderate focus | podcasts, films/series, reading | 6 |
  | deep focus | focused work or study sessions | 12 |

  If sessions overlap, the higher drain applies. The examples are tags on moderate sessions and can be
  edited in settings.
- **Unfocus restores** energy, and it works better when there is more energy left:
  restore per minute = 1.0 × (0.2 + 0.8 × level/100).
  - At 0% it takes about 5 min to gain 1 point.
  - At 40% one minute gives about 0.5 points.
  - At 80% one minute gives about 0.85 points.
  - Passive drain pauses during unfocus.
- **States:** ≤ 60 suggest (subtle), ≤ 40 recommend (widget highlighted), ≤ 20 urgent (strong
  highlight). The prompt comes well before zero.
- Example day: 07:00 good sleep = 100 → 1 h ordinary → 97 → 3 h focus → 61 (suggest) → 1 h ordinary
  → 58 → 2 h focus → 34 (recommend) → 20 min unfocus → ~44 → 2 h film (moderate) → 32.

**Logging**
- Deep and moderate focus and unfocus: a live start/stop timer, or minutes added afterwards. Added
  minutes have no time of day (see "Added minutes" below). A moderate session has a tag (podcast,
  film, reading, ...). An optional type tag for unfocus comes later (walk, nap/NSDR, meditation,
  nature).
- Sleep quality: one tap (good / ok / bad); the focus widget asks for it until it is set for the day.

**Views**
- Home widget: current energy and state.
- Focus screen: level curve for today, sessions by tier, unfocus minutes, quick actions.
- Metrics: deep focus minutes and sessions, moderate focus minutes (by tag), unfocus minutes, lowest
  energy, time below each threshold.

**MCP**
- state: `get_focus_state` (energy, ceiling, sleep, state, the running timer, `next`, today's
  minutes)
- logging:
  - `log_focus_session(tier deep | moderate, minutes, tag?, id?)` and `log_unfocus(minutes, id?)`,
    for minutes added afterwards (no time of day);
  - `start_focus(kind deep | moderate | unfocus, tag?)` and `stop_focus(time?, id?)`, for timers;
  - `set_sleep_quality(quality, date?)`.
- entries: `list_focus(date | from–to)`, `update_focus_entry` (minutes, tag) and `delete_focus_entry`
- settings: `get_focus_settings`, `set_focus_settings`

Push reminders for focus and water: see "Timers and notifications".

**Decided details**
- **Rates:** only the first rule that applies counts, in this order:
  - unfocus restores 12 + 0.48 × energy per hour (1.0 × (0.2 + 0.8 × L/100) per minute);
  - deep focus drains 12 per hour;
  - moderate focus drains 6 per hour;
  - the awake baseline drains 3 per hour;
  - asleep, nothing changes.

  Overlapping sessions therefore take the higher drain, and unfocus pauses the drain.
- **Day start:** each day starts fresh at the wake time, from the start energy for that day's sleep.
  - Setting sleep before the wake time starts the day at that tap, and counts as awake.
  - Until sleep is set, the default (ok: start 85, ceiling 90) is assumed, and the home tile asks for
    it.
- **Added minutes** have no time of day. They apply at once when added, so they never overlap
  anything, and two in a row both count:
  - deep or moderate: the tier's drain beyond the baseline, which already ran for that time (30 min of
    deep focus is −4.5);
  - unfocus: the restore over that many minutes from the current energy, plus the baseline it paused.
- **One timer at a time:** starting a timer stops the running one. A timer stopped within a minute was
  a mis-tap and is removed.
- **Forecast:** `next` is the next threshold crossed if the current activity continues, for example
  "↓ 40 in 1 h 20", or "↑ 40 in 12 min" during unfocus.
- **Home tile:**
  - energy, out of the day's ceiling;
  - the running timer;
  - one button that starts deep focus or stops whatever is running; until sleep is set, three sleep
    buttons take its place.
  - Suggest colours the number, recommend outlines the tile, urgent fills it with the warning colour.
- **Focus screen:**
  - the sleep picker, which stays changeable;
  - energy with the forecast, and a 0–100 bar with ticks at the thresholds;
  - today's minutes per tier;
  - the day's sessions; tap one to change its length or tag, or delete it;
  - in the footer: the running timer with Stop, one Start button, and "+" to add minutes. Start
    opens a sheet to pick deep, moderate (or one of its tags) or unfocus. "+" asks for the kind, the
    tag and the minutes, with no time;
  - settings.
- **Metrics:**
  - for every day: `focus.deep_min`, `focus.deep_sessions`, `focus.moderate_min` (dimension: tag),
    `focus.unfocus_min` and `sleep.quality` (3 good, 2 ok, 1 bad);
  - for closed days with sessions or sleep set: `focus.min_energy`, `focus.low_suggest_min`,
    `focus.low_recommend_min` and `focus.low_urgent_min` (minutes at or below each threshold, from the
    day's start until the sleep time or the end of a later session).

**Implementation notes**
- Two trackers:
  - `focus` (session), with the kind and tag in `data`:
    - timers: the start is in `occurred_at`, the end in `ended_at` (null while running);
    - added minutes: the minutes are in `value`, and `occurred_at` is when they were added. In the
      level engine they are entries with an instant effect; timers are spans.
  - `sleep` (choice): one entry per local date, value 3 / 2 / 1.
- No new table and no migration.
- The simulation is `shared/focus/model.ts`. Like water, the API returns its inputs, and the PWA runs
  it again every minute (every 15 s while a timer runs) and after optimistic writes.
- Running timers are always loaded, whatever day they started on.
- Each session in today's list shows how much it moved energy (`entryEffects`), also returned by
  `list_focus` as `energy`. It is the total change while it ran, including the normal awake drain,
  so it matches the bar (90 min deep: −18). Added minutes, which apply at once, get the same total
  as a timer of that length.
- The closed-day stats are finalised through the shared `levels.ts`. The last finalised date is in
  `user_setting` key `focus.finalized`.
- Design variants chosen (2026-11-19):
  - Focus screen: energy with the forecast and a 0–100 bar with ticks at the thresholds.
  - Home tile: energy, the running timer and a 0–100 bar.
  - Rejected: a curve of the day under the number, a curve-led layout, and a tile with the forecast
    line. The curve component was removed; charts come with the stats engine (iteration 7).

**Status:** done (2026-11-19).

## Iteration 6: Deploy to Cloudflare, login, connect Claude ✅

Everything from iterations 1–5 goes live on your own Cloudflare account.

- Cloudflare setup steps A1–A8 ([cloudflare-setup.md](cloudflare-setup.md)): account, GitHub repository
  connected to Workers Builds (deploy on every push to `main`, migrations run on deploy), free
  `*.workers.dev` address.
- **Cloudflare Access** with email one-time-code login and an email allowlist. Run the 30-minute test
  on the iPhone: log in, Add to Home Screen, reopen the next day, check the bypass for the MCP paths.
  Fall back to Better Auth (email + password) only if it fails; otherwise remove `better-auth`.
  ✅ Done: login works in the installed PWA, and the bypass works on `workers.dev` (a second Access
  application with one destination per path). `better-auth` is removed.
- **MCP OAuth:** `@cloudflare/workers-oauth-provider` (step B1), so claude.ai (web, desktop, mobile)
  and Claude Code connect with each person's own login. ✅ Built: the Worker is the authorization
  server; `/authorize` stays behind Access (the user logs in with the email code, then allows the
  client on a consent page); `/mcp`, `/token`, `/register` and `/.well-known/` bypass Access. Claude
  stays connected while used (refresh grant with a 30-day idle expiry). No secrets; OAuth state in
  KV (`OAUTH_KV`, created on deploy). MCP server version 0.6.0. Verified: claude.ai connects with
  its published identity (client ID metadata document).
- **Settings → Claude** (2026-12-28): each person connects their own Claude from the app, by a link
  that opens Claude's connector dialog filled in, or by copying the MCP address. Variant
  `settings.claude`: **link** (one row) or **steps** (the three steps, with the email to log in as).
- Install the PWA on the phone. ✅ Production starts fresh; local test data stays local.

## Iteration 7: Stats engine and Overview ✅

The full metrics UI on top of the rollups that features have been writing since iteration 2:
- one period selector
- shared chart primitives
- feature stats screens as presets

Workouts preset:
- workouts on a timeline
- weight / estimated-1RM progression per exercise
- aggregated progression per muscle group, i.e. average change across its exercises (improving or not,
  by how much)

Nutrition, water and focus presets show daily (or averaged) values against targets.

Overview: all features in one screen for the selected period, plus a day detail view.

MCP: `list_metrics`, `get_metrics` for cross-feature insights.

**Notes (7a: engine, charts, workouts):**
- One period for every stats screen (W / M / 3M / 6M / Y with ‹ ›), kept while moving between them;
  the kind is remembered on the device.
- Workouts stats (chart icon in the workouts header):
  - workouts and working sets in the period against the plan so far (workouts per week and the weekly
    set targets × elapsed weeks; current settings, so past periods use today's targets);
  - timeline: a calendar of sets per day for a month, bars per day for a week, bars per week against
    the weekly target for 3 and 6 months, the average week per month for a year;
  - per muscle group: sets against its target so far and the strength trend;
  - per exercise: a sparkline and the trend; tapping opens the exercise's progress (best e1RM per
    session with the trend line, top sets, the sessions).
- Strength trend: a least-squares line through each session's best estimated 1RM (Epley), as the %
  change from the first to the last session in the period; needs 3+ sessions. Exercises done without
  weight in most sessions use best reps (`exercise.best_reps`, backfilled by migration 0003). A muscle
  group's trend is the mean of its primary exercises' trends.
- Variants to pick on the phone: `stats.progress` (sparkline rows or change bars).
- Design variant chosen (2026-11-29): `stats.period` **top** (the period selector under the title).

**Notes (7b: other features, Overview, day):**
- Each feature screen has a chart icon next to its settings, opening its stats:
  - nutrition: kcal and protein as daily averages over logged days against the targets that applied,
    days on target (kcal is a budget: at or under), fat and carbs averages; a day opens that day's
    nutrition;
  - water: intake against the target (daily average over every day, days at target) and time at the
    cap;
  - focus: deep focus and sessions, the lowest energy of each day against the thresholds and time
    below each, moderate focus by tag and unfocus, sleep quality as a calendar.
- Overview (from home): sets, kcal, protein, water, deep focus and sleep on one time axis. Sliding
  across selects a day, week or month for all of them at once; Open shows that day, or zooms into that
  week or month.
- Day detail: one day across features from the rollups, with links to its workouts and nutrition,
  paging day by day.
- Variants to pick on the phone: `overview.layout` (strips, matrix or cards).
- Design variant chosen (2026-11-29): `home.overview` **icon** (a chart icon in the home header).

| MCP tool | Service function |
|---|---|
| `list_metrics` | the registry |
| `get_metrics(metrics, from, to, bucket)` | `getMetrics` |
| `get_progression(from, to)` | `getProgression` |
| `get_day(date)` | `getDay` |

## Iteration 8: Offline-proof logging ✅

Logging works with no signal (gym): mutations queue in IndexedDB and sync on reconnect, without
conflicts thanks to client-generated IDs. Includes a sync-state indicator.

✅ Built:
- **Outbox** (`src/lib/outbox.ts`): every write from the app goes through `queueWrite`.
  - The write is saved in IndexedDB (separate from the query cache, so a new build doesn't clear
    it).
  - Writes are sent one at a time, in the order they were made, and sync after the app is closed
    and reopened.
  - The screen updates optimistically, and the queries refetch once the queue is empty.
  - Reads send the queue first, so a refetch never hides a write that is still queued.
- **Late replay gives the same result:**
  - the phone sets ids, times and the timezone of each write when it is made;
  - workout start and finish carry the phone's times, and focus minutes carry the time they were
    added;
  - stopping focus names the timer;
  - deleting a workout twice is a no-op;
  - starting workout X while another one is still open ends that one at its last set, so the sets
    queued for X always find it.
- **Server answers:**

  | Answer | What happens to the write |
  |---|---|
  | 2xx | Done. |
  | 404 | Target gone; dropped. |
  | Other 4xx | Dropped and shown as refused. |
  | 401 | Kept, then the Access login. |
  | 5xx or no network | Kept; retried after 2 s, 5 s, 15 s, then every 60 s, and also when the network comes back, the app comes to the front, a new write is made or a screen refreshes. |
- **The main screens work offline after an update:**
  - a new build starts with an empty cache, so after the saved cache is restored the app loads the
    home, workouts, exercises, water, focus and today's nutrition data;
  - the weekly budget numbers update after sync; the logged sets show at once.
- **Indicator** (`src/ui/SyncState.tsx`), in the header of every screen:
  - the count of unsynced writes, hidden when everything is synced;
  - writes the server refused show in the warning color until tapped.
  - Design variant chosen (2026-11-29): **icon** (a cloud and the count).
- **App updates:** a page left open across a deploy could not load screens it hadn't opened yet
  (Safari: "'text/html' is not a valid JavaScript MIME type").
  - The page now reloads as soon as a new build takes over, and it checks for one whenever the app
    comes to the front (`src/lib/pwa.ts`).
  - A chunk that still fails to load triggers one reload.

## Timers and notifications

Countdown timers for focus sessions (and, from iteration 10, time habits), and push notifications
on the phone.

**Countdown timers ✅**
- Starting a timer can set a length: ∞ (count up, the default), 25, 45, 60, 90 or a custom number of
  minutes. The last choice is remembered on the device and also used by the home tile's start.
- The footer and the home tile count down. Past zero they show the overtime (`+3:05`) in the
  warning colour and keep counting: only Stop ends the session.
- At zero the app chimes (Web Audio) and vibrates where the browser can (not iOS), once per timer and
  only while the app is visible. iOS mutes the chime when the phone is on silent.
- With the phone locked or the app in the background, the signal is the push notification (below).
- Stored as `targetMin` in the focus entry's `data`. `start_focus` takes `minutes`;
  `update_focus_entry` takes `targetMin`.

**Push notifications ✅**
- Enabled per device in Settings → Notifications → This device (a tap asks for permission). "Send
  test" checks delivery.
- Sent:

  | Notification | When | Switch (default) |
  |---|---|---|
  | Water: "500 ml due" | pending water reaches the cap | water settings: at the cap (on) |
  | Water: "500 ml due for 1 h" | the urgency delay after that (awake time) | water settings: when urgent (on) |
  | "Energy 40": time for an unfocus break | energy falls to a threshold (the forecast assumes the running session continues) | focus settings: remind at 60 / 40 / 20 (40 on) |
  | "Deep focus" / a habit's name: "90 min done" | a countdown reaches zero | Settings: timer ends (on) |

- Reminders are sent only while awake: one that falls in the night waits until the wake time (if its
  condition still holds). Each occurrence is sent once; energy that recovers and falls again sends
  again. A reminder more than 30 minutes late (push was off) is dropped.
- A notification opens its screen. A newer one of the same kind replaces the older one.
- MCP: `set_water_settings` (`remindCap`, `remindUrgent`) and `set_focus_settings` (`remind`). Devices
  are not exposed to Claude.

**Implementation notes**
- `shared/notify/plan.ts` computes the reminders from the same simulations as the app
  (`capReachAt`, `fallTime`), plus the running countdown. It is pure and unit-tested.
- After every successful API write (a middleware) and every MCP write tool, the server replans the
  user and stores the next due time in `notify_due`. A cron runs every minute, replans the users that
  are due, sends, and stores what was sent in `user_setting` key `notify.sent`.
- Web Push without a library (`worker/push/webpush.ts`): RFC 8291 encryption and a VAPID token with
  WebCrypto, checked against the RFC's example. A device whose push service answers 404 or 410 is
  removed.
- The service worker imports `public/push-sw.js` for `push` and `notificationclick`. Every push shows
  a notification (iOS revokes subscriptions that receive silent pushes).
- Registering the device calls the API directly, not through the outbox: it needs a connection anyway.

**iOS limits** (web apps, not native)
- No live, counting timer in notifications or on the lock screen: Live Activities and ongoing
  notifications are native-only. A notification arrives when the countdown ends instead.
- No vibration API. The end notification's sound and haptic come from iOS.
- No scheduled local notifications: every reminder is a Web Push sent by the server.
- Push works only in the app added to the Home Screen (iOS 16.4+), and each device enables it from a
  tap.

## Iteration 9: WHOOP

Moved to iteration 14, after goals and the weekly score.

## Iteration 10: Habits ✅

Custom habits the user adds and tracks, each due on chosen weekdays (or every day).

**Habit kinds**
- **check:** done or not;
- **time:** a target in minutes, logged by hand or with a timer that counts down from the time left
  (the shared countdown timer);
- **count:** a target number of repetitions;
- **amount:** a target with the user's own unit (km, pages, ml, …).

A time habit can count for focus energy as deep, moderate or unfocus, or not at all. The starter habit
every user gets once is a daily 10-minute meditation, counted as moderate focus.

**Screens**
- Habits (`/habits`):
  - today's left count;
  - one row per habit: progress against the target, this week's dots (done, missed, still due, blank
    when not scheduled or before the habit existed; replaced in iteration 15);
  - one action per kind: check, +1, + (amount sheet), or play/stop and + minutes for time habits;
  - done habits sink and dim; habits not due today come last and can still be logged;
  - tapping a row shows today's entries, which can be deleted;
  - a running habit timer shows in the footer.
- Settings (`/habits/settings`; the form is its own screen since iteration 17): add, edit (name, kind, target, unit, focus, days), remove, reorder.
- Home tile: habits left today.
  - Design variant chosen (2026-11-29): `habits.tile` **count** (the number with a bar).

**MCP**

| MCP tool | Service function |
|---|---|
| `list_habits` | `listHabits` |
| `get_habits_day(date?)` | `getHabitsDay` + `dayStatus` |
| `create_habit` / `update_habit` / `archive_habit` | `createHabit` / `updateHabit` / `archiveHabit` |
| `log_habit` | `logHabit` |
| `delete_habit_entry` | `deleteHabitEntry` |
| `start_habit_timer` | `startHabitTimer` (stopped with `stop_focus`) |

Claude sees weekdays as numbers (1 = Monday … 7 = Sunday); the table stores a bitmask.

**Implementation notes**
- Definitions: the `habit` table (migration 0004). Archiving hides a habit and keeps its history.
- Check, count and amount progress: entries of the `habit` tracker, `data.habitId`, `value` = the
  amount (1 for a check). Rollup: `habit.amount` per habit (dimension: habit id).
- Time progress: focus sessions with `data.habitId` and the habit's focus kind, or the kind `other`
  (normal awake drain, not counted as focus). So a habit timer is the one running timer, drains energy
  like its kind, counts down, and shows by name in the focus list. Rollup: `habit.minutes` per habit,
  written by the focus tracker.
- The week's dots come from those rollups; today's progress from the entries, so a running timer
  counts live.
- The starter habit is added on the first habits read, guarded by the `habits.seeded` setting.
- Not built yet: streaks and habit charts in the stats screens.

## Iteration 11: Mood and emotions

Quick check-ins built on the tracking engine:
- how the user feels (UI to explore with variants, e.g. a valence/energy grid)
- why (tags + optional note)
- what affected the mood

Trends come from the stats engine. Claude can correlate mood with sleep, workouts and focus via MCP.

## Iteration 12: Goals and timers ✅

Better inputs for planning: new kinds of focus sessions, a weekly deep focus goal, weekly habit goals,
habits for past days and habit stats, a rest timer between sets, and a fix for typed numbers.

**Typed numbers**
- Every `Stepper` field kept the value inside [min, max] on each keystroke, so typing 120 into a field
  with min 10 gave 1020 ("1" became "10"). The field now keeps what is typed while it has focus,
  sends only valid values, and clamps on blur (`src/ui/stepperText.ts`).

**Focus kinds**
- New kinds: **call** (calls and meetings) drains fastest; **relax** (deep relaxation, NSDR) and
  **nap** (power nap) restore faster than an unfocus break.

  | Kind | Default |
  |---|---|
  | call | drains 18 per hour (deep 12) |
  | relax | restores 2× the unfocus curve |
  | nap | restores 3× the unfocus curve |

- Only the first rule that applies counts: nap, relax, unfocus, call, deep, moderate, baseline.
  Rest kinds pause the baseline like unfocus. Settings: `drain.call`, `boost.relax`, `boost.nap`.
- Start sheet: deep, moderate (and its tags) and call use the length picked at the top; unfocus,
  relax and nap each remember their own length (relax and nap 20 min), shown on a button beside
  them that cycles 10 / 15 / 20 / 25 / 30 / ∞.
- A time habit can count as any kind.
- Metrics: `focus.call_min`, `focus.relax_min`, `focus.nap_min`.

**Weekly deep focus goal**
- Focus settings: `goal` = { unit sessions | minutes, target } or off.
- The first 15 minutes of a deep session are preparation: a session shorter than that does not count;
  a longer one counts as one session and its minutes past the first 15 (60 min → 45). The whole
  session still drains energy as deep focus. Deep sessions of time habits count too.
- Focus screen: this week's progress under the totals; the running deep timer shows a bar until
  minute 15.
- Rollups (`shared/focus/goal.ts`, written by the focus tracker): `focus.goal_sessions`,
  `focus.goal_min`. Migration 0006 backfills them for earlier sessions.
- The PWA gets the week's progress before today from the rollups (`FocusInputsDto.week`) and adds
  today's sessions live (a running one included).

**Weekly habit goals**
- A habit is planned on weekdays (as before) or **per week**:
  - **days done:** on N days a week the day's target is met (a check: done that day);
  - **total:** the week's sum reaches the target: times (check), count, minutes or amount. It has no
    daily target.
- A weekly "days done" habit becomes due today when the days left are just enough for the days still
  needed; until then it sits below today's habits with its week progress (`2/3 days`, `45/120 min`).
- A weekly total's timer counts down what is left of the week.
- Migration 0006: `habit.period`, `week_measure`, `week_target`.

**Past days**
- The habits screen picks a day back to the first habit's creation; no future days. Logging for a
  past day counts at noon that day; a time habit takes minutes there, not a timer.
- `log_habit` takes `date`.

**Habit stats** (`/habits/stats`)
- Each habit has units: a due day of a day habit, or a week of a weekly habit (counted on its
  Sunday). A unit's `done` is 0–1, so partial progress counts partly. Completion over a period is
  Σdone / Σdue, which does not depend on how many habits there are.
- Rollups written once a day is over (`habits.finalized`, `worker/services/habitStats.ts`):
  `habit.due`, `habit.done` (dimension: habit) and `habits.attainment` (the day's mean, %). Finished
  days keep their numbers when a habit changes later; a write to a finished day rewrites it.
- The screen: habits done per day (bars), then per habit its completion, current and best streak,
  and a calendar (day habits) or a square per week (weekly habits). Today and this week count only
  once fully done. The Overview and the day view have a habits row.
- Pure logic: `shared/habits/attainment.ts`.

**Rest timer**
- Each exercise has a rest after each set (`exercise.rest_sec`, null = a default by kind of exercise)
  and a one-sided flag (`exercise.unilateral`). One logged set covers both sides, so the timer starts
  when the set is logged; one-sided exercises rest less, because each side rested while the other
  worked. A warm-up rests half (at least 30 s).

  | Rest | Library exercises |
  |---|---|
  | 180 s | heavy barbell compounds (bench, squats, deadlifts, overhead press, barbell row, close-grip bench) |
  | 120 s | other compounds (dumbbell and machine presses, dip, pull-up, pulldown, cable row, leg press, hip thrust) |
  | 90 s | one-sided compounds (Bulgarian split squat, one-arm row) and isolation (fly, leg extension and curl, curls, triceps) |
  | 60 s | lateral raise, rear delt fly, face pull, core, calves |
  | 45 s | default for one-sided isolation |

- No new state: the client stores the rest on the set it logs (`workout_set.rest_sec`; 0 when the
  timer is off in workout settings). The rest ends at `performedAt + rest_sec` while that set is the
  last of the active workout. ±15 s and Skip are set updates through the outbox.
- It runs beside a focus or habit timer. The exercise screen and the workouts screen show it; at zero
  the app chimes, and a "Rest over" push is sent (Settings → Notifications, on). The cron runs once a
  minute, so the push is sent from 30 s before the end (at most about 30 s off).
- Variant `workouts.rest`: a bar above the logger, or a large countdown in its place.

**MCP**

| MCP tool | Change |
|---|---|
| `log_focus_session` | tier adds `call` |
| `log_unfocus` | `kind`: unfocus, relax or nap |
| `start_focus` | kinds call, relax, nap |
| `get_focus_state` | minutes per kind; `week`: the goal and this week's progress |
| `get/set_focus_settings` | `drain.call`, `boost`, `goal` |
| `create_habit` / `update_habit` / `list_habits` | `period`, `weekMeasure`, `weekTarget` |
| `get_habits_day` | weekly progress |
| `log_habit` | `date` for a past day |
| `get_habit_stats(from, to)` | new: completion and streaks per habit |
| `list_exercises` / `create_exercise` / `update_exercise` | `restSec`, `unilateral` |
| `get/set_workout_settings` | `restTimer` |

**Variants to pick on the phone:** `workouts.rest` (bar or large countdown).

**Design variants chosen (2026-11-29):** `habits.day` **pager** (‹ day ›). `focus.goal`: the bar
over dots, then rebuilt as the top element of the focus screen (iteration 15).

## Iteration 13: Weekly score ✅

A score that pushes toward following all the plans at once. It restarts each Monday: points from 0
to 1000 and a level from 1 to 5 for the week, and a history of points per week.

**Blocks** (`shared/score/model.ts`; a new feature adds one)

| Block | Measures | Score |
|---|---|---|
| Calories | each finished day's kcal against that day's target | 1 up to 5 % over (under is fine), then down to 0 at 25 % over |
| Protein | each finished day's protein against the target | 1 from 95 % (more is fine), down to 0 at 50 % |
| Water | each finished day's intake against the target | same as protein |
| Sets | Σ min(done, target) over the muscle groups against Σ target | 1 from 95 %, down to 0 at none |
| Deep focus | this week's progress against the weekly goal (iteration 12) | done / goal; off without a goal |
| Habits | the mean of each habit's attainment (units, iteration 12) | does not depend on how many habits there are; off without habits |

- Day blocks average the finished days. A finished day with nothing logged counts as 0 (setting).
  Today counts only once it already scores 1, and calories only once the day is over, so an
  unfinished day never lowers the score.
- Week blocks score progress so far against the whole week's target, so they climb during the week.
- Days without meals or water still have a target: the nutrition target of their day type (rest
  unless there was a workout or an override) and the water target.
- Points = 1000 × the weighted mean of the blocks that apply. Levels start at 500 / 700 / 850 / 950.

**Settings** (`/score/settings`, `user_setting` key `score`): a weight 0–3 per block (0 turns it
off), how far over the kcal target still counts and where it reaches 0, the protein and water floor,
whether a day with nothing logged counts as 0, and the level thresholds. New settings apply from the
running week.

**Screens**
- Home tile "Week": points so far and the level over a 0–1000 bar (variant `score.tile`
  **number**, chosen 2026-11-29, over one thin bar per block).
- `/score`: the week (paged back with ‹ ›), its points and level, and per block its share of the
  points and what it measured (`4/6 days`, `34/90`, `2/4`, `75%`); then a bar per week for the last
  12 weeks (tap twice to open a week).

**MCP**

| MCP tool | Service function |
|---|---|
| `get_week_score(week?)` | `getWeekScore` |
| `list_week_scores(from, to)` | `listWeekScores` |
| `get_score_settings` / `set_score_settings` | `getScoreSettings` / `setScoreSettings` |

`score.points` and `score.block` (dimension: block) are also metrics for `get_metrics`.

**Implementation notes**
- The running week is computed on every read from the rollups (one query for the week's metrics,
  plus day-type overrides, habits and settings), so it needs no table.
- Finished weeks are written to `metric_daily` on their Monday (`score.points`, `score.block` 0–100),
  at most 4 weeks back at once (`score.finalized`).
- Every rollup write records the earliest day it touched in `user_setting` key `score.dirty`, in the
  same batch (no extra round trip). The next score read writes the finished weeks from there again,
  so a meal or habit logged later for a past week updates that week's points.
- `get_metrics` now names habit dimensions, and its name lookups filter by user.

## Iteration 14: WHOOP ✅

Each person connects their own WHOOP and syncs on demand with a button on the home screen. WHOOP
fills in what was set by hand: the real wake and bed time, and how well the user recovered.

**What WHOOP's API offers** (v2)
- Sleep: start and end, nap or not, stages (light, deep, REM, awake), performance, efficiency and
  consistency %, respiratory rate, sleep need and debt.
- Recovery: recovery %, HRV (RMSSD), resting heart rate, SpO₂, skin temperature.
- Cycle (a physiological day): strain, energy, average and max heart rate.
- Workouts and activities: sport, strain, average and max heart rate, time per heart-rate zone.
- Not available: continuous heart rate during the day, and the Stress Monitor. iOS Safari has no Web
  Bluetooth, so the strap's live heart rate cannot be read either.

**Built**
- **Connect** in Settings → WHOOP (connect, disconnect, last sync). Setup: cloudflare-setup.md Part
  C. Without the WHOOP secrets the section is hidden and nothing changes.
- **Privacy policy** at `/privacy` (a static page, `public/privacy.html`), which WHOOP asks for when
  creating an app. It is written for any self-hosted deployment and needs an Access bypass to be
  public.
- **Sync** with the round-arrows button in the home header (only when connected). It reads from the
  last sync minus 2 days (the first sync: 3 days). No cron or webhooks yet.
- **Real nights.** Each morning's wake time and the bedtime before it go on that day's sleep entry.
  The day schedule (`DaySchedule.days`) uses them instead of the default wake and sleep time, so water
  and focus energy follow the real night. Without WHOOP, the wake time can be set by hand under the
  sleep picker.
- **Start energy from recovery.** The sleep quality follows recovery bands: below 60 % bad, 60–84 %
  ok, 85 % and up good. The day's start and ceiling are interpolated by recovery: as after bad sleep
  at 30 % or less, ok at 60 %, good from 85 % (focus settings `recovery`). A tap on good / ok / bad
  (or Claude's `set_sleep_quality`) overrides it for that day.
- **Naps.** A WHOOP nap becomes a nap session (it restores energy like one), unless a session logged
  in the app overlaps it; then its stages are attached to that session.
- **Relaxation.** A WHOOP activity (e.g. Meditation, started with a relax session) that overlaps a
  rest session adds its average and max heart rate and the morning's resting heart rate to it. The
  session shows "57 bpm (resting 52)". `focus.relax_hr_delta` (average minus resting, lower is calmer)
  is charted in focus stats, so sessions can be compared over time.
- **Metrics:** `whoop.recovery`, `whoop.hrv_ms`, `whoop.rhr`, `whoop.sleep_min`,
  `whoop.sleep_performance`, `whoop.strain`. Focus stats show recovery, HRV and sleep once there is
  data; the Overview shows recovery.

**MCP**

| MCP tool | Service function |
|---|---|
| `sync_whoop` | `syncWhoop` |
| `get_whoop(date \| from–to)` | `listWhoop` + `whoopStatus` |
| `set_sleep_quality` | now also `wakeTime` |
| `get/set_focus_settings` | `recovery` anchors |

**Ideas for later**
- Sleep debt (`sleep_needed`) lowers the day's ceiling; a short night costs energy even with good
  recovery.
- Day strain or a workout's heart-rate zones add a physical drain to focus energy.
- An HRV trend well below the user's baseline warns of a low-energy day before it starts.
- WHOOP workouts suggest the day type (and nutrition targets) when no workout was logged.
- Automatic sync: a cron each morning plus WHOOP webhooks (the push cron already runs every minute).
- WHOOP's key numbers (recovery, sleep) on the home screen.

**Implementation notes:** see architecture.md section 7. Migration 0007 adds the `whoop_*` tables.
The pure parts (nights, recovery bands, matching naps and activities to sessions) are in
`shared/whoop/map.ts` with tests; the token encryption has a round-trip test. The sync was tested
end to end against a local fake WHOOP server: connect, the callback (a replayed state is refused),
sync, a second sync (no duplicates) and disconnect.

## Iteration 15: Design picks, habit identity and a clearer habits screen ✅

The maintainer picked variants on the phone (recorded in each iteration above; the other variants and
their code are gone). The habits screen was noisy: every row had a week of dots, a bar and a status,
and habits looked alike. It now shows only what each habit needs that day.

**Habit identity**
- Each habit has a color from a muted palette of eight (`habit.color`: blue, teal, olive, ochre,
  brown, brick, rose, slate; light and dark values in `src/styles.css`) and an icon from a small
  line set (`habit.icon`, 18 icons), or the first letter of its name.
- A new habit gets the first color the others don't use (in the app and through MCP). Migration
  0008 gives existing habits distinct colors in list order.
- Settings → habit: color swatches and an icon grid under "Look"; the list shows each habit's mark.

**Habits screen**
- The day pager on top; then three groups (`placeOf` in `shared/habits/logic.ts`):
  - **today** (no heading): day habits planned that day, and weekly goals that can't wait (a days
    goal whose needed days equal the days left; a weekly total on Sunday until reached);
  - **This week**: weekly goals still open that the day can move;
  - **Done**: done that day.
- Habits with nothing to do that day (not planned, or the week's goal already met) fold under
  "Not today · n".
- No week dots. A day habit shows its progress (`4/10 min`); a weekly goal what it still needs
  (`1 more day · 4 days left`, `45 min more · today`) or a segmented bar, one segment per day.
- The habit sheet starts or stops a time habit's timer and checks a check habit, besides adding an
  amount and deleting entries.
- Variants to pick on the phone:
  - `habits.list`: **rows** (the habit's mark in its color, solid with a check once done), **cards**
    (two columns of tiles in the habit's color; a tap checks a check habit, else opens it), or
    **stripe** (a color stripe and a fill behind the row as far as it got);
  - `habits.week`: **need** (what the goal still needs, in words) or **bar** (segments per day).

**Focus goal**
- The weekly deep focus goal is the top of the focus screen, above sleep and energy, with what is
  left and the days left (`2 to go · 4 days left`). Sessions show as bar segments.
- Variant `focus.goal`: **hero** (a large count over a thick bar) or **strip** (one line over an
  edge-to-edge bar).

**MCP:** `create_habit` / `update_habit` / `list_habits` carry `color` and `icon`.
`get_habits_day` counts a weekly total as due on the week's last day until it is reached.

## Iteration 16: Screen review: options for color, focus, week, stats, day and workouts ✅

A review of the other screens in the spirit of iteration 15: lead with what matters now, fold what
doesn't, tell things apart by color. Every change is a new variant next to the screen as it was
(the first option, still the default), for the maintainer to compare on the phone.

| Variant | Options | What the new option changes |
|---|---|---|
| `theme.color` | **mono**, **color** | Each feature has a color (workouts blue, nutrition ochre, water teal, focus rose, habits olive; the week stays ink). Its screens, Overview row and charts take it (`--accent` per screen, `src/ui/tone.ts`). Warnings stay orange, done stays green. |
| `theme.home` | **mono**, **color** | The same for the home screen's tiles (name and bar), chosen apart from `theme.color` so home can stay mono while the feature screens take color. |
| `focus.layout` | **stack**, **timeline** | The night folds into one line (`Sleep good · woke 06:40 · recovery 72`) that opens its controls; energy as a curve since waking with the day's sessions under it in their kinds' colors (drains warm, rest cool); minutes only for the kinds that happened; a color mark per session. |
| `score.layout` | **list**, **gains**, **tiles** | `gains`: the points on one bar split by block in their colors, with the level marks and "430 to level 2"; blocks ordered by the points they can still add. `tiles`: one tile per block. |
| `stats.section` | **tall**, **compact** | Every stats screen: 60px charts, no chart for fewer than 3 data points. Focus stats: the time below each threshold in one row; time by kind on one colored bar with the moderate tags in one line. |
| `habits.stats` | **calendars**, **matrix** | Calendars now take each habit's color. `matrix`: one row per habit (mark, %, streak/best) with a cell per day (per week or month in longer periods); a weekly habit's cell spans its week. |
| `day.layout` | **list**, **summary** | Only the features with data, each with a stripe in its color and bars against the targets; the rest named in one line. |
| `workouts.budget` | **grid**, **plan** | Groups by what today asks (today's sets, later this week, done) like habits; orange only on a group at risk, no outlines. |

Still open from before: `workouts.today`, `workouts.rest`, `stats.progress`, `overview.layout`,
`habits.list`, `habits.week`, `focus.goal`. Added later: `settings.claude` (iteration 6) and the
nutrition variants of iteration 17.

Implementation notes: feature and focus-kind colors are tokens in `src/styles.css` (`--f-*`, `--k-*`)
built from the habit palette. Charts draw in the accent (ink in mono, so the mono look is unchanged).
The habit stats DTO carries each habit's color and icon.

## Iteration 17: Nutrients, supplements and switchable targets ✅

- **Nutrients:** besides kcal, protein, fat and carbs, meals carry fiber (g), iron, calcium, zinc (mg),
  vitamin D, vitamin B12 and folate (µg). Decimals are fine; an amount that is not known stays blank,
  which is not the same as 0.
- **Targets** (all editable, each with its own switch):
  - per day type: kcal, protein, fat (65 g), carbs (280 g workout, 230 g rest);
  - every day: fiber 25 g, iron 18 mg, calcium 1000 mg, vitamin D 15 µg, vitamin B12 2.4 µg, folate
    400 µg, zinc 8 mg.
  - All are on by default. Off keeps the value and the tracking, but the target applies nowhere: no
    bar or "left", and the weekly score leaves out calories or protein. Fiber, vitamins and minerals
    without a target are hidden from the day screen; stats and meals still show them.
  - Like before, a change applies from today; past days keep the targets that applied.
- **Fat and carbs** have no "good" side: no warning over the target, no check on reaching it.
- **Supplements:** the user keeps a list (name, and what one dose contains of anything tracked;
  vitamin D also takes IU) and takes one with one tap on the nutrition screen, also for a past day.
  Its contents count in the day's totals. Doses keep the contents they were logged with.
- **Day screen:** totals against targets, without averages: those are on the stats screen. "≥" marks a
  total with meals whose amount is unknown. A meal opens to all its amounts.
- **Stats:** daily averages of every nutrient against its target.
- **MCP:** `log_meal` / `update_meal` take the new amounts; `get_day_summary` returns all totals,
  targets, `unknownMeals`, `average7` (the 7 days ending that day, without today while it runs, over
  days with a known amount) and the supplements taken; `set_nutrition_targets` takes
  `workout`, `rest`, `daily` and `enabled`. New: `list_supplements`, `create_supplement`,
  `update_supplement`, `archive_supplement`, `log_supplement` (from the list, or a one-off),
  `delete_supplement_entry`.

**Variants to pick on the phone:**

| Variant | Options | |
|---|---|---|
| `nutrition.supplements` | **checklist**, **buttons**, **dock** | A row each with a check; a grid of buttons; a strip above the day pager, in thumb reach. |
| `nutrition.nutrients` | **bars**, **table**, **tiles** | Rows with bars; a dense table; two columns. |
| `nutrition.targets` | **list**, **inline** | One line per target that opens its steppers; all steppers on the screen. |

**Implementation notes**
- A form with typed fields gets its own screen, not a bottom sheet: with the on-screen keyboard open,
  iOS shifts the page under a sheet, which looks jumpy however the sheet is placed. Supplements
  (`/nutrition/supplements/$id`) and habits (`/habits/edit/$id`) have no save button: `useAutosave`
  saves shortly after a change and on leaving, and only while the form is valid. Picked over a page
  saved from the header and a screen with the app's own number pad.
- Sheets are for quick picks and steppers. For the few fields they have, `Sheet` keeps its content
  above the keyboard (`useKeyboardArea`), and a tap outside hides the keyboard before it closes the
  sheet.
- `shared/nutrition/nutrients.ts` defines every nutrient (label, unit, limits). A new one is an entry
  there, its amount in the zod schemas, a default target and two metrics.
- Taking a supplement is an entry of the `supplement` tracker; the `meal` tracker includes it in the
  day's rollup. A day with only supplements has no kcal row, so it does not score as a day under target.
- No row in `metric_daily` for an amount nobody knew that day, and none for a target that is off.

## Backlog

- Workout program modes: upper/lower split, focus on chosen groups.
- Body weight tracking (useful for protein targets and progress).
- Passkey login.
- Custom domain (later; reconnect Claude and reinstall the PWA when switching).
- Data export (CSV/JSON).

---

## Decisions log

| Date | Decision |
|---|---|
| 2026-11-19 | Hosting on Cloudflare (Workers + D1), free `workers.dev` address, automatic deploys from GitHub. |
| 2026-11-19 | Units kg/ml, week starts Monday. Water cap 500 ml. |
| 2026-11-19 | 8 muscle groups split into major (12 sets/week) and minor (9 sets/week), configurable. Secondary muscles count with fractional contributions per exercise. |
| 2026-11-19 | Warm-up and working sets are separate; only working sets count toward targets. |
| 2026-11-19 | Day type switches to "workout" automatically when a workout is logged. |
| 2026-11-19 | Drinking above pending gives a small, capped credit. |
| 2026-11-19 | Focus energy is priority 4, before stats. |
| 2026-11-19 | Shared tracking, level and metrics engines instead of per-feature logic. |
| 2026-11-19 | Auth: Cloudflare Access with email-code login; Better Auth only as fallback. |
| 2026-11-19 | Access confirmed on the iPhone PWA and `workers.dev`; Better Auth dropped. Setup uses Zero Trust self-hosted applications, not the Worker's one-click Access dialog. |
| 2026-11-19 | Claude login: `/authorize` stays behind Access and shows a consent page, instead of Access for SaaS as an upstream OIDC provider (no second Access app, no secrets). Claude stays connected while used (30-day idle refresh). Production starts with no data. |
| 2026-11-19 | Minor groups: biceps, triceps, core. |
| 2026-11-19 | Day schedule defaults 07:00–23:00, later replaced by WHOOP sleep data. |
| 2026-11-19 | Sleep quality: good / ok / bad. Focus sessions: live timer and logging afterwards. |
| 2026-11-19 | Focus drain has three tiers: baseline 3/h, moderate focus 6/h (podcasts, films, reading), deep focus 12/h. |
| 2026-11-19 | Open source from the start; no personal information in the repository or git history. |
| 2026-11-19 | App name "Tracker". Light and dark themes follow the system. |
| 2026-11-19 | Workout MCP tools are built as service functions in iteration 2 and exposed when the MCP server lands in iteration 3. |
| 2026-11-19 | No automatic weight progression; the logger prefills last session's values. |
| 2026-11-19 | Muscle groups are fixed keys; categories and targets are user settings. The seed exercise library is copied per user, so every exercise is editable. |
| 2026-11-19 | A new user row is created on first login with a valid Access token; the Access allowlist is the only gate. |
| 2026-11-19 | Design: home tiles, two-column budget grid, stepper set entry. |
| 2026-11-19 | Build nutrition, water and focus locally first; deploy, Access login and Claude OAuth move to iteration 6. The MCP server is built in iteration 3 and used locally until then. |
| 2026-11-19 | Meals are logged only through Claude (MCP); the app shows them read-only. The app keeps the day-type toggle and a targets screen. Meal photos are never stored. |
| 2026-11-19 | Tracking engine: system trackers are defined in code, all entries share one `entry` table; no `tracker` table and no generic entry MCP tools until user-defined trackers exist. |
| 2026-11-19 | Nutrition targets are per day type (kcal and protein for workout and rest days). Protein above target counts as reached; only kcal above target is a warning. |
| 2026-11-19 | Design: nutrition summary with big side-by-side numbers; home nutrition tile with kcal and protein as two equal numbers. |
| 2026-11-19 | Water is logged in the app (home tile one-tap button, two configurable quick amounts plus a custom amount) and by Claude. |
| 2026-11-19 | Water is one level from −credit cap to +cap and carries over between days. Urgency counts awake time since the last wake. Time at the cap is a metric written for closed days. |
| 2026-11-19 | Design: water screen led by today's total; home water tile led by what is due now. |
| 2026-11-19 | Level engine: pure simulation run on every read, in the Worker and the PWA; no tables. Session-dependent drift waits for focus energy. |
| 2026-11-19 | Focus: one timer at a time (starting one stops the running one); the home tile starts or stops deep focus; until sleep is set, "ok" is assumed. |
| 2026-11-19 | Level engine extended with spans and affine rates (response curves); a daily ceiling is the per-day model's max. Closed-day rollups are finalised by one shared mechanism for water and focus. |
| 2026-11-19 | Design: focus screen with energy, forecast and a threshold bar (no curve); home focus tile with energy and a bar. |
| 2026-11-19 | Focus minutes added afterwards have no time of day and apply at once when added (no overlaps). One Start button opens a sheet to pick the kind, instead of a start button per kind. |
| 2026-11-19 | Focus energy restarts each day at wake; no carry-over. Rate precedence: unfocus, deep, moderate, baseline. Setting sleep before the wake time starts the day early. |
| 2026-11-19 | Offline: an own outbox in IndexedDB instead of TanStack's paused mutations. Those pause only when the browser reports offline (iOS often reports online with no usable signal), are lost when a deploy clears the cache, and need every mutation registered globally. |
| 2026-11-19 | Calves added as a minor muscle group. Library exercises added in later releases reach existing users: the exercise list inserts seed exercises whose key the user has none of. Each muscle group's category has its own default, so stored settings stay valid when a group is added. |
| 2026-11-19 | Stats: hand-written SVG charts (no library); calendar periods paged back and forward; one aggregated query per stats request; strength progress as the trend of the best e1RM per session. |
| 2026-11-20 | Weekly set targets are set per muscle group instead of per major/minor category (calves need far fewer sets than any category). Settings stored per category convert to per-group targets with the same numbers; calves start at 3. |
| 2026-11-20 | A focus session's energy shows the total change while it ran (baseline drain included), not the extra over resting, so it matches the bar. |
| 2026-11-20 | Habits are user-defined items of one system tracker (a `habit` table for definitions). A time habit's progress is stored as focus sessions with the habit's id (kind `other` when it doesn't count as focus), so energy, the one running timer and the countdown are shared. The starter habit, a daily 10-minute meditation, counts as moderate focus. |
| 2026-11-20 | Push notifications are planned on the server: replanned after every write into `notify_due`, sent by a one-minute cron. iOS web apps cannot schedule local notifications or show a live timer, so a countdown's end is a push. |
| 2026-11-29 | Goals and timers (iteration 12) before the weekly score (13) and WHOOP (14); WHOOP moved from 9 to 14. |
| 2026-11-29 | Focus kinds call (drains 18/h), relax (2× restore) and nap (3× restore). The first 15 minutes of a deep session are preparation: shorter sessions don't count toward the weekly goal, longer ones count their minutes past 15. |
| 2026-11-29 | Habits can be weekly goals (days done, or a weekly total). Habit attainment is counted in units (due days, or weeks) with partial credit, finalised once the day is over. |
| 2026-11-29 | Rest timer from the set itself (rest stored on the set), not a separate timer; one logged set covers both sides of a one-sided exercise. Rest pushes go out from 30 s early because the cron runs once a minute. |
| 2026-11-29 | Weekly score: six blocks (calories, protein, water, sets, deep focus, habits) scored 0–1 and weighted into 0–1000 points and levels 1–5; finished days only for day blocks, progress so far for week blocks. Finished weeks are stored on their Monday and rescored when their data changes. |
| 2026-11-29 | WHOOP syncs on demand (a home button, or Claude), not by cron or webhooks yet. WHOOP sets the real wake and bed time per day (the day schedule gets per-date overrides) and, through recovery, the day's start energy; a manual sleep tap overrides recovery. Tokens are encrypted in D1 with a secret key. |
| 2026-11-29 | Recovery bands for sleep quality: below 60 % bad, 60–84 % ok, 85 % and up good (instead of WHOOP's 33 / 66 colours). |
| 2026-11-29 | Design picks: sync state icon, home Overview icon, stats period on top, habits tile count, habits day pager, score tile number. Habits get a color and an icon; the habits screen groups habits into today / this week / done and hides the rest. |
| 2026-11-29 | Screen review options (iteration 16): feature colors, focus timeline, week gains/tiles, compact stats, habit matrix, day summary, workouts plan; the original screens stay as the default options. |
| 2026-12-29 | Every nutrition target can be switched off; new targets start on. Unknown amounts stay blank, and totals that miss some are marked "≥". Supplements are logged in the app with one tap (meals still only through Claude). |
| 2026-12-29 | Supplements and habits are added and edited on their own screens, saved as they are filled in. The bottom sheet was unstable with the iOS keyboard open. |
| 2026-12-29 | No 7-day average on the nutrition day screen: it cluttered the screen. Averages are on the stats screen; Claude still gets `average7`. |
