-- Hapi 2b: dataset sintetik për testimin e modelit të vlerësimit (KRITERET.md)
--
-- Të gjitha parcelat janë SINTETIKE (is_demo = true, verification_status = 'sintetike').
-- Nuk përfaqësojnë parcela reale dhe nuk janë të verifikuara.
--
-- Dataset-i është ndërtuar që të testojë çdo rregull të modelit:
--   ✅ parcela të pranueshme për Residential, Commercial dhe Industrial
--   ⚠️ rrugë private, pronësi në procedurë, barrë juridike, rrezik përmbytjeje,
--      rrezik mjedisor, destinim i panjohur, të dhëna të pamjaftueshme
--   ⛔ destinim bujqësor, pa qasje në rrugë
--
-- Ekzekutohet pas 20261128150000_add_parcel_scoring_attributes.sql.
-- Ekzekutimi: brenda BEGIN; ... ROLLBACK; për provë, brenda BEGIN; ... COMMIT; për aplikim.

-- 1. Plotësimi i 5 parcelave demo ekzistuese -----------------------------------------
-- Përditësohen sipas id-së; emri, komuna, sipërfaqja dhe çmimi nuk ndryshojnë.

UPDATE public.parcels AS p
SET zoning                         = v.zoning,
    road_access                    = v.road_access,
    road_ownership                 = v.road_ownership,
    has_water                      = v.has_water,
    has_electricity                = v.has_electricity,
    has_sewage                     = v.has_sewage,
    building_coefficient           = v.building_coefficient,
    distance_center_km             = v.distance_center_km,
    distance_essential_services_km = v.distance_essential_services_km,
    distance_public_transport_km   = v.distance_public_transport_km,
    slope_percentage               = v.slope_percentage,
    noise_level                    = v.noise_level,
    ownership_status               = v.ownership_status,
    has_legal_encumbrance          = v.has_legal_encumbrance,
    flood_risk                     = v.flood_risk,
    environmental_risk             = v.environmental_risk
FROM (VALUES
  -- id, zoning, road_access, road_ownership, ujë, rrymë, kanalizim, indeksi,
  -- qendra, institucionet, transporti, pjerrësia, zhurma, pronësia, barrë, përmbytje, mjedis
  ('42bf757b-ee57-4c0c-bff3-d6efe81bfe40'::uuid,  -- ✅ Residential
   'banesore',  'asfalt',  'publike', true, true, true,  0.50, 2.5, 1.2, 0.4,  4, 'e_qete',   'i_deklaruar_rregullt', false, 'i_ulet',  'i_ulet'),
  ('4f57f4da-da22-4cf4-948e-32a14621c7a5'::uuid,  -- ✅ Residential / Commercial
   'e_perzier', 'asfalt',  'publike', true, true, false, 0.80, 1.5, 0.8, 0.3,  3, 'mesatare', 'i_deklaruar_rregullt', false, 'i_ulet',  'i_ulet'),
  ('838230fc-aa64-463d-b4da-49e6df42afb0'::uuid,  -- ⛔ tokë bujqësore
   'bujqesore', 'makadam', 'publike', true, false, false, 0.10, 7.0, 4.0, 2.5, 12, 'e_qete',  'i_deklaruar_rregullt', false, 'mesatar', 'i_ulet'),
  ('68d80829-cf06-4476-bedb-1cedee94c463'::uuid,  -- ⚠️ rrugë private
   'banesore',  'asfalt',  'private', true, true, true,  0.60, 4.0, 1.5, 0.6,  6, 'mesatare', 'i_deklaruar_rregullt', false, 'i_ulet',  'i_ulet'),
  ('eab6d10e-e04e-4728-813b-a2784f6ebec4'::uuid,  -- ⚠️ pronësi në procedurë
   'e_perzier', 'makadam', 'publike', true, true, false, 0.60, 3.0, 2.0, 1.0,  5, 'e_qete',   'ne_procedure',         false, 'i_ulet',  'i_ulet')
) AS v(id, zoning, road_access, road_ownership, has_water, has_electricity, has_sewage,
       building_coefficient, distance_center_km, distance_essential_services_km,
       distance_public_transport_km, slope_percentage, noise_level, ownership_status,
       has_legal_encumbrance, flood_risk, environmental_risk)
WHERE p.id = v.id;

-- 2. Parcelat e reja sintetike -------------------------------------------------------

