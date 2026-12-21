import type { Diet, VegType } from "./schemas.js";

export interface DishSafetySubject {
  veg_type: VegType;
  jain_friendly: boolean;
  allergens: string[];
}

export function normalizeAllergens(allergens: readonly string[]): string[] {
  return Array.from(
    new Set(
      allergens
        .map((item) => item.trim().toLowerCase())
        .filter((item) => item.length > 0)
    )
  );
}

/**
 * Enforce dietary compatibility strictly from dataset attributes.
 * For `jain`, `jain_friendly` is the sole authoritative attribute alongside `veg_type === 'veg'`.
 */
export function isDishAllowedForDiet(
  dish: Pick<DishSafetySubject, "veg_type" | "jain_friendly">,
  diet: Diet
): boolean {
  switch (diet) {
    case "jain":
      return dish.veg_type === "veg" && dish.jain_friendly === true;
    case "veg":
      return dish.veg_type === "veg";
    case "eggetarian":
      return dish.veg_type === "veg" || dish.veg_type === "egg";
    case "nonveg":
      return true;
  }
}

export function findAllergenConflicts(
  dish: Pick<DishSafetySubject, "veg_type" | "allergens">,
  userAllergens: readonly string[]
): string[] {
  const blocked = new Set(normalizeAllergens(userAllergens));
  const dishAllergens = new Set(normalizeAllergens(dish.allergens));
  if (dish.veg_type === "egg") {
    dishAllergens.add("egg");
  }
  return Array.from(dishAllergens).filter((item) => blocked.has(item));
}
