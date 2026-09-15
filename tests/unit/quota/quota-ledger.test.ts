import { describe, expect, it } from "vitest";
import { QuotaExceededError } from "@/domain/errors";
import { nextQuotaReset, quotaDayKey } from "@/lib/time";
import { InMemoryQuotaStore, QuotaLedger } from "@/server/quota/quota-ledger";

describe("quota time helpers", () => {
  it("uses the Pacific calendar day", () => {
    expect(quotaDayKey(new Date("2026-09-14T06:59:00Z"))).toBe("2026-09-13");
    expect(quotaDayKey(new Date("2026-09-14T07:00:00Z"))).toBe("2026-09-14");
  });

  it("computes the next reset across DST changes", () => {
    expect(nextQuotaReset(new Date("2026-09-14T12:00:00Z")).toISOString()).toBe("2026-09-15T07:00:00.000Z");
    // DST ends on 2026-11-01 in the US.
    expect(nextQuotaReset(new Date("2026-11-01T12:00:00Z")).toISOString()).toBe("2026-11-02T08:00:00.000Z");
    expect(nextQuotaReset(new Date("2026-03-07T20:00:00Z")).toISOString()).toBe("2026-03-08T08:00:00.000Z");
  });
});

describe("QuotaLedger", () => {
  const clock = { now: () => new Date("2026-09-14T12:00:00Z") };

  it("keeps a reserve for interactive requests", async () => {
    const ledger = new QuotaLedger(new InMemoryQuotaStore(), "YOUTUBE", { default: { limit: 100, reserve: 20 } }, clock);
    await ledger.consume("default", 50, "background");
    await ledger.consume("default", 30, "background");
    await expect(ledger.consume("default", 1, "background")).rejects.toBeInstanceOf(QuotaExceededError);
    await expect(ledger.consume("default", 20, "interactive")).resolves.toBeUndefined();
    await expect(ledger.consume("default", 1, "interactive")).rejects.toMatchObject({
      code: "QUOTA_EXCEEDED",
      resetAt: new Date("2026-09-15T07:00:00Z"),
    });
  });

  it("tracks buckets independently and can be marked exhausted", async () => {
    const ledger = new QuotaLedger(
      new InMemoryQuotaStore(),
      "YOUTUBE",
      { default: { limit: 10_000, reserve: 0 }, search: { limit: 100, reserve: 0 } },
      clock,
    );
    await ledger.consume("search", 1, "background");
    await ledger.markExhausted("default");
    await expect(ledger.consume("default", 1, "interactive")).rejects.toBeInstanceOf(QuotaExceededError);
    await expect(ledger.consume("search", 1, "background")).resolves.toBeUndefined();
    expect(await ledger.usage()).toMatchObject([
      { bucket: "default", used: 10_000, limit: 10_000 },
      { bucket: "search", used: 2, limit: 100 },
    ]);
  });
});
