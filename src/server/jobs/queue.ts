import { PgBoss } from "pg-boss";
import { getEnv } from "@/lib/env";
import { logEvent } from "@/lib/logger";

export const QUEUES = {
  migration: "migration-run",
  sync: "sync-run",
  maintenance: "maintenance-tick",
  retention: "data-retention",
} as const;

type QueueName = (typeof QUEUES)[keyof typeof QUEUES];
type QueueOptions = NonNullable<Parameters<PgBoss["createQueue"]>[1]>;

/**
 * "stately" allows at most one queued and one active job per singletonKey, so a migration or
 * sync can never run twice concurrently and repeated enqueues are de-duplicated.
 */
const QUEUE_OPTIONS: Record<QueueName, QueueOptions> = {
  "migration-run": { policy: "stately", retryLimit: 3, retryDelay: 30, retryBackoff: true, expireInSeconds: 4 * 60 * 60 },
  "sync-run": { policy: "stately", retryLimit: 1, retryDelay: 60, expireInSeconds: 60 * 60 },
  "maintenance-tick": { policy: "singleton", retryLimit: 0, expireInSeconds: 10 * 60 },
  "data-retention": { policy: "singleton", retryLimit: 1, expireInSeconds: 60 * 60 },
};

const globalForBoss = globalThis as unknown as { __tunebridgeBoss?: Promise<PgBoss> };

async function ensureQueues(boss: PgBoss): Promise<void> {
  for (const [name, options] of Object.entries(QUEUE_OPTIONS)) {
    if (await boss.getQueue(name)) continue;
    try {
      await boss.createQueue(name, options);
    } catch (error) {
      if (!(await boss.getQueue(name))) throw error; // lost a creation race otherwise
    }
  }
}

/**
 * One pg-boss instance per process. The web process only enqueues (no supervision/cron);
 * the worker process processes jobs and runs schedules.
 */
export function getBoss(role: "web" | "worker" = "web"): Promise<PgBoss> {
  if (!globalForBoss.__tunebridgeBoss) {
    globalForBoss.__tunebridgeBoss = (async () => {
      const boss = new PgBoss({
        connectionString: getEnv().DATABASE_URL,
        schema: "pgboss",
        ...(role === "web" ? { supervise: false, schedule: false } : {}),
      });
      boss.on("error", (error) => logEvent("job.failed", { source: "pg-boss", error }, "error"));
      await boss.start();
      await ensureQueues(boss);
      return boss;
    })().catch((error) => {
      globalForBoss.__tunebridgeBoss = undefined;
      throw error;
    });
  }
  return globalForBoss.__tunebridgeBoss;
}

export async function enqueueMigration(jobId: string, startAfter?: Date): Promise<void> {
  const boss = await getBoss();
  await boss.send(QUEUES.migration, { jobId }, { singletonKey: jobId, ...(startAfter ? { startAfter } : {}) });
}

export async function enqueueSyncRun(syncId: string, startAfter?: Date): Promise<void> {
  const boss = await getBoss();
  await boss.send(QUEUES.sync, { syncId }, { singletonKey: syncId, ...(startAfter ? { startAfter } : {}) });
}
