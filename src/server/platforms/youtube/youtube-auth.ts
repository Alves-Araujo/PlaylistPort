import { z } from "zod";
import type { PlatformAccount } from "@/domain/music";
import { HttpClient } from "@/lib/http";
import { createOAuthErrorClassifier, toOAuthTokens } from "../oauth-shared";
import type { OAuthTokens, PlatformAuthProvider } from "../types";

const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

/**
 * `youtube` covers reading and managing playlists. It is a sensitive scope:
 * public launch requires Google OAuth verification (unverified apps: 100 users cap,
 * and refresh tokens expire after 7 days while the consent screen is in "Testing").
 */
export const GOOGLE_SCOPES = ["openid", "email", "profile", "https://www.googleapis.com/auth/youtube"] as const;

const userInfoSchema = z.object({
  sub: z.string(),
  name: z.string().optional(),
  email: z.string().optional(),
  picture: z.string().optional(),
});

export interface GoogleAuthConfig {
  clientId?: string;
  clientSecret?: string;
  fetchImpl?: typeof fetch;
}

export class GoogleAuthProvider implements PlatformAuthProvider {
  readonly platform = "YOUTUBE" as const;
  readonly scopes = GOOGLE_SCOPES;
  private readonly http: HttpClient;

  constructor(private readonly config: GoogleAuthConfig) {
    this.http = new HttpClient({
      platform: "YOUTUBE",
      classifyError: createOAuthErrorClassifier("YOUTUBE"),
      retry: { maxAttempts: 2 },
      fetchImpl: config.fetchImpl,
    });
  }

  isConfigured(): boolean {
    return Boolean(this.config.clientId && this.config.clientSecret);
  }

  buildAuthorizationUrl(params: { state: string; codeChallenge: string; redirectUri: string }): string {
    const url = new URL(AUTHORIZE_URL);
    url.search = new URLSearchParams({
      client_id: this.config.clientId ?? "",
      redirect_uri: params.redirectUri,
      response_type: "code",
      scope: this.scopes.join(" "),
      state: params.state,
      code_challenge: params.codeChallenge,
      code_challenge_method: "S256",
      // Needed to receive a refresh token for background jobs.
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
    }).toString();
    return url.toString();
  }

  async exchangeCode(params: { code: string; codeVerifier: string; redirectUri: string }): Promise<OAuthTokens> {
    const response = await this.http.request<unknown>({
      method: "POST",
      url: TOKEN_URL,
      operation: "exchangeCode",
      form: {
        grant_type: "authorization_code",
        code: params.code,
        code_verifier: params.codeVerifier,
        redirect_uri: params.redirectUri,
        client_id: this.config.clientId ?? "",
        client_secret: this.config.clientSecret ?? "",
      },
    });
    return toOAuthTokens(response.data, this.scopes);
  }

  async refresh(refreshToken: string): Promise<OAuthTokens> {
    const response = await this.http.request<unknown>({
      method: "POST",
      url: TOKEN_URL,
      operation: "refreshToken",
      form: {
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: this.config.clientId ?? "",
        client_secret: this.config.clientSecret ?? "",
      },
    });
    return toOAuthTokens(response.data, this.scopes);
  }

  async revoke(tokens: { accessToken?: string | null; refreshToken?: string | null }): Promise<{ revoked: boolean }> {
    const token = tokens.refreshToken ?? tokens.accessToken;
    if (!token) return { revoked: false };
    try {
      await this.http.request<unknown>({ method: "POST", url: REVOKE_URL, form: { token }, operation: "revoke" });
      return { revoked: true };
    } catch {
      // An already invalid token cannot be revoked again; local deletion still happens.
      return { revoked: false };
    }
  }

  async fetchAccount(accessToken: string): Promise<PlatformAccount> {
    const response = await this.http.request<unknown>({
      url: USERINFO_URL,
      headers: { Authorization: `Bearer ${accessToken}` },
      operation: "fetchAccount",
    });
    const info = userInfoSchema.parse(response.data);
    return {
      externalAccountId: info.sub,
      platformUserId: info.sub,
      displayName: info.name ?? info.email ?? "Google account",
      email: info.email ?? null,
      avatarUrl: info.picture ?? null,
    };
  }
}
