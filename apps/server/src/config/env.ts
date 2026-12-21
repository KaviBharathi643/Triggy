import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";
import {
  DEFAULT_ETA_SIMULATOR_CONFIG,
  DEFAULT_PRICING_CONFIG,
  type EtaSimulatorConfig,
  type PricingConfig,
} from "@twiggy/shared";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../../../");
dotenv.config({ path: resolve(repoRoot, ".env") });

export function getRepoRoot(): string {
  return repoRoot;
}

const RuntimeEnvSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required for runtime DB access"),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters"),
  GEMINI_MODEL: z.string().default("gemini-3.8-flash"),
  PORT: z.coerce.number().int().positive().default(4000),
  DELIVERY_FEE_INR: z.coerce.number().nonnegative().default(DEFAULT_PRICING_CONFIG.deliveryFeeInr),
  TAX_RATE_PERCENT: z.coerce.number().nonnegative().default(DEFAULT_PRICING_CONFIG.taxRatePercent),
  ETA_AVG_SPEED_KMH: z.coerce.number().positive().default(DEFAULT_ETA_SIMULATOR_CONFIG.avgSpeedKmh),
  ETA_HANDOFF_BUFFER_MINUTES: z.coerce
    .number()
    .nonnegative()
    .default(DEFAULT_ETA_SIMULATOR_CONFIG.handoffBufferMinutes),
});

export type RuntimeEnv = z.infer<typeof RuntimeEnvSchema>;

export function loadRuntimeEnv(): RuntimeEnv {
  return RuntimeEnvSchema.parse(process.env);
}

export function loadMigrationDatabaseUrl(): string {
  const url = process.env.MIGRATION_DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      "MIGRATION_DATABASE_URL is required for migrations and dataset seeding."
    );
  }
  return url;
}

export function loadSimulatorPricingAndEtaConfig(): {
  pricing: PricingConfig;
  eta: EtaSimulatorConfig;
} {
  const parsed = z
    .object({
      DELIVERY_FEE_INR: z.coerce.number().nonnegative().default(0),
      TAX_RATE_PERCENT: z.coerce.number().nonnegative().default(0),
      ETA_AVG_SPEED_KMH: z.coerce.number().positive().default(22),
      ETA_HANDOFF_BUFFER_MINUTES: z.coerce.number().nonnegative().default(5),
    })
    .parse(process.env);

  return {
    pricing: {
      deliveryFeeInr: parsed.DELIVERY_FEE_INR,
      taxRatePercent: parsed.TAX_RATE_PERCENT,
    },
    eta: {
      avgSpeedKmh: parsed.ETA_AVG_SPEED_KMH,
      handoffBufferMinutes: parsed.ETA_HANDOFF_BUFFER_MINUTES,
    },
  };
}
