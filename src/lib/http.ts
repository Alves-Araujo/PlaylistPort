import { PlatformError } from "@/domain/errors";
import type { Platform } from "@/domain/platform";
import { sleep as defaultSleep } from "./async";
import { logEvent } from "./logger";

type QueryValue = string | number | boolean | null | undefined;

export interface HttpRequest {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  url: string;
  query?: Record<string, QueryValue>;
  headers?: Record<string, string>;
  json?: unknown;
  form?: Record<string, string>;
  signal?: AbortSignal;
  /** Name of the operation, used only for logging. */
  operation?: string;
}

export interface HttpResponse<T> {
  status: number;
  headers: Headers;
  data: T;
}

export interface RetryPolicy {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
  /** A Retry-After longer than this is not waited in-process; the error is surfaced so the job can be rescheduled. */
  maxRetryAfterMs: number;
}

export const DEFAULT_RETRY_POLICY: RetryPolicy = {
  maxAttempts: 4,
  baseDelayMs: 500,
  maxDelayMs: 15_000,
  maxRetryAfterMs: 60_000,
};

export type ErrorClassifier = (status: number, body: unknown, headers: Headers) => PlatformError;

export interface HttpClientOptions {
  platform: Platform;
  classifyError: ErrorClassifier;
  retry?: Partial<RetryPolicy>;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

export function buildUrl(url: string, query?: Record<string, QueryValue>): string {
  if (!query) return url;
  const target = new URL(url);
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null) target.searchParams.set(key, String(value));
  }
  return target.toString();
}

/** Parses a Retry-After header (delta-seconds or HTTP-date) into milliseconds. */
export function parseRetryAfter(value: string | null, now: number = Date.now()): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

/** Exponential backoff with full jitter. `attempt` starts at 1. */
export function computeBackoffDelay(attempt: number, policy: RetryPolicy, random: () => number = Math.random): number {
  const ceiling = Math.min(policy.maxDelayMs, policy.baseDelayMs * 2 ** (attempt - 1));
  return Math.round(random() * ceiling);
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export class HttpClient {
  private readonly policy: RetryPolicy;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;

  constructor(private readonly options: HttpClientOptions) {
    this.policy = { ...DEFAULT_RETRY_POLICY, ...options.retry };
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.sleep = options.sleep ?? ((ms) => defaultSleep(ms));
    this.random = options.random ?? Math.random;
  }

  async request<T>(req: HttpRequest): Promise<HttpResponse<T>> {
    const url = buildUrl(req.url, req.query);
    const headers: Record<string, string> = { Accept: "application/json", ...req.headers };
    let body: string | undefined;
    if (req.json !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(req.json);
    } else if (req.form) {
      headers["Content-Type"] = "application/x-www-form-urlencoded";
      body = new URLSearchParams(req.form).toString();
    }

    for (let attempt = 1; ; attempt++) {
      let error: PlatformError;
      try {
        const signals = [AbortSignal.timeout(this.options.timeoutMs ?? 20_000)];
        if (req.signal) signals.push(req.signal);
        const response = await this.fetchImpl(url, {
          method: req.method ?? "GET",
          headers,
          body,
          signal: AbortSignal.any(signals),
        });
        const data = await readBody(response);
        if (response.ok) {
          return { status: response.status, headers: response.headers, data: data as T };
        }
        error = this.options.classifyError(response.status, data, response.headers);
      } catch (caught) {
        if (req.signal?.aborted) throw caught;
        if (caught instanceof PlatformError) throw caught;
        error = new PlatformError({
          platform: this.options.platform,
          code: "UNAVAILABLE",
          message: `Network error calling ${this.options.platform}: ${caught instanceof Error ? caught.message : String(caught)}`,
          cause: caught,
        });
      }

      const canRetry = error.retryable && attempt < this.policy.maxAttempts;
      const delay = error.retryAfterMs ?? computeBackoffDelay(attempt, this.policy, this.random);
      if (!canRetry || delay > this.policy.maxRetryAfterMs) {
        logEvent(
          error.code === "RATE_LIMITED" ? "api.rate_limited" : "api.error",
          { platform: this.options.platform, operation: req.operation, status: error.status, code: error.code, reason: error.reason, attempt },
          error.code === "RATE_LIMITED" ? "warn" : "error",
        );
        throw error;
      }

      logEvent(
        "api.retry",
        { platform: this.options.platform, operation: req.operation, status: error.status, code: error.code, attempt, delayMs: delay },
        "warn",
      );
      await this.sleep(delay);
    }
  }
}
