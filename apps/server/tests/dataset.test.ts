import { describe, expect, it } from "vitest";
import { loadDatasetFromDisk } from "../src/db/seed.js";

describe("Twiggy dataset loader", () => {
  it("loads exactly 120 restaurants and 3000 dishes preserving original IDs", () => {
    const { restaurants, dishes } = loadDatasetFromDisk();
    expect(restaurants).toHaveLength(120);
    expect(dishes).toHaveLength(3000);

    expect(restaurants[0]?.id).toBe("R001");
    expect(restaurants[119]?.id).toBe("R120");
    expect(dishes[0]?.id).toBe("D0001");
    expect(dishes[2999]?.id).toBe("D3000");

    const closed = restaurants.filter((r) => !r.is_open);
    expect(closed).toHaveLength(9);

    const jainDishes = dishes.filter((d) => d.jain_friendly);
    expect(jainDishes.length).toBe(768);
    expect(jainDishes.every((d) => d.veg_type === "veg")).toBe(true);
  });
});
