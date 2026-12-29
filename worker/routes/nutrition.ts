import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import {
  createSupplementInput,
  dayTypeChoice,
  localDateSchema,
  logSupplementInput,
  updateSupplementInput,
} from "../../shared/nutrition/schemas";
import { nutritionSettingsPatchSchema } from "../../shared/nutrition/settings";
import { localDate } from "../../shared/time";
import type { AppEnv } from "../auth";
import * as svc from "../services/nutrition";
import * as supplements from "../services/supplements";

// The app only reads meals (Claude logs them through MCP). It can change the day type and targets,
// and keeps and logs supplements.

const idParam = zValidator("param", z.object({ id: z.uuid() }));

export const nutritionRoutes = new Hono<AppEnv>()
  .get(
    "/nutrition/day",
    zValidator("query", z.object({ date: localDateSchema.optional() })),
    async (c) => {
      const today = localDate(Date.now(), c.var.tz);
      const date = c.req.valid("query").date ?? today;
      return c.json(await svc.getDay(c.var.db, c.var.user.id, date, today));
    },
  )
  .put(
    "/nutrition/day/:date/type",
    zValidator("param", z.object({ date: localDateSchema })),
    zValidator("json", z.object({ type: dayTypeChoice })),
    async (c) =>
      c.json(
        await svc.setDayType(
          c.var.db,
          c.var.user.id,
          c.req.valid("param").date,
          c.req.valid("json").type,
        ),
      ),
  )
  .get("/nutrition/settings", async (c) =>
    c.json(await svc.getNutritionTargets(c.var.db, c.var.user.id)),
  )
  .patch("/nutrition/settings", zValidator("json", nutritionSettingsPatchSchema), async (c) =>
    c.json(await svc.setNutritionTargets(c.var.db, c.var.user.id, c.var.tz, c.req.valid("json"))),
  )
  .get("/supplements", async (c) =>
    c.json(await supplements.listSupplements(c.var.db, c.var.user.id)),
  )
  .post("/supplements", zValidator("json", createSupplementInput), async (c) =>
    c.json(await supplements.createSupplement(c.var.db, c.var.user.id, c.req.valid("json"))),
  )
  .patch("/supplements/:id", idParam, zValidator("json", updateSupplementInput), async (c) =>
    c.json(
      await supplements.updateSupplement(
        c.var.db,
        c.var.user.id,
        c.req.valid("param").id,
        c.req.valid("json"),
      ),
    ),
  )
  .delete("/supplements/:id", idParam, async (c) => {
    await supplements.archiveSupplement(c.var.db, c.var.user.id, c.req.valid("param").id);
    return c.body(null, 204);
  })
  .post("/supplements/entries", zValidator("json", logSupplementInput), async (c) =>
    c.json(
      await supplements.logSupplement(
        c.var.db,
        c.var.user.id,
        c.var.tz,
        c.req.valid("json"),
        "app",
      ),
    ),
  )
  .delete("/supplements/entries/:id", idParam, async (c) => {
    await supplements.deleteSupplementEntry(c.var.db, c.var.user.id, c.req.valid("param").id);
    return c.body(null, 204);
  });
