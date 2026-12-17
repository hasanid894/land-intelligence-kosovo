/**
 * Tipet e modelit të vlerësimit të parcelave.
 *
 * Burimi: KRITERET.md (versioni 1.0). Çdo ndryshim këtu duhet të përputhet me
 * dokumentin dhe me kufizimet CHECK në databazë (supabase/migrations).
 *
 * ScoringResult është kontrata e përbashkët:
 *  - ekranet (lista, Analiza, Krahasimi) e shfaqin;
 *  - Edge Function me AI e merr dhe e shpjegon, pa e ndryshuar.
 */

export const SCORING_MODEL_VERSION = '1.0';

// ---------------------------------------------------------------------------
// Hyrja
// ---------------------------------------------------------------------------

/** Lloji i investimit (KRITERET §2). */
export type InvestmentType = 'Residential' | 'Commercial' | 'Industrial';

/** Kërkesa e përdoruesit (KRITERET §1, §3). */
export type SearchCriteria = {
  investmentType: InvestmentType;
  location: string;
  minAreaM2: number;
  maxBudgetEur: number;
};

export type Zoning =
  | 'banesore'
  | 'komerciale'
  | 'e_perzier'
  | 'industriale'
  | 'bujqesore';

export type RoadAccess = 'asfalt' | 'makadam' | 'pa_qasje';
export type RoadOwnership = 'publike' | 'private';
export type NoiseLevel = 'e_qete' | 'mesatare' | 'e_zhurmshme';
export type OwnershipStatus = 'i_deklaruar_rregullt' | 'ne_procedure' | 'i_panjohur';
export type RiskLevel = 'i_ulet' | 'mesatar' | 'i_larte';
export type VerificationStatus = 'sintetike' | 'e_deklaruar' | 'e_verifikuar';

/**
 * Një rresht nga tabela public.parcels.
 * `null` do të thotë "informacion i padisponueshëm" (KRITERET §8):
 * nuk hamendësohet asnjë vlerë.
 */
export type Parcel = {
  id: string;
  name: string;
  location: string;
  area_m2: number;
  price_eur: number;
  is_demo: boolean;

  // Pranueshmëria (§4)
  zoning: Zoning | null;

  // F3 Qasja dhe lloji i rrugës
  road_access: RoadAccess | null;
  road_ownership: RoadOwnership | null;

  // F4 Infrastruktura
  has_water: boolean | null;
  has_electricity: boolean | null;
  has_sewage: boolean | null;

  // F5 Indeksi i ndërtimit
  building_coefficient: number | null;

  // F6 Afërsia me shërbimet
  distance_center_km: number | null;
  distance_essential_services_km: number | null;
  distance_public_transport_km: number | null;

  // F7 Pjerrësia, F8 Qetësia
  slope_percentage: number | null;
  noise_level: NoiseLevel | null;

  // V1–V4 Informacioni për verifikim (§10)
  ownership_status: OwnershipStatus | null;
  has_legal_encumbrance: boolean | null;
  flood_risk: RiskLevel | null;
  environmental_risk: RiskLevel | null;

  // Burimi dhe statusi i verifikimit
  source: string;
  verification_status: VerificationStatus;

  // Koordinatat për hartën (WGS 84). Opsionale: nuk përdoren nga vlerësimi,
  // dhe null do të thotë që lokacioni nuk dihet.
  latitude?: number | null;
  longitude?: number | null;
};

// ---------------------------------------------------------------------------
// Dalja
// ---------------------------------------------------------------------------

/** Faktorët e vlerësimit (KRITERET §5). */
export type FactorId = 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7' | 'F8';

/**
 * Si shfaqet faktori (KRITERET §9):
 *  - advantage: pikët ≥ 80
 *  - neutral: 51–79
 *  - limitation: ≤ 50
 *  - unavailable: mungojnë të dhënat → "Për verifikim"
 *  - not_applicable: pesha 0 për këtë lloj investimi
 */
export type FactorAssessment =
  | 'advantage'
  | 'neutral'
  | 'limitation'
  | 'unavailable'
  | 'not_applicable';

export type FactorResult = {
  id: FactorId;
  /** Pesha sipas llojit të investimit (KRITERET §7). */
  weight: number;
  /** 0–100; null kur faktori është i padisponueshëm. */
  score: number | null;
  /** 0–1: pjesa e të dhënave të faktorit që njihen (për mbulimin, §8). */
  coverage: number;
  assessment: FactorAssessment;
  /** Fushat që mungojnë dhe shfaqen "Për verifikim". */
  missingFields: (keyof Parcel)[];
};

/** Statusi i pranueshmërisë (KRITERET §4). */
export type EligibilityStatus = 'eligible' | 'needs_verification' | 'ineligible';

/** Pengesat kritike → ineligible (KRITERET §4.1). */
export type BlockingReason = 'zoning_incompatible' | 'no_road_access';

/** Paralajmërimet → needs_verification (KRITERET §4.3). */
export type WarningReason =
  | 'zoning_unknown'
  | 'road_unknown'
  | 'private_road'
  | 'ownership_in_procedure'
  | 'legal_encumbrance'
  | 'high_flood_risk'
  | 'high_environmental_risk'
  | 'low_data_coverage';

/** Rezultati i plotë i vlerësimit të një parcele. */
export type ScoringResult = {
  modelVersion: typeof SCORING_MODEL_VERSION;
  parcelId: string;
  investmentType: InvestmentType;
  status: EligibilityStatus;
  /** Pse parcela është e papranueshme (bosh nëse nuk është). */
  blockingReasons: BlockingReason[];
  /** Pse parcela kërkon verifikim (bosh nëse nuk ka paralajmërime). */
  warnings: WarningReason[];
  /**
   * Suitability Score 0–100, i rrumbullakuar.
   * Llogaritet edhe për parcelat e papranueshme; ekrani vendos nëse e shfaq (§4.5).
   */
  score: number;
  /** Mbulimi i ponderuar i të dhënave, 0–100 (%). */
  dataCoverage: number;
  factors: FactorResult[];
  /** Informacion shtesë, nuk pikëzohet (§11). */
  pricePerM2: number;
};