INSERT INTO public.parcels (
  name, location, area_m2, price_eur, is_demo,
  zoning, road_access, road_ownership, has_water, has_electricity, has_sewage,
  building_coefficient, distance_center_km, distance_essential_services_km,
  distance_public_transport_km, slope_percentage, noise_level,
  ownership_status, has_legal_encumbrance, flood_risk, environmental_risk
) VALUES
-- Mitrovica
  ('Parcela shembull (KRITERET §12), Mitrovica', 'Mitrovica', 800, 40000, true,       -- Shembulli A: Residential = 81
   'banesore',    'makadam',  'publike', true, true,  false, 0.40, 3.0,  2.0, 0.8,  8,  'e_qete',      'i_deklaruar_rregullt', false, 'i_ulet',  'i_ulet'),
  ('Zona industriale, Mitrovica', 'Mitrovica', 4000, 90000, true,                     -- ✅ Industrial
   'industriale', 'asfalt',   'publike', true, true,  false, 0.60, 6.0,  5.0, 2.0,  2,  'e_zhurmshme', 'i_deklaruar_rregullt', false, 'i_ulet',  'mesatar'),
  ('Pranë lumit, Mitrovica', 'Mitrovica', 1000, 30000, true,                          -- ⚠️ rrezik i lartë përmbytjeje
   'banesore',    'asfalt',   'publike', true, true,  true,  0.40, 2.0,  1.5, 0.7,  1,  'e_qete',      'i_deklaruar_rregullt', false, 'i_larte', 'i_ulet'),
  ('Pa qasje në rrugë, Mitrovica', 'Mitrovica', 900, 15000, true,                     -- ⛔ pa qasje
   'banesore',    'pa_qasje', NULL,      false, false, false, 0.30, 5.0, 3.0, 2.0, 10,  'e_qete',      'i_panjohur',           NULL,  'i_ulet',  'i_ulet'),
  ('Të dhëna të paplota, Mitrovica', 'Mitrovica', 1000, 35000, true,                  -- ⚠️ mbulimi < 70%
   'banesore',    'asfalt',   'publike', true, true,  NULL,  0.50, NULL, NULL, NULL, NULL, NULL,         'i_panjohur',           NULL,  NULL,      NULL),
-- Prishtina
  ('Qendër komerciale, Prishtinë', 'Prishtina', 1500, 220000, true,                   -- ✅ Commercial
   'komerciale',  'asfalt',   'publike', true, true,  true,  1.40, 1.0,  0.5, 0.2,  2,  'e_zhurmshme', 'i_deklaruar_rregullt', false, 'i_ulet',  'i_ulet'),
  ('Lagje banimi, Prishtinë', 'Prishtina', 600, 72000, true,                          -- ✅ Residential
   'banesore',    'asfalt',   'publike', true, true,  true,  0.60, 3.0,  0.8, 0.4,  3,  'e_qete',      'i_deklaruar_rregullt', false, 'i_ulet',  'i_ulet'),
  ('Parcelë me hipotekë, Prishtinë', 'Prishtina', 800, 95000, true,                   -- ⚠️ barrë juridike
   'e_perzier',   'asfalt',   'publike', true, true,  true,  1.00, 2.0,  1.0, 0.5,  4,  'mesatare',    'i_deklaruar_rregullt', true,  'i_ulet',  'i_ulet'),
  ('Periferi industriale, Prishtinë', 'Prishtina', 5000, 300000, true,                -- ✅ Industrial
   'industriale', 'asfalt',   'publike', true, true,  true,  0.70, 9.0,  6.0, 2.5,  3,  'e_zhurmshme', 'i_deklaruar_rregullt', false, 'i_ulet',  'mesatar'),
  ('Pranë deponisë, Prishtinë', 'Prishtina', 3000, 120000, true,                      -- ⚠️ rrezik i lartë mjedisor
   'industriale', 'makadam',  'publike', true, true,  false, 0.50, 8.0,  5.0, 3.0,  4,  'e_zhurmshme', 'i_deklaruar_rregullt', false, 'i_ulet',  'i_larte'),
  ('Kodër me pamje, Prishtinë', 'Prishtina', 900, 60000, true,                        -- ✅ Residential, pjerrësi e madhe
   'banesore',    'makadam',  'publike', true, true,  false, 0.40, 6.0,  3.0, 1.5, 22,  'e_qete',      'i_deklaruar_rregullt', false, 'i_ulet',  'i_ulet'),
-- Peja
  ('Destinim i panjohur, Pejë', 'Peja', 1200, 36000, true,                            -- ⚠️ destinim i panjohur
   NULL,          'asfalt',   'publike', true, true,  true,  0.50, 2.0,  1.0, 0.5,  3,  'e_qete',      'i_deklaruar_rregullt', false, 'i_ulet',  'i_ulet'),
  ('Rrugë kryesore, Pejë', 'Peja', 1000, 70000, true,                                 -- ✅ Commercial
   'komerciale',  'asfalt',   'publike', true, true,  true,  1.20, 1.5,  1.0, 0.3,  2,  'e_zhurmshme', 'i_deklaruar_rregullt', false, 'i_ulet',  'i_ulet'),
  ('Tokë bujqësore, Pejë', 'Peja', 2500, 25000, true,                                 -- ⛔ destinim bujqësor
   'bujqesore',   'makadam',  'publike', true, false, false, NULL, 8.0,  5.0, 4.0,  6,  'e_qete',      'i_deklaruar_rregullt', false, 'mesatar', 'i_ulet'),
  ('Rrugë private në periferi, Pejë', 'Peja', 1400, 33000, true,                      -- ⚠️ rrugë private
   'banesore',    'makadam',  'private', true, true,  false, 0.30, 7.0,  4.0, 2.0,  9,  'e_qete',      'i_deklaruar_rregullt', false, 'i_ulet',  'i_ulet'),
  ('Depo logjistike, Pejë', 'Peja', 3500, 80000, true,                                -- ✅ Industrial
   'industriale', 'asfalt',   'publike', true, true,  false, 0.60, 5.0,  4.0, 2.0,  3,  'mesatare',    'i_deklaruar_rregullt', false, 'i_ulet',  'i_ulet');
