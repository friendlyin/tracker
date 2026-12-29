import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { CfWorkerJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/cfworker";
import type { Db } from "../db";
import type { User } from "../db/schema";
import { dayUser } from "../services/levels";
import { refreshNotify } from "../services/notify";
import { type WhoopEnv, whoopConfig } from "../whoop/client";
import { registerFocusTools } from "./tools/focus";
import { registerHabitTools } from "./tools/habits";
import { registerNutritionTools } from "./tools/nutrition";
import { registerScoreTools } from "./tools/score";
import { registerStatsTools } from "./tools/stats";
import { registerWaterTools } from "./tools/water";
import { registerWhoopTools } from "./tools/whoop";
import { registerWorkoutTools } from "./tools/workouts";
import type { McpCtx } from "./util";

const INSTRUCTIONS = `Tracker is the user's personal health tracker: workouts, nutrition, water, focus energy and habits.
- Meals: estimate kcal, protein, fat, carbs, fiber, iron, calcium, vitamin D, vitamin B12, folate and zinc from the user's description or photo and call log_meal; leave out amounts you can't estimate. Never send or store photos; only the numbers go to the app. After logging, tell the user what is left for the day (kcal and protein, and anything else that stands out) from the returned day summary.
- Supplements: log_supplement when the user says they took one (list_supplements has the ones they keep); its nutrients count in the day's totals. create_supplement adds one to their list.
- Targets: kcal, protein, fat and carbs depend on the day type (workout or rest), the others are the same every day, and each can be switched off (null: don't comment on it). A day with a workout is a workout day unless the user overrides it with set_day_type.
- Times are local ISO 8601 with offset. "Today" is the user's local date.
- Water: log_water when the user says they drank something (ml). Pending water builds up while awake (slower at night) up to a cap and drinking pays it off; get_water_state tells what is due now.
- Focus energy (0–100) drains while awake, faster during deep and moderate focus and fastest on calls and meetings; unfocus breaks restore it, deep relaxation (NSDR) faster and a power nap fastest. Sleep quality sets the day's start and ceiling. Log sessions the user mentions (log_focus_session, log_unfocus) or run timers (start_focus / stop_focus); get_focus_state tells whether a break is due and how the weekly deep focus goal stands (deep sessions of 15+ min; the first 15 min are preparation).
- Habits: each is due on some weekdays, or is a weekly goal (N days, or a weekly total), with a target (check, minutes, count or amount). get_habits_day shows a day's progress; log_habit logs it (date for a past day the user forgot); get_habit_stats shows completion and streaks. A time habit's minutes are focus sessions of its focus kind, and start_habit_timer runs the one shared timer.
- Workouts: weekly volume counts working sets per muscle group; warm-ups never count. Each exercise has a rest after each set (the app counts it down when a set is logged).
- Weekly score: get_week_score shows this week's points (0–1000), level (1–5) and what each block (calories, protein, water, sets, deep focus, habits) still needs; it restarts each Monday. list_week_scores for past weeks.
- WHOOP (when connected): sync_whoop pulls new data on demand; get_whoop shows nights, recovery, strain and activities. WHOOP sets each day's real wake and bed time and, through recovery, the day's start energy; WHOOP naps become nap sessions, and a WHOOP activity during a relax session adds its heart rate.
- Stats and trends across features: list_metrics, then get_metrics for a date range (by day, week or month); get_progression for strength progress; get_day for one day across features.`;

/**
 * Stateless Streamable HTTP endpoint: a new server per request, bound to `user`. In production the
 * user comes from the OAuth token (worker/oauth.ts); locally from DEV_USER_EMAIL.
 */
export async function handleMcp(
  req: Request,
  db: Db,
  user: User,
  env: WhoopEnv = {},
): Promise<Response> {
  const ctx: McpCtx = {
    db,
    userId: user.id,
    tz: user.timezone,
    schedule: { wakeTime: user.wakeTime, sleepTime: user.sleepTime },
    afterWrite: () => refreshNotify(db, dayUser(user, user.timezone)),
    whoop: whoopConfig(env),
  };

  const server = new McpServer(
    { name: "tracker", version: "0.10.0" },
    // Ajv (the SDK default) compiles schemas with `new Function`, which Workers don't allow.
    { instructions: INSTRUCTIONS, jsonSchemaValidator: new CfWorkerJsonSchemaValidator() },
  );
  registerWorkoutTools(server, ctx);
  registerNutritionTools(server, ctx);
  registerWaterTools(server, ctx);
  registerFocusTools(server, ctx);
  registerStatsTools(server, ctx);
  registerHabitTools(server, ctx);
  registerScoreTools(server, ctx);
  registerWhoopTools(server, ctx);

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(req);
}
