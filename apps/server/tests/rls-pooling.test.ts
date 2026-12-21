import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import {
  computeCartSnapshotHash,
  generateConfirmationToken,
  sha256Hex,
} from "@twiggy/shared";
import { createDrizzleDb, createPgPool, type TwiggyDatabase } from "../src/db/client.js";
import {
  getUserForLoginViaPrivateFn,
  registerUserViaPrivateFn,
  withAnonymousContext,
  withUserContext,
} from "../src/db/rls.js";
import {
  addresses,
  cartItems,
  carts,
  dishes,
  orderItems,
  orderPreviews,
  orders,
  restaurants,
  users,
} from "../src/db/schema.js";
import "../src/config/env.js";

const runtimeUrl = process.env.DATABASE_URL?.trim();
const migrationUrl = process.env.MIGRATION_DATABASE_URL?.trim();

function extractPgErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== "object") return undefined;
  const record = err as { code?: unknown; cause?: { code?: unknown } };
  if (typeof record.code === "string") return record.code;
  if (record.cause && typeof record.cause.code === "string") return record.cause.code;
  return undefined;
}

async function expectRlsViolation(action: Promise<unknown>): Promise<void> {
  let caught: unknown;
  try {
    await action;
  } catch (err) {
    caught = err;
  }
  expect(caught, "Expected PostgreSQL RLS error (42501) but query succeeded").toBeDefined();
  expect(extractPgErrorCode(caught)).toBe("42501");
}

async function cleanupTestUsers(
  db: TwiggyDatabase | null,
  cleanupPool: ReturnType<typeof createPgPool> | null,
  userIds: string[]
): Promise<void> {
  if (userIds.length === 0) return;

  if (cleanupPool) {
    await cleanupPool.query("DELETE FROM public.users WHERE id = ANY($1::uuid[])", [userIds]);
    return;
  }

  if (db) {
    await Promise.all(
      userIds.map((userId) =>
        withUserContext(db, userId, async (tx) => {
          const userOrders = await tx
            .select({ id: orders.id })
            .from(orders)
            .where(eq(orders.userId, userId));
          const orderIds = userOrders.map((o) => o.id);
          if (orderIds.length > 0) {
            await tx.delete(orderItems).where(inArray(orderItems.orderId, orderIds));
            await tx.delete(orders).where(eq(orders.userId, userId));
          }
          await tx.delete(orderPreviews).where(eq(orderPreviews.userId, userId));

          const userCarts = await tx
            .select({ id: carts.id })
            .from(carts)
            .where(eq(carts.userId, userId));
          const cartIds = userCarts.map((c) => c.id);
          if (cartIds.length > 0) {
            await tx.delete(cartItems).where(inArray(cartItems.cartId, cartIds));
            await tx.delete(carts).where(eq(carts.userId, userId));
          }

          await tx.delete(addresses).where(eq(addresses.userId, userId));
        }).catch(() => undefined)
      )
    );
  }
}

