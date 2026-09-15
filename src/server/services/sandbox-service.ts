import { AppError } from "@/domain/errors";
import type { NormalizedTrack } from "@/domain/music";
import type { Platform } from "@/domain/platform";
import type { Prisma } from "@/generated/prisma/client";
import { getEnv } from "@/lib/env";
import { getPrisma } from "../db";
import { createAdapterForConnection } from "../platforms/registry";
import { createInitialSandboxState } from "../platforms/sandbox/catalog";
import { SandboxAdapter } from "../platforms/sandbox/sandbox-adapter";
import { getActiveConnection } from "./connection-service";

const SANDBOX_EMAIL = "sandbox@tunebridge.local";

const SANDBOX_NAMES: Record<"SPOTIFY" | "YOUTUBE", string> = {
  SPOTIFY: "Spotify (simulado)",
  YOUTUBE: "YouTube (simulado)",
};

function assertSandboxEnabled(): void {
  if (!getEnv().SANDBOX_MODE) throw new AppError({ code: "FORBIDDEN", userMessage: "O modo sandbox está desativado." });
}

/** Returns the shared local sandbox user, creating it with both simulated platforms connected. */
export async function getOrCreateSandboxUser(): Promise<string> {
  assertSandboxEnabled();
  const prisma = getPrisma();
  const existing = await prisma.user.findFirst({ where: { isSandbox: true, email: SANDBOX_EMAIL } });
  if (existing) return existing.id;
  const user = await prisma.user.create({ data: { name: "Ouvinte Sandbox", email: SANDBOX_EMAIL, isSandbox: true } });
  await connectSandboxPlatform(user.id, "SPOTIFY");
  await connectSandboxPlatform(user.id, "YOUTUBE");
  return user.id;
}

/** Simulated connection: no login page is shown because no real account is involved. */
export async function connectSandboxPlatform(userId: string, platform: Platform): Promise<void> {
  assertSandboxEnabled();
  if (platform !== "SPOTIFY" && platform !== "YOUTUBE") {
    throw new AppError({ code: "UNSUPPORTED", userMessage: "Esta plataforma ainda não tem sandbox." });
  }
  const prisma = getPrisma();
  const externalAccountId = `sandbox-${userId}-${platform.toLowerCase()}`;
  await prisma.platformConnection.upsert({
    where: { userId_platform: { userId, platform } },
    update: { status: "ACTIVE", displayName: SANDBOX_NAMES[platform] },
    create: {
      userId,
      platform,
      externalAccountId,
      platformUserId: externalAccountId,
      displayName: SANDBOX_NAMES[platform],
      scopes: ["sandbox"],
      isSandbox: true,
      sandboxState: createInitialSandboxState(platform) as unknown as Prisma.InputJsonValue,
    },
  });
}

/** Simulates the user editing a playlist directly on the platform (to try out sync locally). */
export async function simulateSandboxChange(
  userId: string,
  platform: Platform,
  playlistId: string,
): Promise<{ action: "added" | "removed"; track: NormalizedTrack }> {
  assertSandboxEnabled();
  const connection = await getActiveConnection(userId, platform);
  if (!connection.isSandbox) throw new AppError({ code: "FORBIDDEN", userMessage: "Só playlists do sandbox podem ser simuladas." });
  const adapter = await createAdapterForConnection(connection.id, { priority: "interactive" });
  if (!(adapter instanceof SandboxAdapter)) throw new AppError({ code: "FORBIDDEN" });
  return adapter.simulateUserChange(playlistId);
}
