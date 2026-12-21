import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolvePgSslConfig } from "../src/db/client.js";

const SAMPLE_PEM = [
  "-----BEGIN CERTIFICATE-----",
  "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAtestplaceholderpemonly",
  "-----END CERTIFICATE-----",
].join("\n");

describe("resolvePgSslConfig", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it("returns undefined for plaintext local connections", () => {
    expect(resolvePgSslConfig("postgresql://postgres:pw@localhost:5432/twiggy", {})).toBeUndefined();
  });

  it("returns undefined when sslmode=disable is explicitly set", () => {
    expect(
      resolvePgSslConfig("postgresql://user:pw@db.example.supabase.co:5432/postgres?sslmode=disable", {})
    ).toBeUndefined();
  });

  it("enforces rejectUnauthorized=true by default for Supabase and sslmode=require URLs", () => {
    expect(
      resolvePgSslConfig("postgresql://twiggy_app.ref:pw@aws-0-eu-west-1.pooler.supabase.com:6543/postgres", {})
    ).toEqual({ rejectUnauthorized: true });

    expect(
      resolvePgSslConfig("postgresql://user:pw@pg.internal:5432/app?sslmode=require", {})
    ).toEqual({ rejectUnauthorized: true });
  });

  it("loads inline CA certificate and refuses insecure downgrade", () => {
    const ssl = resolvePgSslConfig(
      "postgresql://twiggy_app.ref:pw@aws-0-eu-west-1.pooler.supabase.com:6543/postgres",
      {
        DATABASE_SSL_CA_CERT: SAMPLE_PEM.replace(/\n/g, "\\n"),
        DATABASE_SSL_REJECT_UNAUTHORIZED: "false",
      }
    );

    expect(ssl).toEqual({
      rejectUnauthorized: true,
      ca: SAMPLE_PEM,
    });
  });

  it("loads CA certificate from DATABASE_SSL_CA_PATH", () => {
    const dir = mkdtempSync(join(tmpdir(), "twiggy-ssl-"));
    tempDirs.push(dir);
    const certPath = join(dir, "prod-ca-2021.crt");
    writeFileSync(certPath, SAMPLE_PEM, "utf8");

    const ssl = resolvePgSslConfig(
      "postgresql://twiggy_app.ref:pw@aws-0-eu-west-1.pooler.supabase.com:6543/postgres",
      { DATABASE_SSL_CA_PATH: certPath }
    );

    expect(ssl).toEqual({
      rejectUnauthorized: true,
      ca: SAMPLE_PEM,
    });
  });

  it("keeps verification strict for sslmode=verify-full and verify-ca even with fallback flag", () => {
    expect(
      resolvePgSslConfig(
        "postgresql://user:pw@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=verify-full",
        { DATABASE_SSL_REJECT_UNAUTHORIZED: "false" }
      )
    ).toEqual({ rejectUnauthorized: true });

    const verifyCa = resolvePgSslConfig(
      "postgresql://user:pw@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=verify-ca",
      { DATABASE_SSL_REJECT_UNAUTHORIZED: "false" }
    );
    expect(verifyCa?.rejectUnauthorized).toBe(true);
    expect(typeof verifyCa?.checkServerIdentity).toBe("function");
  });

  it("only disables certificate verification when explicitly opted in without a CA", () => {
    expect(
      resolvePgSslConfig(
        "postgresql://twiggy_app.ref:pw@aws-0-eu-west-1.pooler.supabase.com:6543/postgres",
        { DATABASE_SSL_REJECT_UNAUTHORIZED: "false" }
      )
    ).toEqual({ rejectUnauthorized: false });

    expect(
      resolvePgSslConfig(
        "postgresql://twiggy_app.ref:pw@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=no-verify",
        {}
      )
    ).toEqual({ rejectUnauthorized: false });
  });
});
