import { PlatformError } from "@/domain/errors";
import type { AccessTokenProvider } from "./types";

/**
 * Runs a request with the current access token; on a 401 refreshes once and retries.
 * A second 401 means the grant itself is broken and the user must reconnect.
 */
export async function withAuthRetry<T>(tokens: AccessTokenProvider, fn: (accessToken: string) => Promise<T>): Promise<T> {
  const token = await tokens.getAccessToken();
  try {
    return await fn(token);
  } catch (error) {
    if (!(error instanceof PlatformError) || error.code !== "AUTH_EXPIRED") throw error;
    const refreshed = await tokens.refreshAccessToken();
    try {
      return await fn(refreshed);
    } catch (retryError) {
      if (retryError instanceof PlatformError && retryError.code === "AUTH_EXPIRED") {
        throw new PlatformError({
          platform: retryError.platform,
          code: "REAUTH_REQUIRED",
          message: "Access token rejected right after refresh.",
          cause: retryError,
        });
      }
      throw retryError;
    }
  }
}
