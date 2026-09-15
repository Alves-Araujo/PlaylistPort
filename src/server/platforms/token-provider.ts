import { PlatformError } from "@/domain/errors";
import { platformName } from "@/domain/platform";
import type { PrismaClient } from "@/generated/prisma/client";
import type { TokenCipher } from "@/lib/crypto";
import { logEvent } from "@/lib/logger";
import type { AccessTokenProvider, PlatformAuthProvider } from "./types";

const REFRESH_MARGIN_MS = 60_000;
const REFRESH_TRANSACTION_TIMEOUT_MS = 20_000;

/**
 * Supplies decrypted access tokens for a connection and refreshes them when needed.
 * Refreshes are serialized with a Postgres advisory lock so concurrent workers never race
 * (some providers rotate refresh tokens, and a lost update would break the connection).
 */
export class ConnectionTokenProvider implements AccessTokenProvider {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly connectionId: string,
    private readonly authProvider: PlatformAuthProvider,
    private readonly cipher: TokenCipher,
  ) {}

  async getAccessToken(): Promise<string> {
    const connection = await this.prisma.platformConnection.findUniqueOrThrow({
      where: { id: this.connectionId },
      select: { accessTokenEnc: true, tokenExpiresAt: true },
    });
    if (connection.accessTokenEnc && connection.tokenExpiresAt && connection.tokenExpiresAt.getTime() - REFRESH_MARGIN_MS > Date.now()) {
      return this.cipher.decrypt(connection.accessTokenEnc);
    }
    return this.refreshAccessToken();
  }

  async refreshAccessToken(): Promise<string> {
    const requestedAt = Date.now();
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(hashtext(${this.connectionId}))) AS l`;
          const connection = await tx.platformConnection.findUniqueOrThrow({ where: { id: this.connectionId } });

          // Another worker refreshed while we were waiting for the lock.
          if (connection.accessTokenEnc && connection.updatedAt.getTime() >= requestedAt && connection.status === "ACTIVE") {
            return this.cipher.decrypt(connection.accessTokenEnc);
          }
          if (!connection.refreshTokenEnc) {
            throw new PlatformError({ platform: connection.platform, code: "REAUTH_REQUIRED", message: "No refresh token stored." });
          }

          const tokens = await this.authProvider.refresh(this.cipher.decrypt(connection.refreshTokenEnc));
          await tx.platformConnection.update({
            where: { id: this.connectionId },
            data: {
              accessTokenEnc: this.cipher.encrypt(tokens.accessToken),
              // Providers may omit the refresh token on refresh; keep the stored one then.
              ...(tokens.refreshToken ? { refreshTokenEnc: this.cipher.encrypt(tokens.refreshToken) } : {}),
              tokenExpiresAt: tokens.expiresAt,
              status: "ACTIVE",
              lastError: null,
            },
          });
          logEvent("auth.token_refreshed", { connectionId: this.connectionId, platform: connection.platform });
          return tokens.accessToken;
        },
        { timeout: REFRESH_TRANSACTION_TIMEOUT_MS },
      );
    } catch (error) {
      if (error instanceof PlatformError && error.code === "REAUTH_REQUIRED") await this.markReauthRequired(error);
      throw error;
    }
  }

  private async markReauthRequired(error: PlatformError): Promise<void> {
    const connection = await this.prisma.platformConnection.update({
      where: { id: this.connectionId },
      data: { status: "REAUTH_REQUIRED", lastError: error.userMessage, accessTokenEnc: null },
    });
    await this.prisma.notification.create({
      data: {
        userId: connection.userId,
        type: "CONNECTION_REAUTH",
        title: `Reconecte o ${platformName(connection.platform)}`,
        body: `A autorização do ${platformName(connection.platform)} expirou ou foi revogada. Reconecte para manter migrações e sincronizações funcionando.`,
        href: "/connections",
      },
    });
    logEvent("auth.error", { connectionId: this.connectionId, platform: connection.platform, reason: error.reason }, "warn");
  }
}
