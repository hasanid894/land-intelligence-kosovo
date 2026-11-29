import type { SearchCriteria } from "../../../src/lib/scoring/types.ts";
import type { AiExplanation } from "../../../src/lib/ai/types.ts";

export type AnalysisRequest = { parcelId: string; criteria: SearchCriteria };
export type GeneratedExplanation = Omit<AiExplanation, "disclaimer">;

export const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const listFields = ["strengths", "concerns", "verificationSteps"] as const;

export function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function exactFields(
  value: Record<string, unknown>,
  fields: readonly string[],
) {
  return Object.keys(value).length === fields.length &&
    fields.every((field) => Object.hasOwn(value, field));
}

function positiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

export function validateRequest(value: unknown): AnalysisRequest | null {
  if (!record(value) || !exactFields(value, ["parcelId", "criteria"])) {
    return null;
  }
  const { parcelId, criteria } = value;
  if (
    typeof parcelId !== "string" || !UUID.test(parcelId) || !record(criteria) ||
    !exactFields(criteria, [
      "investmentType",
      "location",
      "minAreaM2",
      "maxBudgetEur",
    ])
  ) {
    return null;
  }
  const { investmentType, location, minAreaM2, maxBudgetEur } = criteria;
  if (
    (investmentType !== "Residential" && investmentType !== "Commercial" &&
      investmentType !== "Industrial") ||
    typeof location !== "string" || location.length > 100 || !location.trim() ||
    location.trim() !== location || /\p{Cc}/u.test(location) ||
    !positiveInteger(minAreaM2) || !positiveInteger(maxBudgetEur)
  ) return null;

  return {
    parcelId,
    criteria: { investmentType, location, minAreaM2, maxBudgetEur },
  };
}

function shortText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max &&
    value.trim().length > 0;
}

function validList(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 5 &&
    value.every((item) => shortText(item, 240));
}

export function validateExplanation(
  value: unknown,
): GeneratedExplanation | null {
  if (!record(value) || !exactFields(value, ["summary", ...listFields])) {
    return null;
  }
  const { summary, strengths, concerns, verificationSteps } = value;
  if (
    !shortText(summary, 600) || !validList(strengths) || !validList(concerns) ||
    !validList(verificationSteps)
  ) return null;

  return { summary, strengths, concerns, verificationSteps };
}

export async function readJson(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<unknown> {
  if (!body) throw new SyntaxError("Missing body");
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new RangeError("Body exceeds size limit");
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
