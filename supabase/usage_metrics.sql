-- Usage statistics for the real-use evidence (course week 12).
--
-- Run in Supabase SQL Editor as an administrator. Read-only: changes nothing.
-- Run one query at a time (the editor shows only the last result).
-- Change the period in the first line of each query (default: from 9 Dec 2026).
--
-- Sources:
--   usage_events         – every search, analysis, AI explanation and comparison
--   investment_requests  – saved searches (exists since November, so it also
--                          covers the period before usage_events existed)

-- 1. Summary of the period ---------------------------------------------------------
WITH period AS (SELECT timestamptz '2026-12-09' AS start_at)
SELECT
  count(DISTINCT user_id)                                   AS active_users,
  count(*) FILTER (WHERE event_type = 'search')             AS searches,
  count(*) FILTER (WHERE event_type = 'analysis_view')      AS analyses_viewed,
  count(*) FILTER (WHERE event_type = 'ai_explanation')     AS ai_explanations,
  count(*) FILTER (WHERE event_type = 'comparison')         AS comparisons,
  count(DISTINCT created_at::date)                          AS days_with_use
FROM public.usage_events, period
WHERE created_at >= period.start_at;

-- 2. Activity per day ----------------------------------------------------------------
WITH period AS (SELECT timestamptz '2026-12-09' AS start_at)
SELECT
  created_at::date                                          AS day,
  count(DISTINCT user_id)                                   AS active_users,
  count(*) FILTER (WHERE event_type = 'search')             AS searches,
  count(*) FILTER (WHERE event_type = 'analysis_view')      AS analyses_viewed,
  count(*) FILTER (WHERE event_type = 'ai_explanation')     AS ai_explanations,
  count(*) FILTER (WHERE event_type = 'comparison')         AS comparisons
FROM public.usage_events, period
WHERE created_at >= period.start_at
GROUP BY day
ORDER BY day;

-- 3. Weekly active users ------------------------------------------------------------
SELECT
  date_trunc('week', created_at)::date                      AS week_starting,
  count(DISTINCT user_id)                                   AS weekly_active_users,
  count(*)                                                  AS events
FROM public.usage_events
GROUP BY week_starting
ORDER BY week_starting;

-- 4. Funnel: of the users who searched, how many went further? ---------------------
WITH period AS (SELECT timestamptz '2026-12-09' AS start_at),
per_user AS (
  SELECT
    user_id,
    bool_or(event_type = 'search')                          AS searched,
    bool_or(event_type = 'analysis_view')                   AS viewed_analysis,
    bool_or(event_type = 'ai_explanation')                  AS used_ai,
    bool_or(event_type = 'comparison')                      AS compared
  FROM public.usage_events, period
  WHERE created_at >= period.start_at
  GROUP BY user_id
)
SELECT
  count(*) FILTER (WHERE searched)                          AS users_searched,
  count(*) FILTER (WHERE viewed_analysis)                   AS users_viewed_analysis,
  count(*) FILTER (WHERE used_ai)                           AS users_used_ai,
  count(*) FILTER (WHERE compared)                          AS users_compared,
  round(100.0 * count(*) FILTER (WHERE viewed_analysis)
        / nullif(count(*) FILTER (WHERE searched), 0))      AS pct_search_to_analysis
FROM per_user;

-- 5. What do users look for? (investment type and municipality) ---------------------
WITH period AS (SELECT timestamptz '2026-12-09' AS start_at)
SELECT investment_type, location, count(*) AS searches
FROM public.usage_events, period
WHERE created_at >= period.start_at AND event_type = 'search'
GROUP BY investment_type, location
ORDER BY searches DESC;

-- 6. Returning users: active on two or more different days ---------------------------
WITH period AS (SELECT timestamptz '2026-12-09' AS start_at),
days_per_user AS (
  SELECT user_id, count(DISTINCT created_at::date) AS active_days
  FROM public.usage_events, period
  WHERE created_at >= period.start_at
  GROUP BY user_id
)
SELECT
  count(*)                                                  AS users,
  count(*) FILTER (WHERE active_days >= 2)                  AS returning_users,
  round(avg(active_days), 1)                                AS avg_active_days
FROM days_per_user;

-- 7. Saved searches from investment_requests (also before usage_events existed) -----
SELECT
  created_at::date                                          AS day,
  count(*)                                                  AS saved_requests,
  count(DISTINCT pronari_id)                                AS users
FROM public.investment_requests
WHERE created_at >= timestamptz '2026-11-01'
GROUP BY day
ORDER BY day;
