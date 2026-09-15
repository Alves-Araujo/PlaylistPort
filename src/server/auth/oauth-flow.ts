import { cookies } from "next/headers";
import { z } from "zod";
import { AppError } from "@/domain/errors";
import { PLATFORM_INFO, type Platform } from "@/domain/platform";
import { createPkcePair, randomToken, safeEqual } from "@/lib/crypto";
import { isSecureAppUrl } from "@/lib/env";
import { logEvent } from "@/lib/logger";
import { getAuthProvider, redirectUriFor } from "../platforms/registry";
import { getTokenCipher } from "../security/token-cipher";
import { linkConnection } from "../services/connection-service";
import { createSession, getCurrentUser } from "./session";

const STATE_TTL_MS = 10 * 60_000;
const statePayloadSchema = z.object({
  state: z.string(),
  verifier: z.string(),
  returnTo: z.string(),
  createdAt: z.number(),
});

function stateCookieName(platform: Platform): string {
  return `tb_oauth_${PLATFORM_INFO[platform].slug}`;
}

/** Only same-site relative paths are allowed as post-login destinations (no open redirects). */
export function sanitizeReturnTo(value: string | null | undefined, fallback = "/dashboard"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  return value;
}

/** Starts the Authorization Code + PKCE flow. State and verifier are kept in an encrypted, short-lived cookie. */
export async function beginOAuth(platform: Platform, returnTo: string | null): Promise<string> {
  const provider = getAuthProvider(platform);
  if (!provider?.isConfigured()) {
    throw new AppError({
      code: "UNSUPPORTED",
      userMessage: `O ${PLATFORM_INFO[platform].name} ainda não está configurado neste servidor. Veja o README → Configurar OAuth.`,
    });
  }
  const state = randomToken(24);
  const { verifier, challenge } = createPkcePair();
  const payload = getTokenCipher().encrypt(
    JSON.stringify({ state, verifier, returnTo: sanitizeReturnTo(returnTo), createdAt: Date.now() }),
  );
  (await cookies()).set(stateCookieName(platform), payload, {
    httpOnly: true,
    secure: isSecureAppUrl(),
    sameSite: "lax",
    path: "/api/auth",
    maxAge: STATE_TTL_MS / 1000,
  });
  return provider.buildAuthorizationUrl({ state, codeChallenge: challenge, redirectUri: redirectUriFor(platform) });
}

export async function completeOAuth(
  platform: Platform,
  params: { code: string | null; state: string | null; error: string | null },
): Promise<{ returnTo: string }> {
  const jar = await cookies();
  const rawState = jar.get(stateCookieName(platform))?.value;
  jar.delete(stateCookieName(platform));

  if (params.error) {
    throw new AppError({
      code: "FORBIDDEN",
      userMessage: params.error === "access_denied" ? "A autorização foi cancelada." : "A plataforma retornou um erro de autorização.",
    });
  }
  const expired = new AppError({ code: "VALIDATION", userMessage: "A solicitação de autorização expirou ou é inválida. Tente novamente." });
  if (!rawState || !params.code || !params.state) throw expired;

  let payload: z.infer<typeof statePayloadSchema>;
  try {
    payload = statePayloadSchema.parse(JSON.parse(getTokenCipher().decrypt(rawState)));
  } catch {
    throw expired;
  }
  if (!safeEqual(payload.state, params.state) || Date.now() - payload.createdAt > STATE_TTL_MS) throw expired;

  const provider = getAuthProvider(platform)!;
  try {
    const tokens = await provider.exchangeCode({ code: params.code, codeVerifier: payload.verifier, redirectUri: redirectUriFor(platform) });
    const account = await provider.fetchAccount(tokens.accessToken);
    const current = await getCurrentUser();
    const userId = await linkConnection({ platform, account, tokens, currentUserId: current?.id ?? null });
    if (!current || current.id !== userId) await createSession(userId);
    logEvent("auth.connected", { platform, userId });
    return { returnTo: payload.returnTo };
  } catch (error) {
    logEvent("auth.error", { platform, error }, "warn");
    throw error;
  }
}
