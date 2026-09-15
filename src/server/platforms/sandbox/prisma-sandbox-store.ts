import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { createInitialSandboxState, type SandboxState } from "./catalog";
import type { SandboxStore } from "./sandbox-adapter";

function parseState(value: unknown, fallbackPlatform: "SPOTIFY" | "YOUTUBE"): SandboxState {
  if (value && typeof value === "object" && Array.isArray((value as SandboxState).playlists)) return value as SandboxState;
  return createInitialSandboxState(fallbackPlatform);
}

/** Persists sandbox playlists on the connection row so web and worker processes share state. */
export class PrismaSandboxStore implements SandboxStore {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly connectionId: string,
  ) {}

  async read(): Promise<SandboxState> {
    const row = await this.prisma.platformConnection.findUniqueOrThrow({
      where: { id: this.connectionId },
      select: { sandboxState: true, platform: true },
    });
    return parseState(row.sandboxState, row.platform === "YOUTUBE" ? "YOUTUBE" : "SPOTIFY");
  }

  async update<T>(mutate: (state: SandboxState) => T): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ sandboxState: unknown; platform: string }>>`
        SELECT "sandboxState", "platform"::text AS "platform" FROM "PlatformConnection" WHERE "id" = ${this.connectionId} FOR UPDATE`;
      const row = rows[0];
      if (!row) throw new Error("Sandbox connection not found");
      const state = parseState(row.sandboxState, row.platform === "YOUTUBE" ? "YOUTUBE" : "SPOTIFY");
      const result = mutate(state);
      await tx.platformConnection.update({
        where: { id: this.connectionId },
        data: { sandboxState: state as unknown as Prisma.InputJsonValue },
      });
      return result;
    });
  }
}
