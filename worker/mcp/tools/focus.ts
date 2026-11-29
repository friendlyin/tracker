import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { entryEffects } from "../../../shared/focus/model";
import {
  drainKinds,
  logFocusInput,
  restoreKinds,
  setSleepInput,
  startFocusInput,
  stopFocusInput,
  updateFocusInput,
} from "../../../shared/focus/schemas";
import { focusSettingsPatchSchema } from "../../../shared/focus/settings";
import { localDateSchema } from "../../../shared/nutrition/schemas";
import { parseTime } from "../../services/entries";
import * as svc from "../../services/focus";
import type { DayUser } from "../../services/levels";
import { type McpCtx, today, tool } from "../util";

export function registerFocusTools(server: McpServer, ctx: McpCtx) {
  const { db, userId } = ctx;
  const u: DayUser = { id: userId, tz: ctx.tz, schedule: ctx.schedule };
  const state = async () => svc.stateSummary(await svc.getFocusState(db, u));
  const { id, tag, minutes } = logFocusInput.shape;

  tool(server, ctx, "get_focus_state", {
    description:
      "Focus energy now (0–100): energy, the day's ceiling and sleep quality (null = not set, the default is assumed), state (ok / suggest / recommend / urgent: time for unfocus), the running timer, next (the next state change if the current activity continues), today's minutes per kind (deep, moderate, call, unfocus, relax, nap), and week: the weekly deep focus goal (null = none) with this week's sessions of 15+ min and their minutes past the first 15 (preparation).",
    input: z.object({}),
    readOnly: true,
    run: state,
  });

  tool(server, ctx, "log_focus_session", {
    description:
      "Add minutes of focus done earlier. tier deep = focused work or study; moderate = podcasts, films/series, reading (give a tag); call = calls and meetings (drain fastest). There is no time of day: the minutes apply to today's energy now. Pass a random UUID as id to make retries safe. Returns the entry and the focus state.",
    input: z.object({ tier: z.enum(drainKinds), minutes, tag, id }),
    run: async ({ tier, ...rest }) => ({
      entry: await svc.logFocus(db, u, { kind: tier, ...rest }, "mcp"),
      state: await state(),
    }),
  });

  tool(server, ctx, "log_unfocus", {
    description:
      "Add minutes of rest done earlier. kind unfocus (default) = a break without screens or input (walk, nature); relax = deep relaxation (NSDR, yoga nidra, meditation), restores faster; nap = a power nap, restores fastest. There is no time of day: the restore applies now, more when more energy is left. Returns the entry and the focus state.",
    input: z.object({ kind: z.enum(restoreKinds).default("unfocus"), minutes, id }),
    run: async (input) => ({
      entry: await svc.logFocus(db, u, input, "mcp"),
      state: await state(),
    }),
  });

  tool(server, ctx, "start_focus", {
    description:
      "Start a timer: kind deep, moderate (with a tag), call (calls, meetings), unfocus, relax (deep relaxation) or nap (power nap). minutes makes it count down: the app signals at zero (a push notification if enabled) but the timer keeps running until stopped. Only one timer runs at a time; starting one stops the running one. time is the start (default now).",
    input: startFocusInput,
    run: async (input) => ({
      entry: await svc.startFocus(db, u, input, "mcp"),
      state: await state(),
    }),
  });

  tool(server, ctx, "stop_focus", {
    description: "Stop the running timer, at time (default now). Returns what was stopped.",
    input: stopFocusInput,
    run: async ({ time, id }) => ({
      stopped: await svc.stopFocus(db, u, parseTime(time), id),
      state: await state(),
    }),
  });

  tool(server, ctx, "set_sleep_quality", {
    description:
      "Set how the user slept: good, ok or bad, for date (default today). It sets the day's start energy and ceiling.",
    input: setSleepInput,
    run: async (input) => ({
      sleep: await svc.setSleep(db, u, input, "mcp"),
      state: await state(),
    }),
  });

  tool(server, ctx, "list_focus", {
    description:
      "Focus sessions (deep, moderate, call, unfocus, relax, nap) and sleep quality: timers have startedAt and endedAt (null while running); minutes added afterwards have minutes, and startedAt is when they were added. Entries of the current focus day also have energy: how much the session moved focus energy (negative = drained). For one local date (default today) or a date range (from/to, YYYY-MM-DD).",
    input: z.object({
      date: localDateSchema.optional(),
      from: localDateSchema.optional(),
      to: localDateSchema.optional(),
    }),
    readOnly: true,
    run: async ({ date, from, to }) => {
      const d = date ?? today(ctx);
      const [list, inputs] = await Promise.all([
        svc.listFocus(db, userId, { from: from ?? d, to: to ?? from ?? d }),
        svc.getFocusInputs(db, u),
      ]);
      const fx = entryEffects(inputs, Date.now());
      return {
        ...list,
        entries: list.entries.map((e) => {
          const energy = fx.get(e.id);
          return energy === undefined ? e : { ...e, energy: Math.round(energy) };
        }),
      };
    },
  });

  tool(server, ctx, "update_focus_entry", {
    description:
      "Fix a session: minutes sets its length (and stops a running timer), tag null removes the tag, targetMin changes a running timer's countdown (null: count up).",
    input: updateFocusInput.extend({ id: z.uuid() }),
    run: async ({ id, ...patch }) => ({
      entry: await svc.updateFocus(db, u, id, patch),
      state: await state(),
    }),
  });

  tool(server, ctx, "delete_focus_entry", {
    description: "Delete a focus session. Returns the focus state after deleting.",
    input: z.object({ id: z.uuid() }),
    destructive: true,
    run: async ({ id }) => ({
      deleted: (await svc.deleteFocus(db, u, id)) !== null,
      state: await state(),
    }),
  });

  tool(server, ctx, "get_focus_settings", {
    description:
      "Focus settings: start energy and ceiling per sleep quality, the default sleep, drain per hour (baseline, moderate, deep, call), unfocus restore (restorePerMin × (restoreFloor + (1 − restoreFloor) × energy/100) per minute), boost (how many times faster relax and nap restore than unfocus), the weekly deep focus goal ({unit sessions | minutes, target} or null), the state thresholds and the moderate tags.",
    input: z.object({}),
    readOnly: true,
    run: () => svc.getFocusSettings(db, userId),
  });

  tool(server, ctx, "set_focus_settings", {
    description:
      "Change focus settings; only the given values change (nested groups merge field by field). Thresholds must keep urgent ≤ recommend ≤ suggest. remind switches the push reminder at each threshold. goal sets the weekly deep focus goal (null removes it): deep sessions of 15+ min count, and minutes count past each session's first 15.",
    input: focusSettingsPatchSchema,
    run: (patch) => svc.setFocusSettings(db, userId, patch),
  });
}
