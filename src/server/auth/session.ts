import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { AppError } from "@/domain/errors";
import type { SessionUserDto } from "@/lib/api-types";
import { randomToken, sha256Hex } from "@/lib/crypto";
import { isSecureAppUrl } from "@/lib/env";
import { addDays } from "@/lib/time";
import { getPrisma } from "../db";

export const SESSION_COOKIE = "tb_session";
const SESSION_TTL_DAYS = 30;
const TOUCH_INTERVAL_MS = 60 * 60_000;

export type SessionUser = SessionUserDto;

export async function createSession(userId: string): Promise<void> {
  const token = randomToken(32);
  const expiresAt = addDays(new Date(), SESSION_TTL_DAYS);
  await getPrisma().session.create({ data: { tokenHash: sha256Hex(token), userId, expiresAt } });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: isSecureAppUrl(),
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** Resolves the signed-in user once per request. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const prisma = getPrisma();
  const session = await prisma.session.findUnique({ where: { tokenHash: sha256Hex(token) }, include: { user: true } });
  if (!session || session.expiresAt.getTime() < Date.now()) return null;

  if (Date.now() - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    await prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
  }

  const { user } = session;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
    isSandbox: user.isSandbox,
    autoAcceptThreshold: user.autoAcceptThreshold,
    aiAssistEnabled: user.aiAssistEnabled,
  };
});

/** For pages and layouts: redirects to the login page when signed out. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** For route handlers: throws a 401 AppError when signed out. */
export async function requireApiUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new AppError({ code: "UNAUTHENTICATED" });
  return user;
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await getPrisma().session.deleteMany({ where: { tokenHash: sha256Hex(token) } });
  jar.delete(SESSION_COOKIE);
}
