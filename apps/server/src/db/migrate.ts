import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { loadMigrationDatabaseUrl } from "../config/env.js";
import { createDrizzleDb, createPgPool } from "./client.js";

const here = dirname(fileURLToPath(import.meta.url));
const migrationsFolder = resolve(here, "../../drizzle");

export async function runMigrations(connectionString = loadMigrationDatabaseUrl()): Promise<void> {
  const pool = createPgPool(connectionString, 2);
  const db = createDrizzleDb(pool);
  try {
    await migrate(db, { migrationsFolder });
  } finally {
    await pool.end();
  }
}

const isEntrypoint =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  runMigrations()
    .then(() => {
      console.log("Migrations applied successfully.");
    })
    .catch((err) => {
      console.error("Migration failed:", err);
      process.exitCode = 1;
    });
}
