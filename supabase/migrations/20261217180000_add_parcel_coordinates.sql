-- Parcel coordinates for the map (HARTA.md, Screen 2: parcels on the map).
--
-- What it does:
--   1. Adds latitude and longitude to public.parcels (WGS 84, decimal degrees).
--   2. Fills SYNTHETIC coordinates for the demo parcels.
--
-- How the synthetic coordinates were made (scripts kept outside the app):
--   each parcel is placed exactly distance_center_km from the centre of its
--   municipality, at a chosen direction, so the map agrees with factor F6.
--   Centres: Mitrovica 42.8908, 20.8665 · Prishtina 42.6629, 21.1655 ·
--   Peja 42.6593, 20.2887. The points are illustrative and do not mark real parcels.
--
-- 'Të dhëna të paplota, Mitrovica' has no distance_center_km, so its
-- coordinates stay NULL: missing data is not guessed (KRITERET.md §8).
--
-- Parcels are matched by name (names are unique in the demo dataset).
-- Execution: inside BEGIN; ... ROLLBACK; to test, inside BEGIN; ... COMMIT; to apply.

-- 1. Columns ------------------------------------------------------------------------

ALTER TABLE public.parcels
  ADD COLUMN latitude numeric(9, 6),
  ADD COLUMN longitude numeric(9, 6);

ALTER TABLE public.parcels
  -- Both or neither: a point needs two coordinates.
  ADD CONSTRAINT parcels_coordinates_pair_check
    CHECK ((latitude IS NULL) = (longitude IS NULL)),
  -- Inside Kosovo's bounding box.
  ADD CONSTRAINT parcels_coordinates_kosovo_check
    CHECK (latitude BETWEEN 41.85 AND 43.27 AND longitude BETWEEN 20.01 AND 21.80);

-- 2. Synthetic coordinates ------------------------------------------------------------

UPDATE public.parcels AS p
SET latitude = v.latitude,
    longitude = v.longitude
FROM (VALUES
  -- name, latitude, longitude                                    -- distance from centre
  ('Example zone A, Mitrovica', 42.873575, 20.886220),              -- 2.5 km
  ('Example zone B, Mitrovica', 42.878124, 20.860204),              -- 1.5 km
  ('Example zone C, Mitrovica', 42.859300, 20.792126),              -- 7 km
  ('Pa qasje në rrugë, Mitrovica', 42.875406, 20.924159),           -- 5 km
  ('Parcela shembull (KRITERET §12), Mitrovica', 42.864230, 20.872892), -- 3 km
  ('Pranë lumit, Mitrovica', 42.874498, 20.876872),                 -- 2 km
  ('Zona industriale, Mitrovica', 42.863803, 20.930254),            -- 6 km
  ('Depo logjistike, Pejë', 42.655365, 20.349609),                  -- 5 km
  ('Destinim i panjohur, Pejë', 42.643723, 20.300926),              -- 2 km
  ('Example zone A, Peja', 42.645806, 20.320465),                   -- 3 km
  ('Rrugë kryesore, Pejë', 42.661641, 20.306766),                   -- 1.5 km
  ('Rrugë private në periferi, Pejë', 42.596587, 20.296153),        -- 7 km
  ('Tokë bujqësore, Pejë', 42.613030, 20.363588),                   -- 8 km
  ('Example zone A, Prishtina', 42.629095, 21.148778),              -- 4 km
  ('Kodër me pamje, Prishtinë', 42.689862, 21.229075),              -- 6 km
  ('Lagje banimi, Prishtinë', 42.639534, 21.183838),                -- 3 km
  ('Parcelë me hipotekë, Prishtinë', 42.678476, 21.153267),         -- 2 km
  ('Periferi industriale, Prishtinë', 42.635171, 21.062116),        -- 9 km
  ('Pranë deponisë, Prishtinë', 42.698842, 21.080721),              -- 8 km
  ('Qendër komerciale, Prishtinë', 42.670688, 21.171616)            -- 1 km
) AS v(name, latitude, longitude)
WHERE p.name = v.name
  AND p.is_demo;
