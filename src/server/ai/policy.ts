import type { Platform } from "@/domain/platform";

export interface AiDataPolicy {
  /** Whether metadata originating from this platform may be sent to an AI model. */
  allowed: boolean;
  reason: string;
  reference?: string;
}

/**
 * Per-platform rules for sending data to AI providers.
 * New platforms default to "not allowed" until their terms have been reviewed.
 */
export const AI_DATA_POLICIES: Record<Platform, AiDataPolicy> = {
  SPOTIFY: {
    allowed: false,
    reason:
      "Spotify Developer Policy: “Do not use the Spotify Platform or any Spotify Content to train a machine learning or AI model or otherwise ingest Spotify Content into a machine learning or AI model.”",
    reference: "https://developer.spotify.com/policy",
  },
  YOUTUBE: {
    allowed: true,
    reason:
      "YouTube API Services policies do not prohibit sending minimal metadata for a user-initiated task. Review with your compliance audit before production; use a provider configured not to retain or train on inputs.",
    reference: "https://developers.google.com/youtube/terms/developer-policies",
  },
  APPLE_MUSIC: { allowed: false, reason: "Terms not reviewed yet." },
  DEEZER: { allowed: false, reason: "Terms not reviewed yet." },
  TIDAL: { allowed: false, reason: "Terms not reviewed yet." },
  AMAZON_MUSIC: { allowed: false, reason: "Terms not reviewed yet." },
};

export interface AiPolicyDecision {
  allowed: boolean;
  blockedBy: Platform[];
}

export function evaluateAiPolicy(platforms: readonly Platform[]): AiPolicyDecision {
  const blockedBy = [...new Set(platforms)].filter((p) => !AI_DATA_POLICIES[p].allowed);
  return { allowed: blockedBy.length === 0, blockedBy };
}
