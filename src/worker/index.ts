/**
 * Background worker: processes migrations and sync cycles, schedules due syncs and enforces
 * data retention. Run with `npm run worker` (separately from the Next.js server).
 */
import { getEnv } from "@/lib/env";
import { logEvent } from "@/lib/logger";
import { getPrisma } from "@/server/db";
import { processMigrationJob, processSyncRun, recoverStalledMigrations, scheduleDueSyncs } from "@/server/jobs/handlers";
import { QUEUES, getBoss } from "@/server/jobs/queue";
import { runDataRetention } from "@/server/jobs/retention";

async function main(): Promise<void> {
  const env = getEnv();
  const boss = await getBoss("worker");

  await boss.work<{ jobId: string }>(QUEUES.migration, { localConcurrency: env.WORKER_MIGRATION_CONCURRENCY }, async ([job]) => {
    if (job) await processMigrationJob(job.data.jobId);
  });

  await boss.work<{ syncId: string }>(QUEUES.sync, { localConcurrency: env.WORKER_SYNC_CONCURRENCY }, async ([job]) => {
    if (job) await processSyncRun(job.data.syncId);
  });

  await boss.work(QUEUES.maintenance, async () => {
    const [syncs, migrations] = await Promise.all([scheduleDueSyncs(), recoverStalledMigrations()]);
    return { syncs, migrations };
  });

  await boss.work(QUEUES.retention, async () => runDataRetention(getPrisma(), env.DATA_RETENTION_DAYS));

  await boss.schedule(QUEUES.maintenance, env.SYNC_SCHEDULER_CRON);
  await boss.schedule(QUEUES.retention, "17 3 * * *");
  // Pick up due work right away instead of waiting for the first cron tick.
  await Promise.all([scheduleDueSyncs(), recoverStalledMigrations()]);

  logEvent("worker.started", {
    migrationConcurrency: env.WORKER_MIGRATION_CONCURRENCY,
    syncConcurrency: env.WORKER_SYNC_CONCURRENCY,
    schedulerCron: env.SYNC_SCHEDULER_CRON,
    sandbox: env.SANDBOX_MODE,
  });

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    logEvent("worker.stopped", { signal });
    await boss.stop({ graceful: true, timeout: 30_000 });
    await getPrisma().$disconnect();
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((error: unknown) => {
  logEvent("job.failed", { phase: "worker-start", error }, "error");
  process.exit(1);
});
