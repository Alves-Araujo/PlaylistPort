/**
 * Provider-agnostic AI contract. Only the minimum metadata needed to rank candidates
 * is ever sent: no ids, URLs, user data or playlist information.
 */
export interface AiTrackDescriptor {
  title: string;
  artists: string[];
  album?: string | null;
  durationSeconds?: number | null;
}

export interface AiRankingRequest {
  source: AiTrackDescriptor;
  candidates: AiTrackDescriptor[];
}

export interface AiRankingResult {
  /** Index into `candidates`, or null when none is a confident match. */
  choiceIndex: number | null;
  /** Model's self-reported confidence in [0, 1]. */
  confidence: number;
}

export interface AIProvider {
  readonly name: string;
  rankTrackCandidates(request: AiRankingRequest, signal?: AbortSignal): Promise<AiRankingResult>;
}
