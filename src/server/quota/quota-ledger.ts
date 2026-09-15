import { QuotaExceededError } from "@/domain/errors";
import type { Platform } from "@/domain/platform";
import { logEvent } from "@/lib/logger";
import { nextQuotaReset, quotaDayKey, systemClock, type Clock } from "@/lib/time";
import type { RequestPriority } from "../platforms/types";

export interface QuotaBucketConfig {
  limit: number;
  /** Units only interactive requests may use. */
  reserve: number;
}

export interface QuotaKey {
  platform: Platform;
  bucket: string;
  day: string;
}

export interface QuotaStore {
  /** Atomically adds `units` if the result stays <= ceiling. Returns false otherwise. */
  tryConsume(key: QuotaKey, units: number, ceiling: number): Promise<boolean>;
  /** Marks the bucket as fully used (the platform reported exhaustion). */
  exhaust(key: QuotaKey, limit: number): Promise<void>;
  getUsage(key: QuotaKey): Promise<number>;
}

export interface QuotaUsage {
  bucket: string;
  used: number;
  limit: number;
  resetsAt: Date;
}

/**
 * Tracks project-wide API quota locally *before* calling the platform, so jobs pause
 * gracefully instead of hammering an exhausted API.
 */
export class QuotaLedger {
  constructor(
    private readonly store: QuotaStore,
    private readonly platform: Platform,
    private readonly buckets: Record<string, QuotaBucketConfig>,
    private readonly clock: Clock = systemClock,
  ) {}

  async consume(bucket: string, units: number, priority: RequestPriority): Promise<void> {
    const config = this.buckets[bucket];
    if (!config) throw new Error(`Unknown quota bucket "${bucket}"`);
    const now = this.clock.now();
    const key = { platform: this.platform, bucket, day: quotaDayKey(now) };
    const ceiling = priority === "background" ? config.limit - config.reserve : config.limit;
    const ok = await this.store.tryConsume(key, units, ceiling);
    if (!ok) {
      const resetAt = nextQuotaReset(now);
      logEvent("api.quota_exceeded", { platform: this.platform, bucket, priority, resetAt }, "warn");
      throw new QuotaExceededError({
        platform: this.platform,
        bucket,
        resetAt,
        message: `Local ${this.platform} quota for bucket "${bucket}" exhausted (${priority}).`,
      });
    }
  }

  async markExhausted(bucket: string): Promise<Date> {
    const config = this.buckets[bucket];
    const now = this.clock.now();
    if (config) await this.store.exhaust({ platform: this.platform, bucket, day: quotaDayKey(now) }, config.limit);
    return nextQuotaReset(now);
  }

  async usage(): Promise<QuotaUsage[]> {
    const now = this.clock.now();
    const day = quotaDayKey(now);
    const resetsAt = nextQuotaReset(now);
    return Promise.all(
      Object.entries(this.buckets).map(async ([bucket, config]) => ({
        bucket,
        used: await this.store.getUsage({ platform: this.platform, bucket, day }),
        limit: config.limit,
        resetsAt,
      })),
    );
  }
}

export class InMemoryQuotaStore implements QuotaStore {
  private readonly usageByKey = new Map<string, number>();

  private id(key: QuotaKey): string {
    return `${key.platform}:${key.bucket}:${key.day}`;
  }

  async tryConsume(key: QuotaKey, units: number, ceiling: number): Promise<boolean> {
    const current = this.usageByKey.get(this.id(key)) ?? 0;
    if (current + units > ceiling) return false;
    this.usageByKey.set(this.id(key), current + units);
    return true;
  }

  async exhaust(key: QuotaKey, limit: number): Promise<void> {
    this.usageByKey.set(this.id(key), limit);
  }

  async getUsage(key: QuotaKey): Promise<number> {
    return this.usageByKey.get(this.id(key)) ?? 0;
  }
}
