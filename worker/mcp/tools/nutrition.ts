import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  createSupplementInput,
  dayTypeChoice,
  localDateSchema,
  logMealInput,
  logSupplementInput,
  updateMealInput,
  updateSupplementInput,
} from "../../../shared/nutrition/schemas";
import { nutritionSettingsPatchSchema } from "../../../shared/nutrition/settings";
import * as svc from "../../services/nutrition";
import * as supplements from "../../services/supplements";
import { type McpCtx, today, tool } from "../util";

export function registerNutritionTools(server: McpServer, ctx: McpCtx) {
  const { db, userId, tz } = ctx;

  tool(server, ctx, "log_meal", {
    description:
      "Log a meal the user ate. Estimate the numbers from the user's description or photo and send only the numbers: never send or store the image. name, kcal and proteinG are required; add fatG, carbsG, fiberG, ironMg, calciumMg, vitaminDUg, vitaminB12Ug, folateUg and zincMg when you can estimate them (decimals are fine), and items for meals with several parts. Leave out an amount you don't know: 0 means the meal has none of it. time is ISO 8601 with offset; omit it for now. Pass a random UUID as id to make retries safe. Returns the meal and the day's running totals against the targets; tell the user what is left.",
    input: logMealInput,
    run: async (input) => {
      const meal = await svc.logMeal(db, userId, tz, input, "mcp");
      return { meal, day: await svc.getDayStatus(db, userId, meal.localDate) };
    },
  });

  tool(server, ctx, "update_meal", {
    description:
      "Correct a logged meal. Only the given fields change; null clears items, note or any amount but kcal and proteinG (back to unknown). Returns the meal and the day's totals.",
    input: updateMealInput.extend({ id: z.uuid() }),
    run: async ({ id, ...patch }) => {
      const meal = await svc.updateMeal(db, userId, tz, id, patch);
      return { meal, day: await svc.getDayStatus(db, userId, meal.localDate) };
    },
  });

  tool(server, ctx, "delete_meal", {
    description: "Delete a logged meal. Returns the day's totals after deleting.",
    input: z.object({ id: z.uuid() }),
    destructive: true,
    run: async ({ id }) => {
      const date = await svc.deleteMeal(db, userId, id);
      if (!date) return { deleted: false };
      return { deleted: true, day: await svc.getDayStatus(db, userId, date) };
    },
  });

  tool(server, ctx, "list_meals", {
    description:
      "Meals for one local date (default today) or a date range (from/to, YYYY-MM-DD), oldest first, with items.",
    input: z.object({
      date: localDateSchema.optional(),
      from: localDateSchema.optional(),
      to: localDateSchema.optional(),
    }),
    readOnly: true,
    run: async ({ date, from, to }) => {
      const d = date ?? today(ctx);
      return svc.listMeals(db, userId, { from: from ?? d, to: to ?? from ?? d });
    },
  });

  tool(server, ctx, "get_day_summary", {
    description:
      "One day's nutrition (default today): totals of kcal, protein, fat, carbs, fiber, iron, calcium, vitamin D, vitamin B12, folate and zinc from meals and supplements; the day type (workout/rest, auto or manual) and its targets; what is left; kcal over target; average7 (the daily average over the 7 days ending that day, without today while it runs); the meals and the supplements taken. A target that is null is switched off. unknownMeals counts the meals without an amount for a nutrient: that total is a minimum.",
    input: z.object({ date: localDateSchema.optional() }),
    readOnly: true,
    run: ({ date }) => svc.getDaySummary(db, userId, date ?? today(ctx), today(ctx)),
  });

  tool(server, ctx, "list_day_summaries", {
    description:
      "Daily nutrition totals (meals and supplements) and the targets that applied, for a date range (YYYY-MM-DD, at most 400 days). Days with nothing logged are left out; null means unknown that day, or a target that was off. Use it for trends and averages.",
    input: z.object({ from: localDateSchema, to: localDateSchema }),
    readOnly: true,
    run: ({ from, to }) => svc.listNutritionHistory(db, userId, from, to),
  });

  tool(server, ctx, "set_day_type", {
    description:
      "Set the day type that decides the targets: workout or rest. auto removes the override, so a day with a workout is a workout day. Default date is today. Returns the day's totals.",
    input: z.object({ date: localDateSchema.optional(), type: dayTypeChoice }),
    run: ({ date, type }) => svc.setDayType(db, userId, date ?? today(ctx), type),
  });

  tool(server, ctx, "get_nutrition_targets", {
    description:
      "Daily nutrition targets: kcal, protein, fat and carbs for workout days and rest days, fiber, vitamins and minerals for every day (daily), and which targets are switched on (enabled).",
    input: z.object({}),
    readOnly: true,
    run: () => svc.getNutritionTargets(db, userId),
  });

  tool(server, ctx, "set_nutrition_targets", {
    description:
      "Change daily nutrition targets: workout and rest (kcal, proteinG, fatG, carbsG), daily (fiberG, ironMg, calciumMg, vitaminDUg, vitaminB12Ug, folateUg, zincMg), and enabled to switch single targets on or off. Only the given values change. Past days keep their targets.",
    input: nutritionSettingsPatchSchema,
    run: (patch) => svc.setNutritionTargets(db, userId, tz, patch),
  });

  tool(server, ctx, "list_supplements", {
    description:
      "The supplements the user keeps for one-tap logging, with what one dose contains. The ones taken on a day are in get_day_summary.",
    input: z.object({}),
    readOnly: true,
    run: () => supplements.listSupplements(db, userId),
  });

  tool(server, ctx, "create_supplement", {
    description:
      "Add a supplement the user takes regularly to their list, so they can log it with one tap. nutrients is what one dose contains, from the label (decimals are fine; 1 µg vitamin D = 40 IU); leave out what is not on it. Pass a random UUID as id. This does not log it as taken.",
    input: createSupplementInput,
    run: (input) => supplements.createSupplement(db, userId, input),
  });

  tool(server, ctx, "update_supplement", {
    description:
      "Change a supplement's name or contents. nutrients replaces the whole list. Doses already taken keep their contents.",
    input: updateSupplementInput.extend({ id: z.uuid() }),
    run: ({ id, ...patch }) => supplements.updateSupplement(db, userId, id, patch),
  });

  tool(server, ctx, "archive_supplement", {
    description: "Remove a supplement from the list. The doses taken stay.",
    input: z.object({ id: z.uuid() }),
    destructive: true,
    run: async ({ id }) => ({ archived: await supplements.archiveSupplement(db, userId, id) }),
  });

  tool(server, ctx, "log_supplement", {
    description:
      "Log a supplement the user took; its nutrients count in the day's totals. Pass supplementId for one from list_supplements, or name and nutrients for a one-off. count is the number of doses (default 1). time is ISO 8601 with offset; omit it for now. Pass a random UUID as id to make retries safe. Returns the entry and the day's totals.",
    input: logSupplementInput,
    run: async (input) => {
      const taken = await supplements.logSupplement(db, userId, tz, input, "mcp");
      return { taken, day: await svc.getDayStatus(db, userId, taken.localDate) };
    },
  });

  tool(server, ctx, "delete_supplement_entry", {
    description:
      "Delete a supplement logged as taken (an id from get_day_summary). Returns the day's totals after deleting.",
    input: z.object({ id: z.uuid() }),
    destructive: true,
    run: async ({ id }) => {
      const date = await supplements.deleteSupplementEntry(db, userId, id);
      if (!date) return { deleted: false };
      return { deleted: true, day: await svc.getDayStatus(db, userId, date) };
    },
  });
}
