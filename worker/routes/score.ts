import { zValidator } from "@hono/zod-validator";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { rangeQuery } from "../../shared/metrics/schemas";
import { localDateSchema } from "../../shared/nutrition/schemas";
import { scoreSettingsPatchSchema } from "../../shared/score/settings";
import type { AppEnv } from "../auth";
import { checkRange } from "../services/entries";
import { dayUser } from "../services/levels";
import * as svc from "../services/score";

const who = (c: Context<AppEnv>) => dayUser(c.var.user, c.var.tz);

export const scoreRoutes = new Hono<AppEnv>()
  .get(
    "/score/week",
    zValidator("query", z.object({ week: localDateSchema.optional() })),
    async (c) => c.json(await svc.getWeekScore(c.var.db, who(c), c.req.valid("query").week)),
  )
  .get("/score/weeks", zValidator("query", rangeQuery), async (c) => {
    const { from, to } = c.req.valid("query");
    checkRange(from, to);
    return c.json(await svc.listWeekScores(c.var.db, who(c), from, to));
  })
  .get("/score/settings", async (c) => c.json(await svc.getScoreSettings(c.var.db, c.var.user.id)))
  .patch("/score/settings", zValidator("json", scoreSettingsPatchSchema), async (c) =>
    c.json(await svc.setScoreSettings(c.var.db, c.var.user.id, c.req.valid("json"))),
  );
