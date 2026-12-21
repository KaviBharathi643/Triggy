import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Diet } from "@twiggy/shared";
import type { TwiggyDatabase } from "./client.js";

const UuidSchema = z.string().uuid();

export type DbTransaction = Parameters<Parameters<TwiggyDatabase["transaction"]>[0]>[0];

/**
 * Execute database queries inside a PostgreSQL transaction with transaction-local
 * `app.current_user_id` (`is_local = true`). Safe for Supavisor Transaction Mode (port 6543)
 * because settings automatically clear on transaction completion.
 *
 * Defense-in-depth only: queries must always remain parameterized and include explicit
 * user_id predicates; never allow arbitrary SQL under the application role.
 */
export async function withUserContext<T>(
  db: TwiggyDatabase,
  userId: string,
  fn: (tx: DbTransaction) => Promise<T>
): Promise<T> {
  const validUserId = UuidSchema.parse(userId);

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_catalog.set_config('app.current_user_id', ${validUserId}, true)`
    );
    return fn(tx);
  });
}

/**
 * Execute read-only catalog queries or pre-auth `private.*` SECURITY DEFINER calls
 * with `app.current_user_id` explicitly cleared for the transaction.
 */
export async function withAnonymousContext<T>(
  db: TwiggyDatabase,
  fn: (tx: DbTransaction) => Promise<T>
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_catalog.set_config('app.current_user_id', '', true)`
    );
    return fn(tx);
  });
}

export interface PrivateAuthUserRow {
  id: string;
  email: string;
  passwordHash?: string;
  name: string;
  diet: Diet;
  allergens: string[];
  city: string;
  defaultBudget: number | null;
  isEval: boolean;
}

export interface RegisterPrivateUserInput {
  email: string;
  passwordHash: string;
  name: string;
  diet: Diet;
  allergens: string[];
  city: string;
  defaultBudget: number | null;
  isEval: boolean;
  addressLabel: string;
  addressLine1: string;
  lat: number;
  lng: number;
}

export async function registerUserViaPrivateFn(
  db: TwiggyDatabase,
  input: RegisterPrivateUserInput
): Promise<PrivateAuthUserRow> {
  return withAnonymousContext(db, async (tx) => {
    const allergensJson = JSON.stringify(input.allergens);
    const result = await tx.execute(sql`
      SELECT id, email, name, diet, allergens, city, default_budget, is_eval
      FROM private.register_user(
        ${input.email},
        ${input.passwordHash},
        ${input.name},
        ${input.diet},
        ${allergensJson}::jsonb,
        ${input.city},
        ${input.defaultBudget},
        ${input.isEval},
        ${input.addressLabel},
        ${input.addressLine1},
        ${input.lat},
        ${input.lng}
      )
    `);
    const row = result.rows[0] as Record<string, unknown> | undefined;
    if (!row) {
      throw new Error("private.register_user returned no row");
    }
    return {
      id: String(row.id),
      email: String(row.email),
      name: String(row.name),
      diet: String(row.diet) as Diet,
      allergens: Array.isArray(row.allergens) ? (row.allergens as string[]) : [],
      city: String(row.city),
      defaultBudget:
        row.default_budget === null || row.default_budget === undefined
          ? null
          : Number(row.default_budget),
      isEval: Boolean(row.is_eval),
    };
  });
}

export async function getUserForLoginViaPrivateFn(
  db: TwiggyDatabase,
  email: string
): Promise<(PrivateAuthUserRow & { passwordHash: string }) | null> {
  return withAnonymousContext(db, async (tx) => {
    const result = await tx.execute(sql`
      SELECT id, email, password_hash, name, diet, allergens, city, default_budget, is_eval
      FROM private.get_user_for_login(${email})
    `);
    const row = result.rows[0] as Record<string, unknown> | undefined;
    if (!row) {
      return null;
    }
    return {
      id: String(row.id),
      email: String(row.email),
      passwordHash: String(row.password_hash),
      name: String(row.name),
      diet: String(row.diet) as Diet,
      allergens: Array.isArray(row.allergens) ? (row.allergens as string[]) : [],
      city: String(row.city),
      defaultBudget:
        row.default_budget === null || row.default_budget === undefined
          ? null
          : Number(row.default_budget),
      isEval: Boolean(row.is_eval),
    };
  });
}
