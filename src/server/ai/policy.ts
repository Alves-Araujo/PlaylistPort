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
      "A Política de Desenvolvedores do Spotify proíbe usar conteúdo do Spotify para treinar ou alimentar modelos de IA (“…or otherwise ingest Spotify Content into a machine learning or AI model”).",
    reference: "https://developer.spotify.com/policy",
  },
  YOUTUBE: {
    allowed: true,
    reason:
      "As políticas dos Serviços de API do YouTube não proíbem enviar metadados mínimos para uma tarefa iniciada pelo usuário. Revise na auditoria de conformidade antes de produção e use um provedor que não retenha nem treine com os dados.",
    reference: "https://developers.google.com/youtube/terms/developer-policies",
  },
  APPLE_MUSIC: { allowed: false, reason: "Termos ainda não revisados." },
  DEEZER: { allowed: false, reason: "Termos ainda não revisados." },
  TIDAL: { allowed: false, reason: "Termos ainda não revisados." },
  AMAZON_MUSIC: { allowed: false, reason: "Termos ainda não revisados." },
};

export interface AiPolicyDecision {
  allowed: boolean;
  blockedBy: Platform[];
}

export function evaluateAiPolicy(platforms: readonly Platform[]): AiPolicyDecision {
  const blockedBy = [...new Set(platforms)].filter((p) => !AI_DATA_POLICIES[p].allowed);
  return { allowed: blockedBy.length === 0, blockedBy };
}
