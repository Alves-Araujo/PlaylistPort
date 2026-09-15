import type { NormalizedTrack } from "@/domain/music";
import type { Platform } from "@/domain/platform";
import type { PrismaClient, Track } from "@/generated/prisma/client";
import { addDays, systemClock, type Clock } from "@/lib/time";
import type { CachedMapping, MappingCache, MatchMethod } from "./track-matcher";

const NON_YOUTUBE_MAPPING_TTL_DAYS = 180;

export function trackRowToNormalized(row: Track): NormalizedTrack {
  return {
    platform: row.platform,
    externalId: row.externalId,
    uri: row.uri,
    title: row.title,
    artists: row.artists,
    album: row.album,
    durationMs: row.durationMs,
    isrc: row.isrc,
  };
}

function mappingScope(userId: string | null): string {
  return userId ? `user:${userId}` : "global";
}

/**
 * Persistent mapping cache. Global entries (high-confidence automatic matches) save API calls
 * across users — critical with YouTube's 100 searches/day. Entries involving YouTube expire
 * within the 30-day storage limit of the YouTube API Services policies.
 */
export class PrismaMappingCache implements MappingCache {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly youtubeRetentionDays: number,
    private readonly clock: Clock = systemClock,
  ) {}

  async upsertTrack(track: NormalizedTrack): Promise<Track> {
    const data = {
      uri: track.uri ?? null,
      title: track.title,
      artists: track.artists,
      album: track.album ?? null,
      durationMs: track.durationMs ?? null,
      isrc: track.isrc ?? null,
      fetchedAt: this.clock.now(),
    };
    return this.prisma.track.upsert({
      where: { platform_externalId: { platform: track.platform, externalId: track.externalId } },
      create: { platform: track.platform, externalId: track.externalId, ...data },
      update: data,
    });
  }

  async find(source: NormalizedTrack, targetPlatform: Platform, userId: string | null): Promise<CachedMapping | null> {
    const sourceRow = await this.prisma.track.findUnique({
      where: { platform_externalId: { platform: source.platform, externalId: source.externalId } },
      select: { id: true },
    });
    if (!sourceRow) return null;

    const scopes = userId ? [mappingScope(userId), "global"] : ["global"];
    const mappings = await this.prisma.trackMapping.findMany({
      where: { sourceTrackId: sourceRow.id, targetPlatform, scope: { in: scopes }, expiresAt: { gt: this.clock.now() } },
      include: { targetTrack: true },
    });
    const personal = mappings.find((m) => m.scope !== "global");
    const global = mappings.find((m) => m.scope === "global");

    let chosen = personal && personal.status !== "REJECTED" ? personal : global;
    if (personal?.status === "REJECTED" && global?.targetTrackId === personal.targetTrackId) chosen = undefined;
    if (!chosen) return null;

    return {
      target: trackRowToNormalized(chosen.targetTrack),
      score: chosen.score,
      method: chosen.method,
      confirmedByUser: chosen.status === "CONFIRMED",
    };
  }

  async save(input: {
    source: NormalizedTrack;
    target: NormalizedTrack;
    score: number;
    method: MatchMethod;
    userId: string | null;
    confirmedByUser: boolean;
  }): Promise<void> {
    const [source, target] = await Promise.all([this.upsertTrack(input.source), this.upsertTrack(input.target)]);
    const involvesYouTube = input.source.platform === "YOUTUBE" || input.target.platform === "YOUTUBE";
    const expiresAt = addDays(this.clock.now(), involvesYouTube ? this.youtubeRetentionDays : NON_YOUTUBE_MAPPING_TTL_DAYS);
    const scope = mappingScope(input.userId);
    const data = {
      targetTrackId: target.id,
      score: input.score,
      method: input.method,
      status: input.confirmedByUser ? ("CONFIRMED" as const) : ("AUTO" as const),
      expiresAt,
    };
    await this.prisma.trackMapping.upsert({
      where: { sourceTrackId_targetPlatform_scope: { sourceTrackId: source.id, targetPlatform: input.target.platform, scope } },
      create: { sourceTrackId: source.id, targetPlatform: input.target.platform, scope, userId: input.userId, ...data },
      update: data,
    });
  }

  async reject(input: { source: NormalizedTrack; target: NormalizedTrack; userId: string }): Promise<void> {
    const [source, target] = await Promise.all([this.upsertTrack(input.source), this.upsertTrack(input.target)]);
    const scope = mappingScope(input.userId);
    const data = { targetTrackId: target.id, score: 0, method: "USER" as const, status: "REJECTED" as const, expiresAt: addDays(this.clock.now(), NON_YOUTUBE_MAPPING_TTL_DAYS) };
    await this.prisma.trackMapping.upsert({
      where: { sourceTrackId_targetPlatform_scope: { sourceTrackId: source.id, targetPlatform: input.target.platform, scope } },
      create: { sourceTrackId: source.id, targetPlatform: input.target.platform, scope, userId: input.userId, ...data },
      update: data,
    });
  }
}
