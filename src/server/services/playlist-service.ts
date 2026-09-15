import { AppError, isAppError } from "@/domain/errors";
import type { PlaylistSummary } from "@/domain/music";
import type { Platform } from "@/domain/platform";
import type { PlaylistDetailDto, PlaylistListDto } from "@/lib/api-types";
import { logEvent } from "@/lib/logger";
import { getPrisma } from "../db";
import { createAdapterForConnection } from "../platforms/registry";
import { getActiveConnection } from "./connection-service";

async function cachePlaylists(connectionId: string, platform: Platform, playlists: PlaylistSummary[]): Promise<void> {
  const prisma = getPrisma();
  const now = new Date();
  await prisma.$transaction([
    prisma.playlist.deleteMany({ where: { connectionId, externalId: { notIn: playlists.map((p) => p.externalId) } } }),
    ...playlists.map((p) => {
      const data = {
        name: p.name,
        description: p.description ?? null,
        imageUrl: p.imageUrl ?? null,
        trackCount: p.trackCount,
        visibility: p.visibility,
        isOwner: p.isOwner,
        canEdit: p.canEdit,
        canReadItems: p.canReadItems,
        snapshotToken: p.snapshotToken ?? null,
        url: p.url ?? null,
        fetchedAt: now,
      };
      return prisma.playlist.upsert({
        where: { connectionId_externalId: { connectionId, externalId: p.externalId } },
        create: { connectionId, platform, externalId: p.externalId, ...data },
        update: data,
      });
    }),
  ]);
}

/**
 * Lists the user's playlists from the platform. If the platform is unavailable or out of quota,
 * falls back to the last cached listing so the UI stays usable.
 */
export async function listPlaylists(userId: string, platform: Platform): Promise<PlaylistListDto> {
  const connection = await getActiveConnection(userId, platform);
  try {
    const adapter = await createAdapterForConnection(connection.id, { priority: "interactive" });
    const playlists = await adapter.getPlaylists();
    await cachePlaylists(connection.id, platform, playlists);
    return { playlists, stale: false, notice: null };
  } catch (error) {
    const recoverable = isAppError(error) && ["QUOTA_EXCEEDED", "RATE_LIMITED", "UNAVAILABLE"].includes(error.code);
    if (!recoverable) throw error;
    logEvent("api.error", { platform, userId, phase: "listPlaylists", error }, "warn");
    const cached = await getPrisma().playlist.findMany({ where: { connectionId: connection.id }, orderBy: { name: "asc" } });
    return {
      stale: true,
      notice: (error as AppError).userMessage,
      playlists: cached.map((p) => ({
        platform,
        externalId: p.externalId,
        name: p.name,
        description: p.description,
        imageUrl: p.imageUrl,
        trackCount: p.trackCount,
        isOwner: p.isOwner,
        canEdit: p.canEdit,
        canReadItems: p.canReadItems,
        visibility: p.visibility,
        snapshotToken: p.snapshotToken,
        url: p.url,
      })),
    };
  }
}

export async function getPlaylistDetail(userId: string, platform: Platform, playlistId: string): Promise<PlaylistDetailDto> {
  const connection = await getActiveConnection(userId, platform);
  const adapter = await createAdapterForConnection(connection.id, { priority: "interactive" });
  const playlist = await adapter.getPlaylist(playlistId);
  if (!playlist.canReadItems) {
    throw new AppError({
      code: "FORBIDDEN",
      userMessage: "As faixas desta playlist não podem ser lidas. O Spotify só permite que apps leiam playlists que você criou ou em que colabora.",
    });
  }
  const tracks = await adapter.getPlaylistTracks(playlistId);
  return { playlist, tracks };
}
