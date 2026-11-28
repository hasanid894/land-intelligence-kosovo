-- Hapi 2a: kolonat që i duhen modelit të vlerësimit (KRITERET.md)
--
-- Çfarë bën:
--   1. Shton te parcels karakteristikat e përdorura nga pranueshmëria, faktorët F3–F8,
--      informacioni për verifikim V1–V4, burimi dhe statusi i verifikimit.
--   2. Lejon suitability_score të jetë NULL (pikët do të llogariten në aplikacion).
--   3. Shton min_area_m2 te investment_requests dhe kufizon vlerat e investment_type.
--
-- Çfarë nuk ndryshon: RLS, politikat, privilegjet, rreshtat ekzistues të kërkesave.
-- Kolonat e reja lejojnë NULL: informacioni që mungon trajtohet nga modeli (KRITERET §8).
--
-- Ekzekutimi: brenda BEGIN; ... ROLLBACK; për provë, brenda BEGIN; ... COMMIT; për aplikim.

-- 1. Parcelat: karakteristikat për vlerësim ------------------------------------------

ALTER TABLE public.parcels
  -- Pranueshmëria (KRITERET §4)
  ADD COLUMN zoning text,
  -- F3 Qasja dhe lloji i rrugës
  ADD COLUMN road_access text,
  ADD COLUMN road_ownership text,
  -- F4 Infrastruktura
  ADD COLUMN has_water boolean,
  ADD COLUMN has_electricity boolean,
  ADD COLUMN has_sewage boolean,
  -- F5 Indeksi i ndërtimit
  ADD COLUMN building_coefficient numeric(4, 2),
  -- F6 Afërsia me shërbimet
  ADD COLUMN distance_center_km numeric(5, 2),
  ADD COLUMN distance_essential_services_km numeric(5, 2),
  ADD COLUMN distance_public_transport_km numeric(5, 2),
  -- F7 Pjerrësia, F8 Qetësia
  ADD COLUMN slope_percentage numeric(5, 2),
  ADD COLUMN noise_level text,
  -- V1–V4 Informacioni për verifikim
  ADD COLUMN ownership_status text,
  ADD COLUMN has_legal_encumbrance boolean,
  ADD COLUMN flood_risk text,
  ADD COLUMN environmental_risk text,
  -- Burimi dhe statusi i verifikimit
  ADD COLUMN source text NOT NULL DEFAULT 'Dataset sintetik i ekipit',
  ADD COLUMN verification_status text NOT NULL DEFAULT 'sintetike';

-- Vetëm vlerat e lejuara (NULL lejohet: "informacion i padisponueshëm")
ALTER TABLE public.parcels
  ADD CONSTRAINT parcels_zoning_check
    CHECK (zoning IN ('banesore', 'komerciale', 'e_perzier', 'industriale', 'bujqesore')),
  ADD CONSTRAINT parcels_road_access_check
    CHECK (road_access IN ('asfalt', 'makadam', 'pa_qasje')),
  ADD CONSTRAINT parcels_road_ownership_check
    CHECK (road_ownership IN ('publike', 'private')),
  ADD CONSTRAINT parcels_building_coefficient_check
    CHECK (building_coefficient > 0 AND building_coefficient <= 10),
  ADD CONSTRAINT parcels_distances_check
    CHECK (distance_center_km >= 0
       AND distance_essential_services_km >= 0
       AND distance_public_transport_km >= 0),
  ADD CONSTRAINT parcels_slope_percentage_check
    CHECK (slope_percentage >= 0 AND slope_percentage <= 100),
  ADD CONSTRAINT parcels_noise_level_check
    CHECK (noise_level IN ('e_qete', 'mesatare', 'e_zhurmshme')),
  ADD CONSTRAINT parcels_ownership_status_check
    CHECK (ownership_status IN ('i_deklaruar_rregullt', 'ne_procedure', 'i_panjohur')),
  ADD CONSTRAINT parcels_flood_risk_check
    CHECK (flood_risk IN ('i_ulet', 'mesatar', 'i_larte')),
  ADD CONSTRAINT parcels_environmental_risk_check
    CHECK (environmental_risk IN ('i_ulet', 'mesatar', 'i_larte')),
  ADD CONSTRAINT parcels_verification_status_check
    CHECK (verification_status IN ('sintetike', 'e_deklaruar', 'e_verifikuar')),
  -- Një parcelë demo nuk mund të paraqitet si e verifikuar (AGENTS.md §12)
  ADD CONSTRAINT parcels_demo_is_synthetic_check
    CHECK (NOT is_demo OR verification_status = 'sintetike');

-- 2. Pikët nuk ruhen më me dorë ------------------------------------------------------
-- Kolona mbetet përkohësisht, sepse aplikacioni aktual e lexon.
-- Hiqet kur src/lib/scoring.ts të zëvendësojë pikët fikse.
ALTER TABLE public.parcels
  ALTER COLUMN suitability_score DROP NOT NULL;

-- 3. Kërkesat e investimit -----------------------------------------------------------

ALTER TABLE public.investment_requests
  ADD COLUMN min_area_m2 integer,
  ADD CONSTRAINT investment_requests_min_area_m2_check CHECK (min_area_m2 > 0);

-- Vlerat e lejuara për kërkesat e reja.
-- 'Business' lejohet përkohësisht, derisa aplikacioni të kalojë në 'Industrial'.
-- NOT VALID: rreshtat ekzistues (p.sh. 'Residential House') nuk preken.
ALTER TABLE public.investment_requests
  ADD CONSTRAINT investment_requests_investment_type_check
    CHECK (investment_type IN ('Residential', 'Commercial', 'Industrial', 'Business'))
    NOT VALID;
