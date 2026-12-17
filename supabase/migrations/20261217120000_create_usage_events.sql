-- Usage measurement for real-use evidence (course weeks 10–12).
--
-- What it does:
--   1. Creates public.usage_events: one row per important action in the app
--      (search, analysis view, AI explanation, comparison).
--   2. RLS: a signed-in user can only INSERT their own events. Nobody can read,
--      update or delete them through the API, not even their own.
--      The team reads the statistics in Supabase SQL Editor
--      (supabase/usage_metrics.sql).
--   3. Column-level INSERT grant: the app cannot set user_id or created_at;
--      the database fills them (auth.uid(), now()).
--
-- Privacy: no email, name, GPS location or free text is stored.
-- Execution: inside BEGIN; ... ROLLBACK; to test, inside BEGIN; ... COMMIT; to apply.

CREATE TABLE public.usage_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid()
    REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  investment_type text,
  location text,
  parcel_id uuid REFERENCES public.parcels(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT usage_events_event_type_check
    CHECK (event_type IN ('search', 'analysis_view', 'ai_explanation', 'comparison')),
  CONSTRAINT usage_events_investment_type_check
    CHECK (investment_type IN ('Residential', 'Commercial', 'Industrial')),
  CONSTRAINT usage_events_location_check
    CHECK (char_length(location) BETWEEN 1 AND 50)
);

-- Statistics are grouped by time and by user.
CREATE INDEX usage_events_created_at_idx ON public.usage_events (created_at);
CREATE INDEX usage_events_user_id_idx ON public.usage_events (user_id);

-- Row Level Security --------------------------------------------------------------

ALTER TABLE public.usage_events ENABLE ROW LEVEL SECURITY;

-- Only INSERT, only for oneself. No SELECT, UPDATE or DELETE policy:
-- without a policy, RLS denies those operations.
CREATE POLICY "Users can insert own usage events"
ON public.usage_events
FOR INSERT
TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));

-- Privileges (least privilege) ------------------------------------------------------

REVOKE ALL PRIVILEGES ON TABLE public.usage_events FROM PUBLIC, anon, authenticated;

-- Only the columns the app is allowed to fill.
GRANT INSERT (event_type, investment_type, location, parcel_id)
  ON TABLE public.usage_events TO authenticated;
