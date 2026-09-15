import { z } from "zod";
import { AppError } from "@/domain/errors";
import type { NotificationDto, QuotaUsageDto } from "@/lib/api-types";
import { getEnv } from "@/lib/env";
import { logEvent } from "@/lib/logger";
import { AI_DATA_POLICIES } from "../ai/policy";
import { getPrisma } from "../db";
import { createYouTubeQuotaLedger } from "../platforms/registry";
import { disconnectPlatform } from "./connection-service";
import { toNotificationDto } from "./dto";

export const settingsSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    autoAcceptThreshold: z.number().int().min(50).max(100),
    aiAssistEnabled: z.boolean(),
  })
  .partial();

export async function updateSettings(userId: string, patch: z.infer<typeof settingsSchema>): Promise<void> {
  await getPrisma().user.update({ where: { id: userId }, data: patch });
}

export function getAiStatus() {
  const env = getEnv();
  return {
    providerConfigured: env.AI_PROVIDER !== "none" && Boolean(env.OPENAI_API_KEY && env.AI_MODEL),
    providerName: env.AI_PROVIDER,
    policies: AI_DATA_POLICIES,
  };
}

export async function deleteAccount(userId: string): Promise<void> {
  const prisma = getPrisma();
  const connections = await prisma.platformConnection.findMany({ where: { userId }, select: { platform: true } });
  for (const connection of connections) await disconnectPlatform(userId, connection.platform);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError({ code: "NOT_FOUND" });
  await prisma.user.delete({ where: { id: userId } });
  logEvent("auth.disconnected", { userId, accountDeleted: true });
}

export async function listNotifications(userId: string): Promise<{ items: NotificationDto[]; unread: number }> {
  const prisma = getPrisma();
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);
  return { items: items.map(toNotificationDto), unread };
}

export async function markNotificationsRead(userId: string, ids?: string[]): Promise<void> {
  await getPrisma().notification.updateMany({
    where: { userId, readAt: null, ...(ids?.length ? { id: { in: ids } } : {}) },
    data: { readAt: new Date() },
  });
}

export async function getYouTubeQuotaUsage(): Promise<QuotaUsageDto[]> {
  const usage = await createYouTubeQuotaLedger().usage();
  return usage.map((u) => ({ bucket: u.bucket, used: u.used, limit: u.limit, resetsAt: u.resetsAt.toISOString() }));
}
