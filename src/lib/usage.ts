/**
 * Usage measurement (course weeks 10–12: real-use evidence).
 *
 * Records one row in public.usage_events for each important action.
 * The database fills user_id (auth.uid()) and created_at; RLS allows a
 * signed-in user only to INSERT their own events (no reading back).
 *
 * Fire-and-forget: it never waits, never throws and never shows an error to
 * the user. If recording fails (offline, table not created yet), the app
 * works exactly the same.
 *
 * Privacy: only the action type, investment type, municipality and parcel id.
 * No email, name, GPS location or free text.
 */

import type { InvestmentType } from './scoring/types';
import { supabase } from './supabase';

export type UsageEventType = 'search' | 'analysis_view' | 'ai_explanation' | 'comparison';

export type UsageEvent = {
  eventType: UsageEventType;
  investmentType?: InvestmentType;
  location?: string;
  parcelId?: string;
};

export function logUsageEvent(event: UsageEvent): void {
  try {
    supabase
      .from('usage_events')
      .insert({
        event_type: event.eventType,
        investment_type: event.investmentType ?? null,
        location: event.location ?? null,
        parcel_id: event.parcelId ?? null,
      })
      .then(
        ({ error }) => {
          if (error && __DEV__) console.warn(`Usage event not recorded: ${error.message}`);
        },
        () => {
          // Network failure: ignored on purpose (measurement must never affect the app).
        }
      );
  } catch {
    // Ignored on purpose, see above.
  }
}
