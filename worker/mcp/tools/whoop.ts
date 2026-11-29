import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { localDateSchema } from "../../../shared/nutrition/schemas";
import { checkRange } from "../../services/entries";
import { InvalidError } from "../../services/errors";
import { listWhoop, syncWhoop, whoopStatus } from "../../services/whoop";
import { type McpCtx, today, tool } from "../util";

export function registerWhoopTools(server: McpServer, ctx: McpCtx) {
  const { db, userId } = ctx;
  const u = { id: userId, tz: ctx.tz, schedule: ctx.schedule };

  tool(server, ctx, "get_whoop", {
    description:
      "WHOOP data synced into the app, for one local date (default today) or a range (from/to): sleeps (start, end, nap, sleep performance and efficiency %, minutes asleep), recoveries (recovery %, resting heart rate, HRV in ms), cycles (day strain) and workouts/activities (sport, strain, average and max heart rate). Also whether WHOOP is connected and when it last synced. Trends: get_metrics with whoop.* ids.",
    input: z.object({
      date: localDateSchema.optional(),
      from: localDateSchema.optional(),
      to: localDateSchema.optional(),
    }),
    readOnly: true,
    run: async ({ date, from, to }) => {
      const d = date ?? today(ctx);
      const f = from ?? d;
      const t = to ?? from ?? d;
      checkRange(f, t);
      return {
        status: await whoopStatus(db, ctx.whoop ?? null, userId),
        ...(await listWhoop(db, userId, f, t)),
      };
    },
  });

  tool(server, ctx, "sync_whoop", {
    description:
      "Pull new data from WHOOP now (the app syncs only on demand). It updates each night's wake and bed time, recovery (the day's start energy unless the sleep quality was set by hand), naps and activities during rest sessions.",
    input: z.object({}),
    run: async () => {
      if (!ctx.whoop) throw new InvalidError("WHOOP is not set up on this deployment");
      return syncWhoop(db, ctx.whoop, u);
    },
  });
}
