import { AppError, PlatformError } from "@/domain/errors";
import { PLATFORM_INFO, type Platform } from "@/domain/platform";
import type { PrismaClient } from "@/generated/prisma/client";
import { getEnv } from "@/lib/env";
import { getPrisma } from "../db";
import { PrismaQuotaStore } from "../quota/prisma-quota-store";
import { QuotaLedger } from "../quota/quota-ledger";
import { getTokenCipher } from "../security/token-cipher";
import { PrismaSandboxStore } from "./sandbox/prisma-sandbox-store";
import { SandboxAdapter } from "./sandbox/sandbox-adapter";
import { SpotifyAdapter } from "./spotify/spotify-adapter";
import { SpotifyAuthProvider } from "./spotify/spotify-auth";
import { ConnectionTokenProvider } from "./token-provider";
import type { MusicPlatformAdapter, PlatformAuthProvider, RequestPriority } from "./types";
import { YouTubeAdapter } from "./youtube/youtube-adapter";
import { GoogleAuthProvider } from "./youtube/youtube-auth";

/**
 * The only place that knows concrete integrations. Adding a platform means registering its
 * auth provider and adapter here.
 */
export function getAuthProvider(platform: Platform): PlatformAuthProvider | null {
  const env = getEnv();
  switch (platform) {
    case "SPOTIFY":
      return new SpotifyAuthProvider({ clientId: env.SPOTIFY_CLIENT_ID, clientSecret: env.SPOTIFY_CLIENT_SECRET });
    case "YOUTUBE":
      return new GoogleAuthProvider({ clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET });
    default:
      return null;
  }
}

export function redirectUriFor(platform: Platform): string {
  return `${getEnv().APP_URL}/api/auth/${PLATFORM_INFO[platform].slug}/callback`;
}

export function createYouTubeQuotaLedger(prisma: PrismaClient = getPrisma()): QuotaLedger {
  const env = getEnv();
  return new QuotaLedger(new PrismaQuotaStore(prisma), "YOUTUBE", {
    default: { limit: env.YOUTUBE_DAILY_QUOTA_UNITS, reserve: env.YOUTUBE_QUOTA_RESERVE_UNITS },
    search: { limit: env.YOUTUBE_DAILY_SEARCH_CALLS, reserve: env.YOUTUBE_SEARCH_RESERVE_CALLS },
  });
}

export async function createAdapterForConnection(
  connectionId: string,
  options: { priority: RequestPriority; prisma?: PrismaClient },
): Promise<MusicPlatformAdapter> {
  const prisma = options.prisma ?? getPrisma();
  const connection = await prisma.platformConnection.findUnique({ where: { id: connectionId } });
  if (!connection) {
    throw new AppError({ code: "NOT_FOUND", userMessage: "Esta conexão de plataforma não existe mais." });
  }
  if (connection.status !== "ACTIVE") {
    throw new PlatformError({
      platform: connection.platform,
      code: "REAUTH_REQUIRED",
      message: `Connection ${connectionId} is ${connection.status}.`,
    });
  }

  if (connection.isSandbox) {
    if (!getEnv().SANDBOX_MODE || (connection.platform !== "SPOTIFY" && connection.platform !== "YOUTUBE")) {
      throw new AppError({ code: "FORBIDDEN", userMessage: "As conexões simuladas (sandbox) estão desativadas." });
    }
    return new SandboxAdapter(
      connection.platform,
      new PrismaSandboxStore(prisma, connection.id),
      {
        externalAccountId: connection.externalAccountId,
        platformUserId: connection.platformUserId,
        displayName: connection.displayName,
        avatarUrl: connection.avatarUrl,
      },
      { latencyMs: options.priority === "background" ? 120 : 40 },
    );
  }

  const authProvider = getAuthProvider(connection.platform);
  if (!authProvider?.isConfigured()) {
    throw new AppError({ code: "UNSUPPORTED", userMessage: `O ${PLATFORM_INFO[connection.platform].name} não está configurado neste servidor.` });
  }
  const tokens = new ConnectionTokenProvider(prisma, connection.id, authProvider, getTokenCipher());

  switch (connection.platform) {
    case "SPOTIFY":
      return new SpotifyAdapter(tokens);
    case "YOUTUBE":
      return new YouTubeAdapter(tokens, { quota: createYouTubeQuotaLedger(prisma), priority: options.priority });
    default:
      throw new AppError({ code: "UNSUPPORTED", userMessage: "Esta plataforma ainda não é suportada." });
  }
}
