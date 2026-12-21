import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import {
  DishRecordSchema,
  RestaurantRecordSchema,
  type DishRecord,
  type RestaurantRecord,
} from "@twiggy/shared";
import { getRepoRoot, loadMigrationDatabaseUrl } from "../config/env.js";
import { createDrizzleDb, createPgPool } from "./client.js";
import { dishes, restaurants } from "./schema.js";

export interface SeedResult {
  restaurantsSeeded: number;
  dishesSeeded: number;
  totalRestaurantsInDb: number;
  totalDishesInDb: number;
}

export function loadDatasetFromDisk(): {
  restaurants: RestaurantRecord[];
  dishes: DishRecord[];
} {
  const datasetDir = resolve(getRepoRoot(), "dataset", "twiggy_genie_v1");
  const rawRestaurants = JSON.parse(
    readFileSync(resolve(datasetDir, "restaurants.json"), "utf-8")
  ) as unknown[];
  const rawDishes = JSON.parse(
    readFileSync(resolve(datasetDir, "dishes.json"), "utf-8")
  ) as unknown[];

  return {
    restaurants: rawRestaurants.map((row) => RestaurantRecordSchema.parse(row)),
    dishes: rawDishes.map((row) => DishRecordSchema.parse(row)),
  };
}

export async function seedDataset(
  connectionString = loadMigrationDatabaseUrl()
): Promise<SeedResult> {
  const dataset = loadDatasetFromDisk();
  const pool = createPgPool(connectionString, 2);
  const db = createDrizzleDb(pool);

  try {
    await db.transaction(async (tx) => {
      const restaurantBatchSize = 60;
      for (let i = 0; i < dataset.restaurants.length; i += restaurantBatchSize) {
        const chunk = dataset.restaurants.slice(i, i + restaurantBatchSize);
        await tx
          .insert(restaurants)
          .values(
            chunk.map((r) => ({
              id: r.id,
              name: r.name,
              city: r.city,
              cuisine: r.cuisine,
              description: r.description,
              lat: r.lat,
              lng: r.lng,
              rating: r.rating,
              openHours: r.open_hours,
              isOpen: r.is_open,
              priceBand: r.price_band,
            }))
          )
          .onConflictDoUpdate({
            target: restaurants.id,
            set: {
              name: sql`excluded.name`,
              city: sql`excluded.city`,
              cuisine: sql`excluded.cuisine`,
              description: sql`excluded.description`,
              lat: sql`excluded.lat`,
              lng: sql`excluded.lng`,
              rating: sql`excluded.rating`,
              openHours: sql`excluded.open_hours`,
              isOpen: sql`excluded.is_open`,
              priceBand: sql`excluded.price_band`,
            },
          });
      }

      const dishBatchSize = 250;
      for (let i = 0; i < dataset.dishes.length; i += dishBatchSize) {
        const chunk = dataset.dishes.slice(i, i + dishBatchSize);
        await tx
          .insert(dishes)
          .values(
            chunk.map((d) => ({
              id: d.id,
              restaurantId: d.restaurant_id,
              name: d.name,
              vegType: d.veg_type,
              jainFriendly: d.jain_friendly,
              spiceLevel: d.spice_level,
              allergens: d.allergens,
              price: d.price,
              prepMinutes: d.prep_minutes,
              rating: d.rating,
            }))
          )
          .onConflictDoUpdate({
            target: dishes.id,
            set: {
              restaurantId: sql`excluded.restaurant_id`,
              name: sql`excluded.name`,
              vegType: sql`excluded.veg_type`,
              jainFriendly: sql`excluded.jain_friendly`,
              spiceLevel: sql`excluded.spice_level`,
              allergens: sql`excluded.allergens`,
              price: sql`excluded.price`,
              prepMinutes: sql`excluded.prep_minutes`,
              rating: sql`excluded.rating`,
            },
          });
      }
    });

    const [{ count: restaurantCount }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(restaurants);
    const [{ count: dishCount }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(dishes);

    return {
      restaurantsSeeded: dataset.restaurants.length,
      dishesSeeded: dataset.dishes.length,
      totalRestaurantsInDb: restaurantCount,
      totalDishesInDb: dishCount,
    };
  } finally {
    await pool.end();
  }
}

const isEntrypoint =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  seedDataset()
    .then((res) => {
      console.log("Dataset seeded:", JSON.stringify(res));
    })
    .catch((err) => {
      console.error("Seed failed:", err);
      process.exitCode = 1;
    });
}
