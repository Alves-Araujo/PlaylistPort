import { AppError } from "@/domain/errors";
import type { PlatformAccount } from "@/domain/music";
import { PLATFORM_INFO, PLATFORMS, type Platform } from "@/domain/platform";
import type { PlatformConnection } from "@/generated/prisma/client";
import type { PlatformDto } from "@/lib/api-types";
import { APP_NAME } from "@/lib/brand";
import { getEnv } from "@/lib/env";
import { logEvent } from "@/lib/logger";
import { getPrisma } from "../db";
import { getAuthProvider } from "../platforms/registry";
import type { OAuthTokens } from "../platforms/types";
import { getTokenCipher } from "../security/token-cipher";
import { toConnectionDto } from "./dto";

export async function getPlatformsForUser(user: { id: string; isSandbox: boolean } | null): Promise<PlatformDto[]> {
  const connections = user ? await getPrisma().platformConnection.findMany({ where: { userId: user.id } }) : [];
  const env = getEnv();
  return PLATFORMS.map((platform) => {
    const info = PLATFORM_INFO[platform];
    const connection = connections.find((c) => c.platform === platform);
    const configured = info.available && ((user?.isSandbox && env.SANDBOX_MODE) || Boolean(getAuthProvider(platform)?.isConfigured()));
    return { ...info, configured, connection: connection ? toConnectionDto(connection) : null };
  });
}

export async function getActiveConnection(userId: string, platform: Platform): Promise<PlatformConnection> {
  const connection = await getPrisma().platformConnection.findUnique({ where: { userId_platform: { userId, platform } } });
  const name = PLATFORM_INFO[platform].name;
  if (!connection) throw new AppError({ code: "NOT_FOUND", userMessage: `Conecte o ${name} primeiro.` });
  if (connection.status !== "ACTIVE") {
    throw new AppError({ code: "REAUTH_REQUIRED", userMessage: `Reconecte o ${name} para continuar.` });
  }
  return connection;
}

/**
 * Creates or refreshes a connection after OAuth. Returns the user id that owns it.
 * A platform account can only belong to one user; a user has at most one account per platform.
 */
export async function linkConnection(input: {
  platform: Platform;
  account: PlatformAccount;
  tokens: OAuthTokens;
  currentUserId: string | null;
}): Promise<string> {
  const prisma = getPrisma();
  const cipher = getTokenCipher();
  const { platform, account, tokens } = input;
  const name = PLATFORM_INFO[platform].name;

  const existing = await prisma.platformConnection.findUnique({
    where: { platform_externalAccountId_isSandbox: { platform, externalAccountId: account.externalAccountId, isSandbox: false } },
  });
  if (existing && input.currentUserId && existing.userId !== input.currentUserId) {
    throw new AppError({ code: "CONFLICT", userMessage: `Esta conta do ${name} já está conectada a outra conta do ${APP_NAME}.` });
  }

  const tokenData = {
    accessTokenEnc: cipher.encrypt(tokens.accessToken),
    refreshTokenEnc: tokens.refreshToken ? cipher.encrypt(tokens.refreshToken) : (existing?.refreshTokenEnc ?? null),
    tokenExpiresAt: tokens.expiresAt,
    scopes: tokens.scopes,
    status: "ACTIVE" as const,
    lastError: null,
    displayName: account.displayName,
    avatarUrl: account.avatarUrl ?? null,
    platformUserId: account.platformUserId,
  };

  if (existing) {
    await prisma.platformConnection.update({ where: { id: existing.id }, data: tokenData });
    return existing.userId;
  }

  let userId = input.currentUserId;
  if (userId) {
    const other = await prisma.platformConnection.findUnique({ where: { userId_platform: { userId, platform } } });
    if (other) {
      throw new AppError({ code: "CONFLICT", userMessage: `Desconecte sua conta atual do ${name} antes de conectar outra.` });
    }
  } else {
    const user = await prisma.user.create({
      data: { name: account.displayName, email: account.email ?? null, avatarUrl: account.avatarUrl ?? null },
    });
    userId = user.id;
  }

  await prisma.platformConnection.create({
    data: { userId, platform, externalAccountId: account.externalAccountId, isSandbox: false, ...tokenData },
  });
  return userId;
}

export interface DisconnectResult {
  revokedAtProvider: boolean;
  manualRevocationUrl: string | null;
}

/**
 * Revokes the grant (when the provider supports it) and deletes every piece of data obtained
 * through the connection — required by both the Spotify Developer Policy and the YouTube API
 * Services policies.
 */
export async function disconnectPlatform(userId: string, platform: Platform): Promise<DisconnectResult> {
  const prisma = getPrisma();
  const connection = await prisma.platformConnection.findUnique({ where: { userId_platform: { userId, platform } } });
  if (!connection) throw new AppError({ code: "NOT_FOUND", userMessage: "Esta plataforma não está conectada." });

  let revokedAtProvider = false;
  if (!connection.isSandbox) {
    try {
      const cipher = getTokenCipher();
      const result = await getAuthProvider(platform)?.revoke({
        accessToken: connection.accessTokenEnc ? cipher.decrypt(connection.accessTokenEnc) : null,
        refreshToken: connection.refreshTokenEnc ? cipher.decrypt(connection.refreshTokenEnc) : null,
      });
      revokedAtProvider = Boolean(result?.revoked);
    } catch (error) {
      logEvent("auth.error", { platform, userId, phase: "revoke", error }, "warn");
    }
  }

  await prisma.$transaction(async (tx) => {
    const jobs = await tx.migrationJob.findMany({
      where: { OR: [{ sourceConnectionId: connection.id }, { targetConnectionId: connection.id }] },
      select: { id: true },
    });
    const jobIds = jobs.map((j) => j.id);
    await tx.migrationJob.updateMany({
      where: { id: { in: jobIds }, status: { in: ["QUEUED", "RUNNING", "WAITING_QUOTA"] } },
      data: { status: "CANCELLED", errorCode: "NOT_FOUND", errorMessage: "Uma plataforma conectada foi removida." },
    });
    await tx.migrationItem.deleteMany({ where: { jobId: { in: jobIds } } });
    await tx.migrationJob.updateMany({ where: { sourceConnectionId: connection.id }, data: { sourcePlaylistName: "Playlist removida" } });
    await tx.migrationJob.updateMany({ where: { targetConnectionId: connection.id }, data: { targetPlaylistName: "Playlist removida" } });
    await tx.trackMapping.deleteMany({ where: { userId, OR: [{ targetPlatform: platform }, { sourceTrack: { platform } }] } });
    // Cascades: cached playlists, syncs (with their ledger, events and history).
    await tx.platformConnection.delete({ where: { id: connection.id } });
  });

  logEvent("auth.disconnected", { platform, userId, revokedAtProvider });
  const manualRevocationUrl = connection.isSandbox
    ? null
    : platform === "SPOTIFY"
      ? "https://www.spotify.com/account/apps/"
      : "https://myaccount.google.com/permissions";
  return { revokedAtProvider, manualRevocationUrl };
}
