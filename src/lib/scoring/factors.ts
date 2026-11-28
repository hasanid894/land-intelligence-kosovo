/**
 * Pikëzimi i faktorëve F1–F8 (KRITERET.md §6) dhe peshat (§7).
 *
 * Çdo funksion është i pastër: merr vlera dhe kthen pikët 0–100,
 * pa thirrje në rrjet dhe pa gjendje. Rrumbullakimi bëhet vetëm në fund (§8).
 */

import type { FactorId, InvestmentType, NoiseLevel, Parcel, SearchCriteria } from './types';

// ---------------------------------------------------------------------------
// Peshat (KRITERET §7)
// ---------------------------------------------------------------------------

export const FACTOR_WEIGHTS: Record<InvestmentType, Record<FactorId, number>> = {
  Residential: { F1: 15, F2: 5, F3: 15, F4: 20, F5: 10, F6: 10, F7: 10, F8: 15 },
  Commercial: { F1: 15, F2: 5, F3: 25, F4: 15, F5: 15, F6: 15, F7: 5, F8: 5 },
  Industrial: { F1: 15, F2: 20, F3: 20, F4: 20, F5: 10, F6: 5, F7: 10, F8: 0 },
};

// ---------------------------------------------------------------------------
// Rezultati i një faktori para peshimit
// ---------------------------------------------------------------------------

export type FactorComputation = {
  /** 0–100; null kur faktori është i padisponueshëm. */
  score: number | null;
  /** 0–1: pjesa e të dhënave të faktorit që njihen. */
  coverage: number;
  /** Fushat që mungojnë → "Për verifikim". */
  missingFields: (keyof Parcel)[];
};

const available = (score: number): FactorComputation => ({
  score,
  coverage: 1,
  missingFields: [],
});

const unavailable = (missingFields: (keyof Parcel)[]): FactorComputation => ({
  score: null,
  coverage: 0,
  missingFields,
});

// ---------------------------------------------------------------------------
// Ndihmës: interpolimi linear
// ---------------------------------------------------------------------------

/**
 * 100 deri te `good`, 10 nga `bad` e tutje, linear në mes.
 * Përdoret kur vlera më e vogël është më e mirë (largësitë, pjerrësia).
 */
function decreasingScore(value: number, good: number, bad: number): number {
  if (value <= good) return 100;
  if (value >= bad) return 10;
  return 100 - ((value - good) / (bad - good)) * 90;
}

/** Mesatarja e ponderuar vetëm e vlerave të njohura. */
function weightedAverage(parts: { weight: number; score: number }[]): number {
  const totalWeight = parts.reduce((sum, part) => sum + part.weight, 0);
  const total = parts.reduce((sum, part) => sum + part.weight * part.score, 0);
  return total / totalWeight;
}

// ---------------------------------------------------------------------------
// F1 – Çmimi ndaj buxhetit
// ---------------------------------------------------------------------------

/** r ≤ 0.70 → 100; përndryshe 100 − (r − 0.70) / 0.30 × 40 (r = 1.00 → 60). */
export function scorePrice(priceEur: number, maxBudgetEur: number): number {
  const ratio = priceEur / maxBudgetEur;
  if (ratio <= 0.7) return 100;
  return 100 - ((ratio - 0.7) / 0.3) * 40;
}

// ---------------------------------------------------------------------------
// F2 – Sipërfaqja ndaj minimumit
// ---------------------------------------------------------------------------

/** a ≥ 1.50 → 100; përndryshe 60 + (a − 1.00) / 0.50 × 40 (a = 1.00 → 60). */
export function scoreArea(areaM2: number, minAreaM2: number): number {
  const ratio = areaM2 / minAreaM2;
  if (ratio >= 1.5) return 100;
  return 60 + ((ratio - 1) / 0.5) * 40;
}

// ---------------------------------------------------------------------------
// F3 – Qasja dhe lloji i rrugës
// ---------------------------------------------------------------------------

const ROAD_SURFACE_SCORES = { asfalt: 100, makadam: 60 } as const;
const ROAD_OWNERSHIP_FACTORS = { publike: 1.0, private: 0.8 } as const;

/**
 * Pikët e sipërfaqes × koeficienti i pronësisë.
 * `pa_qasje` është pengesë kritike (§4.1); këtu merr 0, sepse mungesa e qasjes
 * është fakt i njohur, jo informacion që mungon.
 */
export function scoreRoad(parcel: Parcel): FactorComputation {
  const { road_access, road_ownership } = parcel;

  if (road_access === 'pa_qasje') return available(0);

  const missing: (keyof Parcel)[] = [];
  if (road_access === null) missing.push('road_access');
  if (road_ownership === null) missing.push('road_ownership');
  if (road_access === null || road_ownership === null) return unavailable(missing);

  return available(
    ROAD_SURFACE_SCORES[road_access] * ROAD_OWNERSHIP_FACTORS[road_ownership]
  );
}

// ---------------------------------------------------------------------------
// F4 – Infrastruktura
// ---------------------------------------------------------------------------

type InfrastructureField = 'has_water' | 'has_electricity' | 'has_sewage';

export const INFRASTRUCTURE_SUBWEIGHTS: Record<
  InvestmentType,
  Record<InfrastructureField, number>
> = {
  Residential: { has_water: 0.4, has_electricity: 0.3, has_sewage: 0.3 },
  Commercial: { has_water: 0.3, has_electricity: 0.4, has_sewage: 0.3 },
  Industrial: { has_water: 0.3, has_electricity: 0.5, has_sewage: 0.2 },
};

