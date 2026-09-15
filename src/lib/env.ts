import { z } from "zod";

const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);

const optionalString = z.preprocess(emptyToUndefined, z.string().optional());
const boolFlag = (fallback: boolean) =>
  z.preprocess(emptyToUndefined, z.enum(["true", "false"]).optional()).transform((v) => (v === undefined ? fallback : v === "true"));
const int = (fallback: number, min = 0) =>
  z.preprocess(emptyToUndefined, z.coerce.number().int().min(min).optional()).transform((v) => v ?? fallback);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.preprocess(emptyToUndefined, z.url().default("http://127.0.0.1:3000")),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  TOKEN_ENCRYPTION_KEY: z.string().min(1, "TOKEN_ENCRYPTION_KEY is required (openssl rand -base64 32)"),
  TOKEN_ENCRYPTION_KEY_PREVIOUS: optionalString,

  SANDBOX_MODE: boolFlag(false),

  SPOTIFY_CLIENT_ID: optionalString,
  SPOTIFY_CLIENT_SECRET: optionalString,
  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,

  YOUTUBE_DAILY_QUOTA_UNITS: int(10_000, 1),
  YOUTUBE_DAILY_SEARCH_CALLS: int(100, 1),
  YOUTUBE_QUOTA_RESERVE_UNITS: int(500),
  YOUTUBE_SEARCH_RESERVE_CALLS: int(5),

  SYNC_DEFAULT_INTERVAL_MINUTES: int(60, 1),
  SYNC_MIN_INTERVAL_MINUTES: int(15, 1),
  SYNC_SCHEDULER_CRON: z.preprocess(emptyToUndefined, z.string().default("*/5 * * * *")),
  WORKER_MIGRATION_CONCURRENCY: int(2, 1),
  WORKER_SYNC_CONCURRENCY: int(2, 1),

  AI_PROVIDER: z.preprocess(emptyToUndefined, z.enum(["none", "openai"]).default("none")),
  OPENAI_API_KEY: optionalString,
  AI_MODEL: optionalString,
  AI_BASE_URL: z.preprocess(emptyToUndefined, z.url().default("https://api.openai.com/v1")),

  DATA_RETENTION_DAYS: int(30, 1),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

/** Parsed and validated server environment. Lazily evaluated so unit tests don't need a full .env. */
export function getEnv(): Env {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const env = parsed.data;
  // The sandbox must never be reachable in production.
  if (env.NODE_ENV === "production") env.SANDBOX_MODE = false;
  cached = env;
  return env;
}

export function isSpotifyConfigured(env: Env = getEnv()): boolean {
  return Boolean(env.SPOTIFY_CLIENT_ID && env.SPOTIFY_CLIENT_SECRET);
}

export function isGoogleConfigured(env: Env = getEnv()): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

export function isSecureAppUrl(env: Env = getEnv()): boolean {
  return env.APP_URL.startsWith("https://");
}
