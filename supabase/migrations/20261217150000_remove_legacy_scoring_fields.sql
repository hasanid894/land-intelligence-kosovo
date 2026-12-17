-- Database clean-up after the scoring model was integrated (KRITERET.md).
--
-- What it does:
--   1. Drops public.parcels.suitability_score. Scores are calculated by
--      src/lib/scoring (app and Edge Function) from the documented criteria;
--      no code reads the stored illustrative score any more.
--   2. Removes 'Business' from the investment types allowed for NEW requests.
--      The app offers Residential, Commercial and Industrial (KRITERET.md §2).
--
-- What it does not change: existing investment requests. Rows with legacy values
-- ('Business', 'Residential House') are preserved as they are (see README:
-- verification scope). The constraint stays NOT VALID, so it applies to new and
-- updated rows only.
--
-- Execution: inside BEGIN; ... ROLLBACK; to test, inside BEGIN; ... COMMIT; to apply.

-- 1. Legacy illustrative score --------------------------------------------------------
-- Its CHECK constraint (parcels_suitability_score_check) is dropped with the column.
ALTER TABLE public.parcels
  DROP COLUMN suitability_score;

-- 2. Investment types for new requests -------------------------------------------------
ALTER TABLE public.investment_requests
  DROP CONSTRAINT investment_requests_investment_type_check;

ALTER TABLE public.investment_requests
  ADD CONSTRAINT investment_requests_investment_type_check
    CHECK (investment_type IN ('Residential', 'Commercial', 'Industrial'))
    NOT VALID;
