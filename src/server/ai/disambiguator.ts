import type { NormalizedTrack } from "@/domain/music";
import type { Env } from "@/lib/env";
import { logEvent } from "@/lib/logger";
import type { ScoredCandidate } from "../matching/scorer";
import { OpenAIProvider } from "./openai-provider";
import { evaluateAiPolicy } from "./policy";
import type { AIProvider, AiTrackDescriptor } from "./provider";

function describe(track: NormalizedTrack): AiTrackDescriptor {
  return {
    title: track.title,
    artists: track.artists.slice(0, 4),
    album: track.album ?? null,
    durationSeconds: track.durationMs ? Math.round(track.durationMs / 1000) : null,
  };
}

/**
 * Optional last step of matching. Only consulted when deterministic scoring produced
 * near-identical candidates, and only if every involved platform's data policy allows it.
 */
export class AiDisambiguator {
  constructor(
    private readonly provider: AIProvider,
    private readonly minConfidence = 0.7,
  ) {}

  get providerName(): string {
    return this.provider.name;
  }

  async choose(source: NormalizedTrack, candidates: readonly ScoredCandidate[]): Promise<number | null> {
    if (candidates.length < 2) return null;
    const policy = evaluateAiPolicy([source.platform, ...candidates.map((c) => c.track.platform)]);
    if (!policy.allowed) {
      logEvent("ai.disambiguation", { skipped: true, blockedBy: policy.blockedBy }, "debug");
      return null;
    }

    try {
      const result = await this.provider.rankTrackCandidates({
        source: describe(source),
        candidates: candidates.map((c) => describe(c.track)),
      });
      const accepted = result.choiceIndex !== null && result.confidence >= this.minConfidence;
      logEvent("ai.disambiguation", {
        provider: this.provider.name,
        candidates: candidates.length,
        confidence: result.confidence,
        accepted,
      });
      return accepted ? result.choiceIndex : null;
    } catch (error) {
      logEvent("ai.error", { provider: this.provider.name, error }, "warn");
      return null;
    }
  }
}

export function createAiDisambiguator(env: Env): AiDisambiguator | null {
  if (env.AI_PROVIDER === "openai" && env.OPENAI_API_KEY && env.AI_MODEL) {
    return new AiDisambiguator(
      new OpenAIProvider({ apiKey: env.OPENAI_API_KEY, model: env.AI_MODEL, baseUrl: env.AI_BASE_URL }),
    );
  }
  return null;
}
