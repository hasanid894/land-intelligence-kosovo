import { FunctionsFetchError, isAuthRetryableFetchError } from '@supabase/supabase-js';
import type { SearchCriteria } from '../scoring/types';
import { supabase } from '../supabase';
import type { AiExplanation, AiExplanationState } from './types';

type AnalysisFailure = Extract<AiExplanationState, { status: 'error' }> & {
  retryable: boolean;
  retryAt?: number;
};

export type AnalysisOutcome =
  | AnalysisFailure
  | Extract<AiExplanationState, { status: 'success' }>;

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isText);
}

function parseExplanation(value: unknown): AiExplanation | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

  const { summary, strengths, concerns, verificationSteps, disclaimer } =
    value as Record<string, unknown>;
  if (!isText(summary) || !isTextList(strengths) || !isTextList(concerns) ||
      !isTextList(verificationSteps) || !isText(disclaimer)) return null;

  return { summary, strengths, concerns, verificationSteps, disclaimer };
}

function failure(message: string, retryable: boolean): AnalysisFailure {
  return { status: 'error', message, retryable };
}

function retryDeadline(header: string | null): number {
  const now = Date.now();
  const value = header?.trim() ?? '';
  const deadline = /^\d+$/.test(value) ? now + Number(value) * 1000 : Date.parse(value);
  return Number.isFinite(deadline) ? Math.max(now + 1000, deadline) : now + 15_000;
}

function httpFailure(response: Response): AnalysisFailure {
  switch (response.status) {
    case 401:
    case 403:
      return failure('Sign in again to generate an AI analysis.', false);
    case 400:
    case 404:
    case 422:
      return failure('AI analysis is unavailable for this parcel and search.', false);
    case 408:
    case 504:
      return failure('AI analysis took too long. Please try again.', true);
    case 429:
      return {
        ...failure('AI analysis is busy.', true),
        retryAt: retryDeadline(response.headers.get('Retry-After')),
      };
    default:
      return failure('AI analysis is currently unavailable.', response.status >= 500);
  }
}

export async function requestParcelAnalysis(
  parcelId: string,
  criteria: Readonly<SearchCriteria>,
  userId: string,
  signal: AbortSignal,
): Promise<AnalysisOutcome> {
  const connectionFailure = 'Could not connect for AI analysis. Check your connection and try again.';
  try {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    if (isAuthRetryableFetchError(sessionError)) return failure(connectionFailure, true);
    if (signal.aborted || !session || session.user.id !== userId || sessionError) {
      return failure('Sign in again to generate an AI analysis.', false);
    }

    // Pin the request to the checked session if the active account changes during dispatch.
    const { data, error, response } = await supabase.functions.invoke<unknown>('parcel-analysis', {
      method: 'POST',
      body: { parcelId, criteria },
      headers: { Authorization: `Bearer ${session.access_token}` },
      signal,
    });
    if (error instanceof FunctionsFetchError) {
      return failure(connectionFailure, true);
    }
    if (error && response) return httpFailure(response);

    const explanation = error ? null : parseExplanation(data);
    return explanation
      ? { status: 'success', explanation }
      : failure('AI analysis returned an incomplete explanation. Please try again.', true);
  } catch {
    return failure(connectionFailure, true);
  }
}
