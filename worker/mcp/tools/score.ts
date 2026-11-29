import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { rangeQuery } from "../../../shared/metrics/schemas";
import { localDateSchema } from "../../../shared/nutrition/schemas";
import { scoreSettingsPatchSchema } from "../../../shared/score/settings";
import { checkRange } from "../../services/entries";
import * as svc from "../../services/score";
import { type McpCtx, tool } from "../util";

export function registerScoreTools(server: McpServer, ctx: McpCtx) {
  const { db, userId } = ctx;
  const u = { id: userId, tz: ctx.tz, schedule: ctx.schedule };

  tool(server, ctx, "get_week_score", {
    description:
      "The weekly score (it restarts each Monday): points 0–1000, level 1–5, and per block (kcal, protein, water, sets, focus, habits) its score 0–1 (null = does not apply: no goal or nothing to score yet), weight, and what it measured (done / target in unit). Calories, protein and water average the finished days (a day with nothing logged counts as 0; today counts once it is on target, calories only once it is over); sets, deep focus and habits are progress against the whole week. week: any date in the week (default this week).",
    input: z.object({ week: localDateSchema.optional() }),
    readOnly: true,
    run: ({ week }) => svc.getWeekScore(db, u, week),
  });

  tool(server, ctx, "list_week_scores", {
    description:
      "Points and level per week (Monday start) for a date range (from/to, YYYY-MM-DD); the running week is marked running.",
    input: rangeQuery,
    readOnly: true,
    run: ({ from, to }) => {
      checkRange(from, to);
      return svc.listWeekScores(db, u, from, to);
    },
  });

  tool(server, ctx, "get_score_settings", {
    description:
      "How the weekly score is balanced: weights 0–3 per block (0 = off), kcalTolerance (share over the kcal target still on target) and kcalZeroAt (share over that scores 0), floor (share of the protein / water target that scores 0; 95 % scores 1), unloggedZero (a finished day with nothing logged counts as 0) and levels (points where levels 2–5 start).",
    input: z.object({}),
    readOnly: true,
    run: () => svc.getScoreSettings(db, userId),
  });

  tool(server, ctx, "set_score_settings", {
    description:
      "Change how the weekly score is balanced; only the given values change. Applies from the running week; finished weeks keep their points.",
    input: scoreSettingsPatchSchema,
    run: (patch) => svc.setScoreSettings(db, userId, patch),
  });
}
