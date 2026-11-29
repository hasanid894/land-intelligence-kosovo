import {
  evaluateParcel,
  matchesFilters,
} from "../../../src/lib/scoring/evaluate.ts";
import type { AiExplanation } from "../../../src/lib/ai/types.ts";
import type { Parcel } from "../../../src/lib/scoring/types.ts";
import { type DiagnosticLogger, logDiagnostic } from "./diagnostics.ts";
import { AuthUpstreamError } from "./supabase.ts";
import { GeminiError } from "./gemini.ts";
import { buildContext } from "./prompt.ts";
import {
  type GeneratedExplanation,
  readJson,
  validateRequest,
} from "./validation.ts";

export const DISCLAIMER =
  "This analysis is based on synthetic parcel data and a heuristic suitability model. It is provided for informational purposes only and does not constitute legal, financial or professional property advice.";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function failure(
  status: number,
  code: string,
  message: string,
  headers?: Record<string, string>,
) {
  return Response.json({ code, message }, {
    status,
    headers: { ...CORS, "Cache-Control": "no-store", ...headers },
  });
}

function analysisUnavailable() {
  return failure(
    503,
    "analysis_unavailable",
    "AI analysis is temporarily unavailable. Please try again.",
  );
}

type Dependencies = {
  authenticate: (token: string) => Promise<string | null>;
  findParcel: (token: string, id: string) => Promise<Parcel | null>;
  explain: (context: string) => Promise<GeneratedExplanation>;
};

export function createHandler(
  dependencies: Dependencies | null,
  log: DiagnosticLogger = logDiagnostic,
) {
  let windowEndsAt = 0;
  let total = 0;
  const byUser = new Map<string, number>();

  return async (request: Request): Promise<Response> => {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }
    if (request.method !== "POST") {
      return failure(
        405,
        "method_not_allowed",
        "Use POST for parcel analysis.",
        { Allow: "POST, OPTIONS" },
      );
    }

    const token = request.headers.get("Authorization")?.match(
      /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i,
    )?.[1];
    if (!token || token.length > 8192) {
      return failure(401, "unauthorized", "Sign in to request AI analysis.");
    }

    if (!dependencies) return analysisUnavailable();
    const { authenticate, findParcel, explain } = dependencies;

    let stage: "auth" | "parcel_lookup" | "analysis" = "auth";
    try {
      const userId = await authenticate(token);
      if (!userId) {
        return failure(401, "unauthorized", "Sign in to request AI analysis.");
      }

      const payload = await readJson(request.body, 2048).then(validateRequest)
        .catch(() => null);
      if (!payload) {
        return failure(
          400,
          "invalid_request",
          "Supply a parcel ID and valid search criteria.",
        );
      }

      const { parcelId, criteria } = payload;
      stage = "parcel_lookup";
      const parcel = await findParcel(token, parcelId);
      if (
        !parcel || parcel.is_demo !== true ||
        parcel.verification_status !== "sintetike"
      ) {
        return failure(404, "parcel_not_found", "Demo parcel unavailable.");
      }
      if (!matchesFilters(parcel, criteria)) {
        return failure(
          422,
          "criteria_mismatch",
          "The parcel does not match the search criteria.",
        );
      }

      // Best-effort provider quota protection within this running worker.
      const now = Date.now();
      if (now >= windowEndsAt) {
        windowEndsAt = now + 60_000;
        total = 0;
        byUser.clear();
      }
      const count = byUser.get(userId) ?? 0;
      if (count >= 5 || total >= 30) {
        return failure(
          429,
          "rate_limited",
          "Too many analysis requests. Try again shortly.",
          {
            "Retry-After": String(Math.ceil((windowEndsAt - now) / 1000)),
          },
        );
      }
      total++;
      byUser.set(userId, count + 1);

      stage = "analysis";
      const result = evaluateParcel(parcel, criteria);
      const generated = await explain(buildContext(parcel, criteria, result));
      const explanation: AiExplanation = {
        ...generated,
        disclaimer: DISCLAIMER,
      };
      return Response.json(explanation, {
        headers: { ...CORS, "Cache-Control": "no-store" },
      });
    } catch (error) {
      if (error instanceof GeminiError) {
        switch (error.code) {
          case "rate_limited":
            return failure(
              429,
              error.code,
              "AI analysis is busy. Try again shortly.",
            );
          case "provider_timeout":
            return failure(
              504,
              error.code,
              "AI analysis timed out. Please try again.",
            );
          case "invalid_provider_response":
            return failure(
              502,
              error.code,
              "AI analysis returned an incomplete explanation. Please try again.",
            );
          case "provider_unavailable":
            return failure(
              503,
              error.code,
              "AI analysis is temporarily unavailable. Please try again.",
            );
        }
      }
      if (!(error instanceof AuthUpstreamError)) {
        log({ event: "parcel_analysis_internal_error", stage });
      }
      return analysisUnavailable();
    }
  };
}
