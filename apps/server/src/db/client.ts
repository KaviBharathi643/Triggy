import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import type { ConnectionOptions } from "node:tls";
import { fileURLToPath } from "node:url";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.js";

export type TwiggyDatabase = NodePgDatabase<typeof schema>;

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../");

function loadCaCertificate(
  caPath: string | undefined,
  inlineCa: string | undefined
): string | undefined {
  if (inlineCa && inlineCa.trim().length > 0) {
    return inlineCa.replace(/\\n/g, "\n").trim();
  }
  if (caPath && caPath.trim().length > 0 && caPath.trim().toLowerCase() !== "system") {
    const trimmed = caPath.trim();
    const resolved = isAbsolute(trimmed)
      ? trimmed
      : existsSync(resolve(process.cwd(), trimmed))
        ? resolve(process.cwd(), trimmed)
        : resolve(repoRoot, trimmed);
    return readFileSync(resolved, "utf8");
  }
  return undefined;
}

/**
 * Resolves PostgreSQL TLS options with certificate verification enabled by default.
 * Supports custom CA bundles (`DATABASE_SSL_CA_PATH`, `DATABASE_SSL_CA_CERT`,
 * URL `sslrootcert`, or `NODE_EXTRA_CA_CERTS`). Disabling verification requires an
 * explicit opt-in (`DATABASE_SSL_REJECT_UNAUTHORIZED=false` or `sslmode=no-verify`)
 * and is rejected when `sslmode=verify-full` / `verify-ca` or a CA bundle is given.
 */
export function resolvePgSslConfig(
  connectionString: string,
  env: Record<string, string | undefined> = process.env
): ConnectionOptions | undefined {
  let parsedUrl: URL | null = null;
  try {
    parsedUrl = new URL(connectionString);
  } catch {
    parsedUrl = null;
  }

  const hostname = parsedUrl?.hostname.toLowerCase() ?? "";
  const sslmode = parsedUrl?.searchParams.get("sslmode")?.toLowerCase();
  const sslrootcert = parsedUrl?.searchParams.get("sslrootcert") ?? undefined;

  if (sslmode === "disable") {
    return undefined;
  }

  const ca = loadCaCertificate(
    env.DATABASE_SSL_CA_PATH?.trim() || sslrootcert,
    env.DATABASE_SSL_CA_CERT
  );

  const isSupabaseHost =
    hostname.endsWith(".supabase.co") || hostname.endsWith(".pooler.supabase.com");
  const sslRequested =
    Boolean(ca) ||
    isSupabaseHost ||
    Boolean(env.NODE_EXTRA_CA_CERTS?.trim()) ||
    sslmode === "require" ||
    sslmode === "verify-ca" ||
    sslmode === "verify-full" ||
    sslmode === "no-verify";

  if (!sslRequested) {
    return undefined;
  }

  if (ca || sslmode === "verify-full" || sslmode === "verify-ca") {
    return {
      rejectUnauthorized: true,
      ...(ca ? { ca } : {}),
      ...(sslmode === "verify-ca" ? { checkServerIdentity: () => undefined } : {}),
    };
  }

  const allowUnverifiedFallback =
    env.DATABASE_SSL_REJECT_UNAUTHORIZED?.trim().toLowerCase() === "false" ||
    sslmode === "no-verify";

  if (allowUnverifiedFallback) {
    return { rejectUnauthorized: false };
  }

  return { rejectUnauthorized: true };
}

export function createPgPool(connectionString: string, max = 10): Pool {
  return new Pool({
    connectionString,
    max,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    ssl: resolvePgSslConfig(connectionString),
  });
}

export function createDrizzleDb(pool: Pool): TwiggyDatabase {
  return drizzle(pool, { schema });
}
