import { z } from "zod";
import type { AIProvider, AiRankingRequest, AiRankingResult } from "./provider";

const responseSchema = z.object({
  choice: z.number().int().nullable(),
  confidence: z.number().min(0).max(1),
});

const completionSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }) })).min(1),
});

const SYSTEM_PROMPT = [
  "You compare music track metadata.",
  "Given a SOURCE track and numbered CANDIDATES, pick the candidate that is the same recording",
  "(same song, same artist, same version: live/remix/acoustic/remaster matter).",
  'Answer only with JSON: {"choice": <0-based index or null>, "confidence": <0..1>}.',
  "Use null when no candidate is clearly the same recording.",
].join(" ");

export interface OpenAIProviderOptions {
  apiKey: string;
  model: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** OpenAI-compatible Chat Completions provider (works with any compatible base URL). */
export class OpenAIProvider implements AIProvider {
  readonly name = "openai";

  constructor(private readonly options: OpenAIProviderOptions) {}

  async rankTrackCandidates(request: AiRankingRequest, signal?: AbortSignal): Promise<AiRankingResult> {
    const fetchImpl = this.options.fetchImpl ?? fetch;
    const signals = [AbortSignal.timeout(this.options.timeoutMs ?? 15_000)];
    if (signal) signals.push(signal);

    const response = await fetchImpl(`${this.options.baseUrl ?? "https://api.openai.com/v1"}/chat/completions`, {
      method: "POST",
      signal: AbortSignal.any(signals),
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.options.apiKey}`,
      },
      body: JSON.stringify({
        model: this.options.model,
        temperature: 0,
        store: false,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: JSON.stringify({
              source: request.source,
              candidates: request.candidates.map((c, index) => ({ index, ...c })),
            }),
          },
        ],
      }),
    });

    if (!response.ok) {
      throw new Error(`AI provider responded with HTTP ${response.status}`);
    }

    const completion = completionSchema.parse(await response.json());
    const content = completion.choices[0]!.message.content ?? "";
    const parsed = responseSchema.parse(JSON.parse(content));
    const valid = parsed.choice !== null && parsed.choice >= 0 && parsed.choice < request.candidates.length;
    return { choiceIndex: valid ? parsed.choice : null, confidence: parsed.confidence };
  }
}
