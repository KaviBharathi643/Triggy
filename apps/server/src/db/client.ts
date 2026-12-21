import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.js";

export type TwiggyDatabase = NodePgDatabase<typeof schema>;

export function createPgPool(connectionString: string, max = 10): Pool {
  const needsSsl =
    connectionString.includes("supabase.co") ||
    connectionString.includes("pooler.supabase.com") ||
    connectionString.includes("sslmode=require");

  return new Pool({
    connectionString,
    max,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
  });
}

export function createDrizzleDb(pool: Pool): TwiggyDatabase {
  return drizzle(pool, { schema });
}
