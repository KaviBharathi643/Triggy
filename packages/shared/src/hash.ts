import { createHash, randomBytes } from "node:crypto";

export function generateConfirmationToken(): string {
  return `conf_${randomBytes(32).toString("base64url")}`;
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export interface CartSnapshotInput {
  userId: string;
  restaurantId: string;
  addressId: string;
  total: number;
  items: Array<{ dishId: string; quantity: number }>;
}

export function computeCartSnapshotHash(input: CartSnapshotInput): string {
  const canonicalItems = [...input.items]
    .sort((a, b) => a.dishId.localeCompare(b.dishId))
    .map((item) => ({ dishId: item.dishId, quantity: item.quantity }));

  const canonical = JSON.stringify({
    userId: input.userId,
    restaurantId: input.restaurantId,
    addressId: input.addressId,
    total: input.total,
    items: canonicalItems,
  });

  return sha256Hex(canonical);
}
