import { z } from "zod";
import { AppError } from "@/domain/errors";
import type { NormalizedTrack } from "@/domain/music";
import { PLATFORMS, platformName } from "@/domain/platform";
import type { MigrationDetailDto, MigrationJobDto } from "@/lib/api-types";
import { getEnv } from "@/lib/env";
import { getPrisma } from "../db";
import { enqueueMigration } from "../jobs/queue";
import { PrismaMappingCache } from "../matching/prisma-mapping-cache";
import { scoreCandidate } from "../matching/scorer";
import { summarizeCountersFor } from "../migration/summary";
import type { StoredCandidate } from "../migration/types";
import { createAdapterForConnection } from "../platforms/registry";
import { getActiveConnection } from "./connection-service";
import { toMigrationItemDto, toMigrationJobDto } from "./dto";

const visibility = z.enum(["PUBLIC", "UNLISTED", "PRIVATE"]);
const platform = z.enum(PLATFORMS);

export const createMigrationSchema = z
  .object({
    sourcePlatform: platform,
    sourcePlaylistId: z.string().min(1),
    targetPlatform: platform,
    target: z.discriminatedUnion("mode", [
      z.object({
        mode: z.literal("NEW"),
        name: z.string().trim().min(1, "Give the playlist a name.").max(150),
        description: z.string().trim().max(1000).nullish(),
        visibility,
      }),
      z.object({ mode: z.literal("EXISTING"), playlistId: z.string().min(1) }),
    ]),
  })
  .refine((v) => v.sourcePlatform !== v.targetPlatform, {
    message: "Choose a different destination platform.",
    path: ["targetPlatform"],
  });

export type CreateMigrationInput = z.infer<typeof createMigrationSchema>;

export const resolveItemSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm"), candidateId: z.string().min(1) }),
  z.object({ action: z.literal("link"), url: z.string().trim().min(1) }),
  z.object({ action: z.literal("skip") }),
]);

const ACTIVE_STATUSES = ["QUEUED", "RUNNING", "WAITING_QUOTA"] as const;

export async function createMigration(userId: string, input: CreateMigrationInput): Promise<MigrationJobDto> {
  const prisma = getPrisma();
  const [source, target] = await Promise.all([
    getActiveConnection(userId, input.sourcePlatform),
    getActiveConnection(userId, input.targetPlatform),
  ]);

  const sourceAdapter = await createAdapterForConnection(source.id, { priority: "interactive" });
  const playlist = await sourceAdapter.getPlaylist(input.sourcePlaylistId);
  if (!playlist.canReadItems) {
    throw new AppError({
      code: "FORBIDDEN",
      userMessage: `${platformName(input.sourcePlatform)} doesn't let apps read this playlist. Only playlists you own or collaborate on can be migrated.`,
    });
  }

  let targetPlaylistId: string | null = null;
  let targetPlaylistName = playlist.name;
  if (input.target.mode === "EXISTING") {
    const targetAdapter = await createAdapterForConnection(target.id, { priority: "interactive" });
    const destination = await targetAdapter.getPlaylist(input.target.playlistId);
    if (!destination.canEdit) {
      throw new AppError({ code: "FORBIDDEN", userMessage: "You can't add tracks to that destination playlist." });
    }
    targetPlaylistId = destination.externalId;
    targetPlaylistName = destination.name;
  } else {
    targetPlaylistName = input.target.name;
  }

  const duplicate = await prisma.migrationJob.findFirst({
    where: { userId, sourcePlaylistId: input.sourcePlaylistId, targetPlatform: input.targetPlatform, status: { in: [...ACTIVE_STATUSES] } },
  });
  if (duplicate) {
    throw new AppError({
      code: "CONFLICT",
      userMessage: "This playlist is already being migrated to that platform.",
      details: { migrationId: duplicate.id },
    });
  }

  const job = await prisma.migrationJob.create({
    data: {
      userId,
      sourceConnectionId: source.id,
      targetConnectionId: target.id,
      sourcePlatform: input.sourcePlatform,
      targetPlatform: input.targetPlatform,
      sourcePlaylistId: playlist.externalId,
      sourcePlaylistName: playlist.name,
      targetMode: input.target.mode,
      targetPlaylistId,
      targetPlaylistName,
      targetDescription: input.target.mode === "NEW" ? (input.target.description ?? null) : null,
      targetVisibility: input.target.mode === "NEW" ? input.target.visibility : "PRIVATE",
      totalTracks: playlist.trackCount,
    },
  });
  await enqueueMigration(job.id);
  return toMigrationJobDto(job, target.isSandbox);
}

async function loadOwnedJob(userId: string, jobId: string) {
  const job = await getPrisma().migrationJob.findFirst({ where: { id: jobId, userId }, include: { targetConnection: true } });
  if (!job) throw new AppError({ code: "NOT_FOUND", userMessage: "Migration not found." });
  return job;
}

