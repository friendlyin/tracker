import {
  type Amounts,
  NUTRIENT_KEYS,
  NUTRIENTS,
  type NutrientKey,
} from "../../../shared/nutrition/nutrients";
import { fmtAmount } from "../../lib/format";

/** The order for supplements: vitamins and minerals first, calories last. */
export const SUPPLEMENT_KEYS: readonly NutrientKey[] = [
  "vitaminDUg",
  "vitaminB12Ug",
  "folateUg",
  "ironMg",
  "calciumMg",
  "zincMg",
  "fiberG",
  "proteinG",
  "fatG",
  "carbsG",
  "kcal",
];

export const fmtWithUnit = (k: NutrientKey, n: number) => `${fmtAmount(n)} ${NUTRIENTS[k].unit}`;

/** "Vitamin D 25 µg · Zinc 8 mg". */
export const amountsText = (a: Amounts, keys: readonly NutrientKey[] = NUTRIENT_KEYS) =>
  keys
    .flatMap((k) => {
      const v = a[k];
      return v == null ? [] : [`${NUTRIENTS[k].label} ${fmtWithUnit(k, v)}`];
    })
    .join(" · ");
