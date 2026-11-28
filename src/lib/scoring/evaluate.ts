/**
 * Vlerësimi i plotë i një parcele (KRITERET.md §4, §8, §9) dhe renditja (§4.5).
 *
 *   evaluateParcel(parcela, kërkesa) → ScoringResult
 *   rankParcels(parcelat, kërkesa)   → parcelat e renditura me rezultatin e tyre
 *
 * Funksione të pastra: pa rrjet, pa gjendje, të njëjtat të dhëna → i njëjti rezultat.
 */

import { computeFactors, FACTOR_WEIGHTS, type FactorComputation } from './factors';
import {
  SCORING_MODEL_VERSION,
  type BlockingReason,
  type EligibilityStatus,
  type FactorAssessment,
  type FactorId,
  type FactorResult,
  type InvestmentType,
  type Parcel,
  type ScoringResult,
  type SearchCriteria,
  type WarningReason,
  type Zoning,
} from './types';

// ---------------------------------------------------------------------------
// Rregullat (KRITERET §4, §8, §9)
// ---------------------------------------------------------------------------

/** Përputhshmëria e destinimit me llojin e investimit (§4.2). */
export const ZONING_COMPATIBILITY: Record<Zoning, InvestmentType[]> = {
  banesore: ['Residential'],
  komerciale: ['Commercial'],
  e_perzier: ['Residential', 'Commercial'],
  industriale: ['Industrial'],
  bujqesore: [],
};

/** Nën këtë mbulim (%), rezultati konsiderohet i pasigurt (§8). */
export const MIN_DATA_COVERAGE = 70;

/** Pragjet për avantazh dhe kufizim (§9). */
const ADVANTAGE_MIN_SCORE = 80;
const LIMITATION_MAX_SCORE = 50;

const FACTOR_IDS: FactorId[] = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8'];

const STATUS_ORDER: Record<EligibilityStatus, number> = {
  eligible: 0,
  needs_verification: 1,
  ineligible: 2,
};

// ---------------------------------------------------------------------------
// Ndihmës
// ---------------------------------------------------------------------------

/**
 * Rrumbullakim në numër të plotë, 0.5 lart (§8).
 * Epsiloni korrigjon gabimet e vogla të numrave dhjetorë (p.sh. 59.99999999999999).
 */
function roundHalfUp(value: number): number {
  return Math.round(value + 1e-9);
}

function assessFactor(weight: number, score: number | null): FactorAssessment {
  if (weight === 0) return 'not_applicable';
  if (score === null) return 'unavailable';
  if (score >= ADVANTAGE_MIN_SCORE) return 'advantage';
  if (score <= LIMITATION_MAX_SCORE) return 'limitation';
  return 'neutral';
}

// ---------------------------------------------------------------------------
// Filtrat (KRITERET §3)
// ---------------------------------------------------------------------------

/**
 * A kalon parcela filtrat bazë?
 * Query-ja në Supabase i zbaton të njëjtat filtra; ky funksion i ruan edhe këtu,
 * që renditja të mos varet nga query-ja.
 */
export function matchesFilters(parcel: Parcel, criteria: SearchCriteria): boolean {
  return (
    parcel.location === criteria.location &&
    parcel.price_eur <= criteria.maxBudgetEur &&
    parcel.area_m2 >= criteria.minAreaM2 &&
    parcel.is_demo
  );
}

// ---------------------------------------------------------------------------
// Pranueshmëria (KRITERET §4)
// ---------------------------------------------------------------------------

function findBlockingReasons(parcel: Parcel, investmentType: InvestmentType): BlockingReason[] {
  const reasons: BlockingReason[] = [];

  if (parcel.zoning !== null && !ZONING_COMPATIBILITY[parcel.zoning].includes(investmentType)) {
    reasons.push('zoning_incompatible');
  }
  if (parcel.road_access === 'pa_qasje') {
    reasons.push('no_road_access');
  }

  return reasons;
}