export async function getMigration(userId: string, jobId: string): Promise<MigrationDetailDto> {
  const job = await loadOwnedJob(userId, jobId);
  const items = await getPrisma().migrationItem.findMany({ where: { jobId }, orderBy: { position: "asc" } });
  return { job: toMigrationJobDto(job, job.targetConnection?.isSandbox ?? false), items: items.map(toMigrationItemDto) };
}

export async function listMigrations(userId: string, limit = 50): Promise<MigrationJobDto[]> {
  const jobs = await getPrisma().migrationJob.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: limit,
    include: { targetConnection: { select: { isSandbox: true } } },
  });
  return jobs.map((job) => toMigrationJobDto(job, job.targetConnection?.isSandbox ?? false));
}

export async function cancelMigration(userId: string, jobId: string): Promise<MigrationJobDto> {
  const job = await loadOwnedJob(userId, jobId);
  if (!(ACTIVE_STATUSES as readonly string[]).includes(job.status)) {
    throw new AppError({ code: "CONFLICT", userMessage: "Only migrations in progress can be cancelled." });
  }
  const updated = await getPrisma().migrationJob.update({
    where: { id: jobId },
    data: { status: "CANCELLED", completedAt: new Date(), resumeAt: null },
  });
  return toMigrationJobDto(updated, job.targetConnection?.isSandbox ?? false);
}

export async function retryMigration(userId: string, jobId: string): Promise<MigrationJobDto> {
  const job = await loadOwnedJob(userId, jobId);
  if (job.status !== "FAILED" && job.status !== "CANCELLED") {
    throw new AppError({ code: "CONFLICT", userMessage: "Only failed or cancelled migrations can be retried." });
  }
  const prisma = getPrisma();
  await prisma.migrationItem.updateMany({ where: { jobId, status: "FAILED" }, data: { status: "PENDING", errorCode: null, errorMessage: null } });
  const updated = await prisma.migrationJob.update({
    where: { id: jobId },
    data: { status: "QUEUED", runCount: 0, errorCode: null, errorMessage: null, completedAt: null, resumeAt: null },
  });
  await enqueueMigration(jobId);
  return toMigrationJobDto(updated, job.targetConnection?.isSandbox ?? false);
}

/** Applies the user's decision for a track that needed review (or wasn't found). */
export async function resolveMigrationItem(
  userId: string,
  jobId: string,
  itemId: string,
  decision: z.infer<typeof resolveItemSchema>,
): Promise<MigrationDetailDto> {
  const prisma = getPrisma();
  const job = await loadOwnedJob(userId, jobId);
  const item = await prisma.migrationItem.findFirst({ where: { id: itemId, jobId } });
  if (!item) throw new AppError({ code: "NOT_FOUND", userMessage: "Track not found in this migration." });
  if (!["NEEDS_REVIEW", "NOT_FOUND", "FAILED", "SKIPPED"].includes(item.status)) {
    throw new AppError({ code: "CONFLICT", userMessage: "This track was already handled." });
  }

  const source = item.sourceTrack as unknown as NormalizedTrack;

  if (decision.action === "skip") {
    await prisma.migrationItem.update({ where: { id: itemId }, data: { status: "SKIPPED" } });
  } else {
    let target: NormalizedTrack | null = null;
    let score: number | null = null;

    if (decision.action === "confirm") {
      const candidates = (item.candidates as unknown as StoredCandidate[] | null) ?? [];
      const chosen = candidates.find((c) => c.track.externalId === decision.candidateId);
      if (!chosen) throw new AppError({ code: "VALIDATION", userMessage: "That option is no longer available." });
      target = chosen.track;
      score = chosen.score;
    } else {
      if (!job.targetConnectionId) throw new AppError({ code: "NOT_FOUND", userMessage: "The destination platform was disconnected." });
      const adapter = await createAdapterForConnection(job.targetConnectionId, { priority: "interactive" });
      const externalId = adapter.parseTrackUrl(decision.url);
      if (!externalId) {
        throw new AppError({ code: "VALIDATION", userMessage: `Paste a ${platformName(job.targetPlatform)} track link.` });
      }
      target = await adapter.getTrack(externalId);
      if (!target) throw new AppError({ code: "NOT_FOUND", userMessage: "We couldn't find that track." });
      score = scoreCandidate(source, target).score;
    }

    await prisma.migrationItem.update({
      where: { id: itemId },
      data: {
        status: "MATCHED",
        matchMethod: "USER",
        matchScore: score,
        targetTrack: target as unknown as object,
        errorCode: null,
        errorMessage: null,
      },
    });
    await new PrismaMappingCache(prisma, getEnv().DATA_RETENTION_DAYS).save({
      source,
      target,
      score: score ?? 0,
      method: "USER",
      userId,
      confirmedByUser: true,
    });
  }

  const counters = await summarizeCountersFor(prisma, jobId);
  const needsRun = decision.action !== "skip";
  await prisma.migrationJob.update({
    where: { id: jobId },
    data: {
      ...counters,
      ...(needsRun && job.status === "COMPLETED" ? { status: "QUEUED", completedAt: null } : {}),
    },
  });
  if (needsRun) await enqueueMigration(jobId);
  return getMigration(userId, jobId);
}
