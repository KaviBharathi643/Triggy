import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDrizzleDb, createPgPool } from "../src/db/client.js";
import {
  getUserForLoginViaPrivateFn,
  registerUserViaPrivateFn,
  withAnonymousContext,
  withUserContext,
} from "../src/db/rls.js";
import { addresses, dishes, restaurants, users } from "../src/db/schema.js";
import "../src/config/env.js";

const runtimeUrl = process.env.DATABASE_URL?.trim();

describe.skipIf(!runtimeUrl)("Supavisor pooling & PostgreSQL RLS isolation", () => {
  const pool = runtimeUrl ? createPgPool(runtimeUrl, 4) : null;
  const db = pool ? createDrizzleDb(pool) : null;

  afterAll(async () => {
    if (pool) {
      await pool.end();
    }
  });

  it("verifies seeded catalog counts and isolates user rows across pooled requests", async () => {
    if (!db) throw new Error("DATABASE_URL not configured");

    const counts = await withAnonymousContext(db, async (tx) => {
      const [r] = await tx.select({ c: sql<number>`count(*)::int` }).from(restaurants);
      const [d] = await tx.select({ c: sql<number>`count(*)::int` }).from(dishes);
      return { r: r?.c ?? 0, d: d?.c ?? 0 };
    });
    expect(counts).toEqual({ r: 120, d: 3000 });

    const emailA = `rls-a-${randomUUID()}@test.twiggy.local`;
    const emailB = `rls-b-${randomUUID()}@test.twiggy.local`;

    const userA = await registerUserViaPrivateFn(db, {
      email: emailA,
      passwordHash: "hash-a",
      name: "User A",
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      defaultBudget: 500,
      isEval: true,
      addressLabel: "Default",
      addressLine1: "Bengaluru Center",
      lat: 12.96801,
      lng: 77.5871,
    });

    const userB = await registerUserViaPrivateFn(db, {
      email: emailB,
      passwordHash: "hash-b",
      name: "User B",
      diet: "jain",
      allergens: [],
      city: "Mumbai",
      defaultBudget: 400,
      isEval: true,
      addressLabel: "Default",
      addressLine1: "Mumbai Center",
      lat: 19.05897,
      lng: 72.87822,
    });

    const loginLookup = await getUserForLoginViaPrivateFn(db, emailA);
    expect(loginLookup?.id).toBe(userA.id);

    // Concurrent pooled requests without WHERE filters must remain strictly isolated by RLS
    const [seenByA, seenByB, seenByAnon] = await Promise.all([
      withUserContext(db, userA.id, async (tx) => ({
        users: await tx.select({ id: users.id }).from(users),
        addresses: await tx.select({ userId: addresses.userId }).from(addresses),
      })),
      withUserContext(db, userB.id, async (tx) => ({
        users: await tx.select({ id: users.id }).from(users),
        addresses: await tx.select({ userId: addresses.userId }).from(addresses),
      })),
      withAnonymousContext(db, async (tx) => ({
        users: await tx.select({ id: users.id }).from(users),
        addresses: await tx.select({ userId: addresses.userId }).from(addresses),
      })),
    ]);

    expect(seenByA.users.map((u) => u.id)).toEqual([userA.id]);
    expect(seenByA.addresses.every((a) => a.userId === userA.id)).toBe(true);

    expect(seenByB.users.map((u) => u.id)).toEqual([userB.id]);
    expect(seenByB.addresses.every((a) => a.userId === userB.id)).toBe(true);

    expect(seenByAnon.users).toEqual([]);
    expect(seenByAnon.addresses).toEqual([]);
  });
});
