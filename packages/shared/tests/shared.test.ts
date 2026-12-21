import { describe, expect, it } from "vitest";
import {
  calculateOrderEtaMinutes,
  calculateOrderPricing,
  computeCartSnapshotHash,
  findAllergenConflicts,
  generateConfirmationToken,
  isDishAllowedForDiet,
  resolveCityCentroid,
  sha256Hex,
} from "../src/index.js";

describe("dietary and allergen rules", () => {
  it("uses jain_friendly strictly for jain diet", () => {
    expect(isDishAllowedForDiet({ veg_type: "veg", jain_friendly: true }, "jain")).toBe(true);
    expect(isDishAllowedForDiet({ veg_type: "veg", jain_friendly: false }, "jain")).toBe(false);
    expect(isDishAllowedForDiet({ veg_type: "egg", jain_friendly: true }, "jain")).toBe(false);
  });

  it("supports veg, eggetarian, and nonveg diets", () => {
    expect(isDishAllowedForDiet({ veg_type: "egg", jain_friendly: false }, "veg")).toBe(false);
    expect(isDishAllowedForDiet({ veg_type: "egg", jain_friendly: false }, "eggetarian")).toBe(true);
    expect(isDishAllowedForDiet({ veg_type: "nonveg", jain_friendly: false }, "eggetarian")).toBe(false);
    expect(isDishAllowedForDiet({ veg_type: "nonveg", jain_friendly: false }, "nonveg")).toBe(true);
  });

  it("detects allergen conflicts including egg veg_type", () => {
    expect(
      findAllergenConflicts({ veg_type: "veg", allergens: ["Peanut", "Dairy"] }, ["peanut"])
    ).toEqual(["peanut"]);
    expect(
      findAllergenConflicts({ veg_type: "egg", allergens: [] }, ["egg"])
    ).toEqual(["egg"]);
  });
});

describe("ETA simulator", () => {
  it("uses 22 km/h, 5-minute buffer, and max(prep_minutes)", () => {
    const centroid = resolveCityCentroid("Bengaluru");
    const result = calculateOrderEtaMinutes([10, 25, 18], centroid, centroid);
    expect(result.distanceKm).toBe(0);
    expect(result.travelMinutes).toBe(5);
    expect(result.prepMinutes).toBe(25);
    expect(result.etaMinutes).toBe(30);
  });

  it("supports configurable speed and buffer overrides", () => {
    const r = { lat: 13.04221, lng: 77.61355 };
    const u = resolveCityCentroid("Bengaluru");
    const defaultEta = calculateOrderEtaMinutes([10], r, u);
    const fastEta = calculateOrderEtaMinutes([10], r, u, {
      avgSpeedKmh: 44,
      handoffBufferMinutes: 2,
    });
    expect(defaultEta.distanceKm).toBeGreaterThan(5);
    expect(fastEta.travelMinutes).toBeLessThan(defaultEta.travelMinutes);
  });
});

describe("pricing and cryptographic confirmation hashes", () => {
  it("defaults delivery_fee and tax to 0 and flags totals > 2000", () => {
    const low = calculateOrderPricing([{ unitPrice: 286, quantity: 1 }]);
    expect(low).toEqual({
      subtotal: 286,
      deliveryFee: 0,
      tax: 0,
      total: 286,
      requiresHighValueConfirm: false,
    });

    const high = calculateOrderPricing([{ unitPrice: 250, quantity: 9 }]);
    expect(high.total).toBe(2250);
    expect(high.requiresHighValueConfirm).toBe(true);
  });

  it("generates unique tokens and order-independent snapshot hashes", () => {
    const t1 = generateConfirmationToken();
    const t2 = generateConfirmationToken();
    expect(t1).toMatch(/^conf_/);
    expect(t1).not.toBe(t2);
    expect(sha256Hex(t1)).toHaveLength(64);

    const h1 = computeCartSnapshotHash({
      userId: "u1",
      restaurantId: "R001",
      addressId: "a1",
      total: 500,
      items: [
        { dishId: "D0002", quantity: 1 },
        { dishId: "D0001", quantity: 2 },
      ],
    });
    const h2 = computeCartSnapshotHash({
      userId: "u1",
      restaurantId: "R001",
      addressId: "a1",
      total: 500,
      items: [
        { dishId: "D0001", quantity: 2 },
        { dishId: "D0002", quantity: 1 },
      ],
    });
    expect(h1).toBe(h2);
  });
});
