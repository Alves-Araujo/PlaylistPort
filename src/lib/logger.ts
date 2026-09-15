import pino, { type Logger } from "pino";

/** Keys whose values must never reach logs. Matching is case-insensitive and substring based. */
const SENSITIVE_KEY_PATTERN =
  /(token|secret|password|authorization|cookie|code_verifier|verifier|api[-_]?key|client_secret)/i;

const MAX_STRING_LENGTH = 2_000;
const MAX_DEPTH = 6;

export const REDACTED = "[REDACTED]";

export type LogEvent =
  | "migration.started"
  | "migration.completed"
  | "migration.paused"
  | "migration.failed"
  | "migration.item_failed"
  | "track.matched"
  | "track.unmatched"
  | "sync.started"
  | "sync.completed"
  | "sync.skipped"
  | "sync.failed"
  | "sync.operation_applied"
  | "sync.operation_failed"
  | "api.error"
  | "api.retry"
  | "api.rate_limited"
  | "api.quota_exceeded"
  | "auth.connected"
  | "auth.disconnected"
  | "auth.error"
  | "auth.token_refreshed"
  | "ai.disambiguation"
  | "ai.error"
  | "job.failed"
  | "worker.started"
  | "worker.stopped"
  | "retention.completed";

/**
 * Deep-copies a value, replacing sensitive fields and serializing errors.
 * Applied to every structured field before logging (defense in depth on top of pino redaction).
 */
export function sanitizeForLog(value: unknown, depth = 0): unknown {
  if (value == null) return value;
  if (depth > MAX_DEPTH) return "[Truncated]";
  if (typeof value === "string") {
    return value.length > MAX_STRING_LENGTH ? `${value.slice(0, MAX_STRING_LENGTH)}…` : value;
  }
  if (typeof value !== "object") return value;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) {
    const err = value as Error & { code?: unknown; status?: unknown; reason?: unknown; platform?: unknown };
    return {
      name: err.name,
      message: sanitizeForLog(err.message, depth + 1),
      code: err.code,
      status: err.status,
      reason: err.reason,
      platform: err.platform,
    };
  }
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => sanitizeForLog(v, depth + 1));

  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    output[key] = SENSITIVE_KEY_PATTERN.test(key) ? REDACTED : sanitizeForLog(entry, depth + 1);
  }
  return output;
}

function createLogger(): Logger {
  return pino({
    level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === "test" ? "silent" : "info"),
    base: { service: process.env.SERVICE_NAME ?? "playlistport" },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: [
        "accessToken",
        "refreshToken",
        "*.accessToken",
        "*.refreshToken",
        "access_token",
        "refresh_token",
        "*.access_token",
        "*.refresh_token",
        "headers.authorization",
        "*.headers.authorization",
        "password",
        "*.password",
      ],
      censor: REDACTED,
    },
  });
}

const globalForLogger = globalThis as unknown as { __tunebridgeLogger?: Logger };

export const logger: Logger = globalForLogger.__tunebridgeLogger ?? createLogger();
globalForLogger.__tunebridgeLogger = logger;

type Level = "debug" | "info" | "warn" | "error";

export function logEvent(event: LogEvent, fields: Record<string, unknown> = {}, level: Level = "info"): void {
  const safe = sanitizeForLog(fields) as Record<string, unknown>;
  logger[level]({ event, ...safe }, event);
}