/**
 * Çdo shërbim i disponueshëm = 100, që mungon = 0.
 * Shërbimet e panjohura (null) nuk llogariten dhe ulin mbulimin.
 */
export function scoreInfrastructure(
  parcel: Parcel,
  investmentType: InvestmentType
): FactorComputation {
  const subweights = INFRASTRUCTURE_SUBWEIGHTS[investmentType];
  const fields = Object.keys(subweights) as InfrastructureField[];

  const known = fields.filter((field) => parcel[field] !== null);
  const missingFields = fields.filter((field) => parcel[field] === null);

  if (known.length === 0) return unavailable(missingFields);

  return {
    score: weightedAverage(
      known.map((field) => ({
        weight: subweights[field],
        score: parcel[field] ? 100 : 0,
      }))
    ),
    coverage: known.reduce((sum, field) => sum + subweights[field], 0),
    missingFields,
  };
}

// ---------------------------------------------------------------------------
// F5 – Indeksi i ndërtimit
// ---------------------------------------------------------------------------

export const BUILDING_COEFFICIENT_RANGES: Record<InvestmentType, { min: number; max: number }> = {
  Residential: { min: 0.2, max: 0.6 },
  Commercial: { min: 0.4, max: 1.2 },
  Industrial: { min: 0.3, max: 0.8 },
};

/** c ≤ c_min → 40; c ≥ c_max → 100; linear në mes. */
export function scoreBuildingCoefficient(
  coefficient: number,
  investmentType: InvestmentType
): number {
  const { min, max } = BUILDING_COEFFICIENT_RANGES[investmentType];
  if (coefficient <= min) return 40;
  if (coefficient >= max) return 100;
  return 40 + ((coefficient - min) / (max - min)) * 60;
}

// ---------------------------------------------------------------------------
// F6 – Afërsia me shërbimet
// ---------------------------------------------------------------------------

type ProximityField =
  | 'distance_center_km'
  | 'distance_essential_services_km'
  | 'distance_public_transport_km';

/** Largësia e mirë dhe e dobët për secilin nën-faktor (km). */
export const PROXIMITY_THRESHOLDS: Record<ProximityField, { good: number; bad: number }> = {
  distance_center_km: { good: 2, bad: 12 },
  distance_essential_services_km: { good: 1, bad: 7 },
  distance_public_transport_km: { good: 0.5, bad: 3.5 },
};

export const PROXIMITY_SUBWEIGHTS: Record<InvestmentType, Record<ProximityField, number>> = {
  Residential: {
    distance_center_km: 0.3,
    distance_essential_services_km: 0.4,
    distance_public_transport_km: 0.3,
  },
  Commercial: {
    distance_center_km: 0.6,
    distance_essential_services_km: 0.1,
    distance_public_transport_km: 0.3,
  },
  Industrial: {
    distance_center_km: 0.5,
    distance_essential_services_km: 0.1,
    distance_public_transport_km: 0.4,
  },
};

/** Mesatarja e ponderuar e largësive të njohura. */
export function scoreProximity(
  parcel: Parcel,
  investmentType: InvestmentType
): FactorComputation {
  const subweights = PROXIMITY_SUBWEIGHTS[investmentType];
  const fields = Object.keys(subweights) as ProximityField[];

  const known = fields.filter((field) => parcel[field] !== null);
  const missingFields = fields.filter((field) => parcel[field] === null);

  if (known.length === 0) return unavailable(missingFields);

  return {
    score: weightedAverage(
      known.map((field) => {
        const { good, bad } = PROXIMITY_THRESHOLDS[field];
        return {
          weight: subweights[field],
          score: decreasingScore(parcel[field] as number, good, bad),
        };
      })
    ),
    coverage: known.reduce((sum, field) => sum + subweights[field], 0),
    missingFields,
  };
}

// ---------------------------------------------------------------------------
// F7 – Pjerrësia e terrenit
// ---------------------------------------------------------------------------

/** s ≤ 5% → 100; s ≥ 25% → 10; linear në mes. */
export function scoreSlope(slopePercentage: number): number {
  return decreasingScore(slopePercentage, 5, 25);
}

// ---------------------------------------------------------------------------
// F8 – Qetësia dhe komoditeti
// ---------------------------------------------------------------------------

export const NOISE_SCORES: Record<NoiseLevel, number> = {
  e_qete: 100,
  mesatare: 60,
  e_zhurmshme: 20,
};

// ---------------------------------------------------------------------------
// Të gjithë faktorët për një parcelë
// ---------------------------------------------------------------------------

/** Llogarit F1–F8 për një parcelë, para peshimit. */
export function computeFactors(
  parcel: Parcel,
  criteria: SearchCriteria
): Record<FactorId, FactorComputation> {
  const { investmentType } = criteria;

  return {
    F1: available(scorePrice(parcel.price_eur, criteria.maxBudgetEur)),
    F2: available(scoreArea(parcel.area_m2, criteria.minAreaM2)),
    F3: scoreRoad(parcel),
    F4: scoreInfrastructure(parcel, investmentType),
    F5:
      parcel.building_coefficient === null
        ? unavailable(['building_coefficient'])
        : available(scoreBuildingCoefficient(parcel.building_coefficient, investmentType)),
    F6: scoreProximity(parcel, investmentType),
    F7:
      parcel.slope_percentage === null
        ? unavailable(['slope_percentage'])
        : available(scoreSlope(parcel.slope_percentage)),
    F8:
      parcel.noise_level === null
        ? unavailable(['noise_level'])
        : available(NOISE_SCORES[parcel.noise_level]),
  };
}
