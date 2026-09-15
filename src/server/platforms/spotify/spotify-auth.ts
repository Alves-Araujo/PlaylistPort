import type { PlatformAccount } from "@/domain/music";
import { HttpClient } from "@/lib/http";
import { createOAuthErrorClassifier, toOAuthTokens } from "../oauth-shared";
import type { OAuthTokens, PlatformAuthProvider } from "../types";
import { SPOTIFY_API_BASE } from "./spotify-adapter";
import { classifySpotifyError, mapSpotifyAccount } from "./spotify-mappers";
import type { SpotifyUser } from "./spotify-types";

const AUTHORIZE_URL = "https://accounts.spotify.com/authorize";
const TOKEN_URL = "https://accounts.spotify.com/api/token";

/** Minimum scopes: read owned/collaborative playlists and modify public/private playlists. */
export const SPOTIFY_SCOPES = [
  "playlist-read-private",
  "playlist-read-collaborative",
  "playlist-modify-public",
  "playlist-modify-private",
] as const;

export interface SpotifyAuthConfig {
  clientId?: string;
  clientSecret?: string;
  fetchImpl?: typeof fetch;
}

/** Authorization Code flow with PKCE (and client secret, since tokens are exchanged server-side). */
export class SpotifyAuthProvider implements PlatformAuthProvider {
  readonly platform = "SPOTIFY" as const;
  readonly scopes = SPOTIFY_SCOPES;
  private readonly tokenHttp: HttpClient;
  private readonly apiHttp: HttpClient;

  constructor(private readonly config: SpotifyAuthConfig) {
    this.tokenHttp = new HttpClient({
      platform: "SPOTIFY",
      classifyError: createOAuthErrorClassifier("SPOTIFY"),
      retry: { maxAttempts: 2 },
      fetchImpl: config.fetchImpl,
    });
    this.apiHttp = new HttpClient({ platform: "SPOTIFY", classifyError: classifySpotifyError, fetchImpl: config.fetchImpl });
  }

  isConfigured(): boolean {
    return Boolean(this.config.clientId && this.config.clientSecret);
  }

  buildAuthorizationUrl(params: { state: string; codeChallenge: string; redirectUri: string }): string {
    const url = new URL(AUTHORIZE_URL);
    url.search = new URLSearchParams({
      client_id: this.config.clientId ?? "",
      response_type: "code",
      redirect_uri: params.redirectUri,
      scope: this.scopes.join(" "),
      state: params.state,
      code_challenge_method: "S256",
      code_challenge: params.codeChallenge,
      // Always show Spotify's login/consent page so the user can pick (or switch) the account.
      show_dialog: "true",
    }).toString();
    return url.toString();
  }

  private async tokenRequest(form: Record<string, string>, operation: string): Promise<OAuthTokens> {
    const basic = Buffer.from(`${this.config.clientId}:${this.config.clientSecret}`).toString("base64");
    const response = await this.tokenHttp.request<unknown>({
      method: "POST",
      url: TOKEN_URL,
      headers: { Authorization: `Basic ${basic}` },
      form,
      operation,
    });
    return toOAuthTokens(response.data, this.scopes);
  }

  exchangeCode(params: { code: string; codeVerifier: string; redirectUri: string }): Promise<OAuthTokens> {
    return this.tokenRequest(
      {
        grant_type: "authorization_code",
        code: params.code,
        redirect_uri: params.redirectUri,
        code_verifier: params.codeVerifier,
      },
      "exchangeCode",
    );
  }

  /** Spotify may omit refresh_token on refresh; callers must keep the previous one in that case. */
  refresh(refreshToken: string): Promise<OAuthTokens> {
    return this.tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken }, "refreshToken");
  }

  /**
   * Spotify does not expose a token revocation endpoint. Tokens are deleted locally and
   * users are pointed to https://www.spotify.com/account/apps/ to remove access.
   */
  async revoke(): Promise<{ revoked: boolean }> {
    return { revoked: false };
  }

  async fetchAccount(accessToken: string): Promise<PlatformAccount> {
    const response = await this.apiHttp.request<SpotifyUser>({
      url: `${SPOTIFY_API_BASE}/me`,
      headers: { Authorization: `Bearer ${accessToken}` },
      operation: "fetchAccount",
    });
    return mapSpotifyAccount(response.data);
  }
}
