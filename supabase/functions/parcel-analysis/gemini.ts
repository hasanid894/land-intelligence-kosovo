import { INSTRUCTIONS } from "./prompt.ts";
import {
  type GeneratedExplanation,
  readJson,
  record,
  validateExplanation,
} from "./validation.ts";

const ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent";
const list = { type: "array", maxItems: 5, items: { type: "string" } };
const properties = {
  summary: { type: "string" },
  strengths: list,
  concerns: list,
  verificationSteps: list,
};

export class GeminiError extends Error {
  constructor(
    readonly code:
      | "rate_limited"
      | "provider_timeout"
      | "provider_unavailable"
      | "invalid_provider_response",
  ) {
    super(code);
  }
}

export async function explainWithGemini(
  context: string,
  apiKey: string,
  fetcher = fetch,
  signal = AbortSignal.timeout(15_000),
): Promise<GeneratedExplanation> {
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: INSTRUCTIONS }] },
    contents: [{ role: "user", parts: [{ text: context }] }],
    generationConfig: {
      candidateCount: 1,
      maxOutputTokens: 1536,
      thinkingConfig: { thinkingLevel: "MINIMAL" },
      responseMimeType: "application/json",
      responseJsonSchema: {
        type: "object",
        properties,
        required: Object.keys(properties),
        additionalProperties: false,
      },
    },
  });
  if (!apiKey || new TextEncoder().encode(body).length > 8192) {
    throw new GeminiError("provider_unavailable");
  }

  try {
    const response = await fetcher(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body,
      signal,
      redirect: "error",
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      throw new GeminiError(
        response.status === 429 ? "rate_limited" : "provider_unavailable",
      );
    }

    const envelope = await readJson(response.body, 32 * 1024);
    const candidate = record(envelope) && Array.isArray(envelope.candidates) &&
        envelope.candidates.length === 1
      ? envelope.candidates[0]
      : null;
    if (
      !record(candidate) || candidate.finishReason !== "STOP" ||
      !record(candidate.content) || !Array.isArray(candidate.content.parts)
    ) {
      throw new GeminiError("invalid_provider_response");
    }

    const text = candidate.content.parts.filter((part) =>
      record(part) && part.thought !== true
    );
    if (!text.length || !text.every((part) => typeof part.text === "string")) {
      throw new GeminiError("invalid_provider_response");
    }
    const result = validateExplanation(
      JSON.parse(text.map((part) => part.text).join("")),
    );
    if (!result) throw new GeminiError("invalid_provider_response");
    return result;
  } catch (error) {
    if (signal.aborted) throw new GeminiError("provider_timeout");
    if (error instanceof GeminiError) throw error;
    if (error instanceof SyntaxError || error instanceof RangeError) {
      throw new GeminiError("invalid_provider_response");
    }
    throw new GeminiError("provider_unavailable");
  }
}