describe.skipIf(!runtimeUrl)("Supavisor pooling & PostgreSQL RLS isolation", () => {
  const pool = runtimeUrl ? createPgPool(runtimeUrl, 4) : null;
  const db = pool ? createDrizzleDb(pool) : null;
  const cleanupPool = migrationUrl ? createPgPool(migrationUrl, 2) : null;
  const createdUserIds: string[] = [];

  afterEach(async () => {
    const ids = createdUserIds.splice(0, createdUserIds.length);
    await cleanupTestUsers(db, cleanupPool, ids);
  }, 30_000);

  afterAll(async () => {
    const remainingIds = createdUserIds.splice(0, createdUserIds.length);
    await cleanupTestUsers(db, cleanupPool, remainingIds);
    if (pool) {
      await pool.end();
    }
    if (cleanupPool) {
      await cleanupPool.end();
    }
  }, 30_000);

  it("isolates users, addresses, carts, cart_items, order_previews, orders, and order_items across Supavisor pooled transactions", async () => {
    if (!db) throw new Error("DATABASE_URL not configured");

    // 1. Verify seeded catalog visibility and active role under anonymous context
    const catalogSnapshot = await withAnonymousContext(db, async (tx) => {
      const [roleRow] = (
        await tx.execute(
          sql`SELECT current_user AS role_name, current_setting('app.current_user_id', true) AS uid`
        )
      ).rows as Array<{ role_name: string; uid: string | null }>;

      const [r] = await tx.select({ c: sql<number>`count(*)::int` }).from(restaurants);
      const [d] = await tx.select({ c: sql<number>`count(*)::int` }).from(dishes);

      const [openRestaurant] = await tx
        .select({ id: restaurants.id })
        .from(restaurants)
        .where(eq(restaurants.isOpen, true))
        .limit(1);

      const sampleDishes = openRestaurant
        ? await tx
            .select({
              id: dishes.id,
              name: dishes.name,
              price: dishes.price,
            })
            .from(dishes)
            .where(eq(dishes.restaurantId, openRestaurant.id))
            .limit(2)
        : [];

      return {
        roleName: roleRow?.role_name,
        r: r?.c ?? 0,
        d: d?.c ?? 0,
        restaurantId: openRestaurant?.id,
        sampleDishes,
      };
    });

    expect(catalogSnapshot.roleName).toBe("twiggy_app");
    expect({ r: catalogSnapshot.r, d: catalogSnapshot.d }).toEqual({ r: 120, d: 3000 });
    expect(catalogSnapshot.restaurantId).toBeTruthy();
    expect(catalogSnapshot.sampleDishes.length).toBeGreaterThanOrEqual(2);

    const restaurantId = catalogSnapshot.restaurantId!;
    const dishA = catalogSnapshot.sampleDishes[0]!;
    const dishB = catalogSnapshot.sampleDishes[1]!;

    // 2. Register two isolated users via private SECURITY DEFINER function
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
    createdUserIds.push(userA.id);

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
    createdUserIds.push(userB.id);

    const loginLookup = await getUserForLoginViaPrivateFn(db, emailA);
    expect(loginLookup?.id).toBe(userA.id);

    // 3. Seed user-owned rows across all private tables for both users
    const setupUserCommerceRows = async (
      userId: string,
      dish: { id: string; name: string; price: number },
      orderTag: string
    ) => {
      return withUserContext(db, userId, async (tx) => {
        const [addr] = await tx.select().from(addresses).where(eq(addresses.userId, userId)).limit(1);
        if (!addr) throw new Error(`Missing address for ${userId}`);

        const [cart] = await tx
          .insert(carts)
          .values({ userId, restaurantId })
          .returning();
        if (!cart) throw new Error("Failed to create cart");

        const [item] = await tx
          .insert(cartItems)
          .values({ cartId: cart.id, dishId: dish.id, quantity: 2 })
          .returning();
        if (!item) throw new Error("Failed to create cart item");

        const total = dish.price * 2;
        const snapshotHash = computeCartSnapshotHash({
          userId,
          restaurantId,
          addressId: addr.id,
          total,
          items: [{ dishId: dish.id, quantity: 2 }],
        });
        const [preview] = await tx
          .insert(orderPreviews)
          .values({
            confirmationIdHash: sha256Hex(generateConfirmationToken()),
            userId,
            restaurantId,
            addressId: addr.id,
            cartSnapshotHash: snapshotHash,
            subtotal: total,
            deliveryFee: 0,
            tax: 0,
            total,
            etaMinutes: 25,
            requiresHighValueConfirm: total > 2000,
            expiresAt: new Date(Date.now() + 10 * 60_000),
          })
          .returning();
        if (!preview) throw new Error("Failed to create order preview");

        const orderId = `ORD-RLS-${orderTag}-${randomUUID().slice(0, 8)}`;
        const [order] = await tx
          .insert(orders)
          .values({
            id: orderId,
            userId,
            restaurantId,
            addressSnapshot: {
              id: addr.id,
              label: addr.label,
              line1: addr.line1,
              city: addr.city,
              lat: addr.lat,
              lng: addr.lng,
            },
            previewId: preview.id,
            status: "PLACED",
            subtotal: total,
            deliveryFee: 0,
            tax: 0,
            total,
            etaMinutes: 25,
          })
          .returning();
        if (!order) throw new Error("Failed to create order");

        const [ordItem] = await tx
          .insert(orderItems)
          .values({
            orderId: order.id,
            dishId: dish.id,
            dishName: dish.name,
            unitPrice: dish.price,
            quantity: 2,
            lineTotal: total,
          })
          .returning();
        if (!ordItem) throw new Error("Failed to create order item");

        return {
          addressId: addr.id,
          cartId: cart.id,
          cartItemId: item.id,
          previewId: preview.id,
          orderId: order.id,
          orderItemId: ordItem.id,
        };
      });
    };

    const rowsA = await setupUserCommerceRows(userA.id, dishA, "A");
    const rowsB = await setupUserCommerceRows(userB.id, dishB, "B");

    // 4. Verify concurrent cross-user SELECT isolation without WHERE clauses
    const readAllForContext = async (ctxUserId: string | null) => {
      const runner = async (tx: Parameters<Parameters<typeof withUserContext>[2]>[0]) => ({
        users: await tx.select({ id: users.id }).from(users),
        addresses: await tx.select({ id: addresses.id, userId: addresses.userId }).from(addresses),
        carts: await tx.select({ id: carts.id, userId: carts.userId }).from(carts),
        cartItems: await tx.select({ id: cartItems.id, cartId: cartItems.cartId }).from(cartItems),
        previews: await tx
          .select({ id: orderPreviews.id, userId: orderPreviews.userId })
          .from(orderPreviews),
        orders: await tx.select({ id: orders.id, userId: orders.userId }).from(orders),
        orderItems: await tx
          .select({ id: orderItems.id, orderId: orderItems.orderId })
          .from(orderItems),
      });

      return ctxUserId ? withUserContext(db, ctxUserId, runner) : withAnonymousContext(db, runner);
    };

    const [seenByA, seenByB, seenByAnon] = await Promise.all([
      readAllForContext(userA.id),
      readAllForContext(userB.id),
      readAllForContext(null),
    ]);

    expect(seenByA.users.map((r) => r.id)).toEqual([userA.id]);
    expect(seenByA.addresses.map((r) => r.id)).toEqual([rowsA.addressId]);
    expect(seenByA.carts.map((r) => r.id)).toEqual([rowsA.cartId]);
    expect(seenByA.cartItems.map((r) => r.id)).toEqual([rowsA.cartItemId]);
    expect(seenByA.previews.map((r) => r.id)).toEqual([rowsA.previewId]);
    expect(seenByA.orders.map((r) => r.id)).toEqual([rowsA.orderId]);
    expect(seenByA.orderItems.map((r) => r.id)).toEqual([rowsA.orderItemId]);

    expect(seenByB.users.map((r) => r.id)).toEqual([userB.id]);
    expect(seenByB.addresses.map((r) => r.id)).toEqual([rowsB.addressId]);
    expect(seenByB.carts.map((r) => r.id)).toEqual([rowsB.cartId]);
    expect(seenByB.cartItems.map((r) => r.id)).toEqual([rowsB.cartItemId]);
    expect(seenByB.previews.map((r) => r.id)).toEqual([rowsB.previewId]);
    expect(seenByB.orders.map((r) => r.id)).toEqual([rowsB.orderId]);
    expect(seenByB.orderItems.map((r) => r.id)).toEqual([rowsB.orderItemId]);

    expect(seenByAnon).toEqual({
      users: [],
      addresses: [],
      carts: [],
      cartItems: [],
      previews: [],
      orders: [],
      orderItems: [],
    });

    // 5. Verify cross-user write isolation (each INSERT in its own tx so 42501 is tested independently,
    //    without cascading 25P02 aborted-transaction errors; then UPDATE & DELETE -> 0 rows)
    await expectRlsViolation(
      withUserContext(db, userB.id, (tx) =>
        tx.insert(addresses).values({
          userId: userA.id,
          label: "Spoof",
          line1: "Spoof St",
          city: "Bengaluru",
          lat: 12.97,
          lng: 77.59,
        })
      )
    );

    await expectRlsViolation(
      withUserContext(db, userB.id, (tx) =>
        tx.insert(carts).values({
          userId: userA.id,
          restaurantId,
        })
      )
    );

    await expectRlsViolation(
      withUserContext(db, userB.id, (tx) =>
        tx.insert(cartItems).values({
          cartId: rowsA.cartId,
          dishId: dishB.id,
          quantity: 1,
        })
      )
    );

    await expectRlsViolation(
      withUserContext(db, userB.id, (tx) =>
        tx.insert(orderPreviews).values({
          confirmationIdHash: sha256Hex(generateConfirmationToken()),
          userId: userA.id,
          restaurantId,
          addressId: rowsA.addressId,
          cartSnapshotHash: sha256Hex("spoof"),
          subtotal: dishB.price,
          deliveryFee: 0,
          tax: 0,
          total: dishB.price,
          etaMinutes: 20,
          requiresHighValueConfirm: false,
          expiresAt: new Date(Date.now() + 60_000),
        })
      )
    );

    await expectRlsViolation(
      withUserContext(db, userB.id, (tx) =>
        tx.insert(orders).values({
          id: `ORD-SPOOF-${randomUUID().slice(0, 8)}`,
          userId: userA.id,
          restaurantId,
          addressSnapshot: {
            id: rowsA.addressId,
            label: "Spoof",
            line1: "Spoof",
            city: "Bengaluru",
            lat: 12.97,
            lng: 77.59,
          },
          previewId: rowsA.previewId,
          status: "PLACED",
          subtotal: dishB.price,
          deliveryFee: 0,
          tax: 0,
          total: dishB.price,
          etaMinutes: 20,
        })
      )
    );

    await expectRlsViolation(
      withUserContext(db, userB.id, (tx) =>
        tx.insert(orderItems).values({
          orderId: rowsA.orderId,
          dishId: dishB.id,
          dishName: dishB.name,
          unitPrice: dishB.price,
          quantity: 1,
          lineTotal: dishB.price,
        })
      )
    );

    await withUserContext(db, userB.id, async (tx) => {
      // Cross-user UPDATE attempts must affect 0 rows
      const updatedUserA = await tx
        .update(users)
        .set({ name: "Tampered" })
        .where(eq(users.id, userA.id))
        .returning({ id: users.id });
      expect(updatedUserA).toEqual([]);

      const updatedAddrA = await tx
        .update(addresses)
        .set({ line1: "Tampered" })
        .where(eq(addresses.id, rowsA.addressId))
        .returning({ id: addresses.id });
      expect(updatedAddrA).toEqual([]);

      const updatedCartA = await tx
        .update(carts)
        .set({ updatedAt: new Date() })
        .where(eq(carts.id, rowsA.cartId))
        .returning({ id: carts.id });
      expect(updatedCartA).toEqual([]);

      const updatedCartItemA = await tx
        .update(cartItems)
        .set({ quantity: 99 })
        .where(eq(cartItems.id, rowsA.cartItemId))
        .returning({ id: cartItems.id });
      expect(updatedCartItemA).toEqual([]);

      const updatedPreviewA = await tx
        .update(orderPreviews)
        .set({ usedAt: new Date() })
        .where(eq(orderPreviews.id, rowsA.previewId))
        .returning({ id: orderPreviews.id });
      expect(updatedPreviewA).toEqual([]);

      const updatedOrderA = await tx
        .update(orders)
        .set({ status: "CANCELLED" })
        .where(eq(orders.id, rowsA.orderId))
        .returning({ id: orders.id });
      expect(updatedOrderA).toEqual([]);

      const updatedOrderItemA = await tx
        .update(orderItems)
        .set({ quantity: 99 })
        .where(eq(orderItems.id, rowsA.orderItemId))
        .returning({ id: orderItems.id });
      expect(updatedOrderItemA).toEqual([]);

      // Cross-user DELETE attempts must affect 0 rows
      expect(
        await tx.delete(addresses).where(eq(addresses.id, rowsA.addressId)).returning({ id: addresses.id })
      ).toEqual([]);
      expect(
        await tx.delete(cartItems).where(eq(cartItems.id, rowsA.cartItemId)).returning({ id: cartItems.id })
      ).toEqual([]);
      expect(
        await tx.delete(carts).where(eq(carts.id, rowsA.cartId)).returning({ id: carts.id })
      ).toEqual([]);
      expect(
        await tx.delete(orderPreviews).where(eq(orderPreviews.id, rowsA.previewId)).returning({ id: orderPreviews.id })
      ).toEqual([]);
      expect(
        await tx.delete(orderItems).where(eq(orderItems.id, rowsA.orderItemId)).returning({ id: orderItems.id })
      ).toEqual([]);
      expect(
        await tx.delete(orders).where(eq(orders.id, rowsA.orderId)).returning({ id: orders.id })
      ).toEqual([]);
    });

    // 6. Confirm User A's data is completely intact and pool leaks zero transaction-local state
    const afterCheckA = await withUserContext(db, userA.id, async (tx) => {
      const [u] = await tx.select({ name: users.name }).from(users).where(eq(users.id, userA.id));
      const [ci] = await tx
        .select({ quantity: cartItems.quantity })
        .from(cartItems)
        .where(eq(cartItems.id, rowsA.cartItemId));
      const [op] = await tx
        .select({ usedAt: orderPreviews.usedAt })
        .from(orderPreviews)
        .where(eq(orderPreviews.id, rowsA.previewId));
      const [ord] = await tx
        .select({ status: orders.status })
        .from(orders)
        .where(and(eq(orders.id, rowsA.orderId), eq(orders.userId, userA.id)));
      return { name: u?.name, cartQty: ci?.quantity, previewUsedAt: op?.usedAt, orderStatus: ord?.status };
    });

    expect(afterCheckA).toEqual({
      name: "User A",
      cartQty: 2,
      previewUsedAt: null,
      orderStatus: "PLACED",
    });

    const plainTxIsolation = await db.transaction(async (tx) => {
      const [settingRow] = (
        await tx.execute(sql`SELECT current_setting('app.current_user_id', true) AS uid`)
      ).rows as Array<{ uid: string | null }>;
      const leakedCarts = await tx.select({ id: carts.id }).from(carts);
      return { uid: settingRow?.uid ?? "", leakedCarts };
    });

    expect(plainTxIsolation.uid === "" || plainTxIsolation.uid === null).toBe(true);
    expect(plainTxIsolation.leakedCarts).toEqual([]);
  }, 60_000);
});
