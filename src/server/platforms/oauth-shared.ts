import { z } from "zod";
import { PlatformError } from "@/domain/errors";
import type { Platform } from "@/domain/platform";
import { parseRetryAfter, type ErrorClassifier } from "@/lib/http";
import type { OAuthTokens } from "./types";

export const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.string().optional(),
  expires_in: z.coerce.number().positive(),
  refresh_token: z.string().optional(),
  scope: z.string().optional(),
});

export function toOAuthTokens(raw: unknown, fallbackScopes: readonly string[], now = Date.now()): OAuthTokens {
  const parsed = tokenResponseSchema.parse(raw);
  return {
    accessToken: parsed.access_token,
    refreshToken: parsed.refresh_token ?? null,
    expiresAt: new Date(now + parsed.expires_in * 1000),
    scopes: parsed.scope ? parsed.scope.split(/[\s,]+/).filter(Boolean) : [...fallbackScopes],
  };
}

/** Classifies RFC 6749 token endpoint errors. `invalid_grant` means the refresh token is dead. */
export function createOAuthErrorClassifier(platform: Platform): ErrorClassifier {
  return (status, body, headers) => {
    const payload = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
    const oauthError = typeof payload.error === "string" ? payload.error : undefined;
    const description = typeof payload.error_description === "string" ? payload.error_description : undefined;
    const message = `${platform} OAuth error (${status}${oauthError ? `, ${oauthError}` : ""})${description ? `: ${description}` : ""}`;

    if (oauthError === "invalid_grant") {
      return new PlatformError({ platform, code: "REAUTH_REQUIRED", status, reason: oauthError, message });
    }
    if (status === 429) {
      return new PlatformError({
        platform,
        code: "RATE_LIMITED",
        status,
        message,
        retryAfterMs: parseRetryAfter(headers.get("retry-after")),
      });
    }
    if (status >= 500) return new PlatformError({ platform, code: "UNAVAILABLE", status, message });
    return new PlatformError({ platform, code: "BAD_REQUEST", status, reason: oauthError, message });
  };
}