function findWarnings(parcel: Parcel, dataCoverage: number): WarningReason[] {
  const warnings: WarningReason[] = [];

  if (parcel.zoning === null) warnings.push('zoning_unknown');
  if (parcel.road_access === null) warnings.push('road_unknown');
  if (parcel.road_access !== 'pa_qasje' && parcel.road_ownership === 'private') {
    warnings.push('private_road');
  }
  if (parcel.ownership_status === 'ne_procedure') warnings.push('ownership_in_procedure');
  if (parcel.has_legal_encumbrance === true) warnings.push('legal_encumbrance');
  if (parcel.flood_risk === 'i_larte') warnings.push('high_flood_risk');
  if (parcel.environmental_risk === 'i_larte') warnings.push('high_environmental_risk');
  if (dataCoverage < MIN_DATA_COVERAGE) warnings.push('low_data_coverage');

  return warnings;
}

// ---------------------------------------------------------------------------
// Vlerësimi i një parcele
// ---------------------------------------------------------------------------

export function evaluateParcel(parcel: Parcel, criteria: SearchCriteria): ScoringResult {
  const { investmentType } = criteria;
  const weights = FACTOR_WEIGHTS[investmentType];
  const computed: Record<FactorId, FactorComputation> = computeFactors(parcel, criteria);

  // 1. Faktorët me peshë dhe vlerësim
  const factors: FactorResult[] = FACTOR_IDS.map((id) => ({
    id,
    weight: weights[id],
    score: computed[id].score,
    coverage: computed[id].coverage,
    assessment: assessFactor(weights[id], computed[id].score),
    missingFields: computed[id].missingFields,
  }));

  // Faktorët me peshë 0 nuk ndikojnë as në pikë, as në mbulim (§7).
  const weighted = factors.filter((factor) => factor.weight > 0);

  // 2. Suitability Score: vetëm faktorët e disponueshëm (§8)
  const scored = weighted.filter((factor) => factor.score !== null);
  const scoreSum = scored.reduce((sum, factor) => sum + factor.weight * (factor.score as number), 0);
  const scoredWeight = scored.reduce((sum, factor) => sum + factor.weight, 0);
  const score = roundHalfUp(scoreSum / scoredWeight);

  // 3. Mbulimi i ponderuar i të dhënave (§8)
  const coveredWeight = weighted.reduce((sum, factor) => sum + factor.weight * factor.coverage, 0);
  const totalWeight = weighted.reduce((sum, factor) => sum + factor.weight, 0);
  const dataCoverage = roundHalfUp((coveredWeight / totalWeight) * 100);

  // 4. Pranueshmëria (§4)
  const blockingReasons = findBlockingReasons(parcel, investmentType);
  const warnings = findWarnings(parcel, dataCoverage);
  const status: EligibilityStatus =
    blockingReasons.length > 0
      ? 'ineligible'
      : warnings.length > 0
        ? 'needs_verification'
        : 'eligible';

  return {
    modelVersion: SCORING_MODEL_VERSION,
    parcelId: parcel.id,
    investmentType,
    status,
    blockingReasons,
    warnings,
    score,
    dataCoverage,
    factors,
    pricePerM2: Math.round((parcel.price_eur / parcel.area_m2) * 100) / 100,
  };
}

// ---------------------------------------------------------------------------
// Renditja (KRITERET §4.5)
// ---------------------------------------------------------------------------

export type RankedParcel = {
  parcel: Parcel;
  result: ScoringResult;
};

/**
 * Filtron, vlerëson dhe rendit parcelat:
 * 1. ✅ e pranueshme, 2. ⚠️ kërkon verifikim, 3. ⛔ e papranueshme;
 * brenda secilit grup sipas pikëve (nga më e larta), pastaj sipas emrit.
 */
export function rankParcels(parcels: Parcel[], criteria: SearchCriteria): RankedParcel[] {
  return parcels
    .filter((parcel) => matchesFilters(parcel, criteria))
    .map((parcel) => ({ parcel, result: evaluateParcel(parcel, criteria) }))
    .sort(
      (a, b) =>
        STATUS_ORDER[a.result.status] - STATUS_ORDER[b.result.status] ||
        b.result.score - a.result.score ||
        a.parcel.name.localeCompare(b.parcel.name)
    );
}
