/**
 * Factor scoring (KRITERET.md §6) and weights (§7).
 */

import { describe, expect, it } from '@jest/globals';
import {
  computeFactors,
  FACTOR_WEIGHTS,
  scoreArea,
  scoreBuildingCoefficient,
  scorePrice,
  scoreRoad,
  scoreSlope,
} from '../factors';
import { criteria, exampleParcel, parcelWith } from '../__fixtures__/examples';

describe('weights (KRITERET §7)', () => {
  it.each(['Residential', 'Commercial', 'Industrial'] as const)(
    '%s weights add up to 100',
    (type) => {
      const total = Object.values(FACTOR_WEIGHTS[type]).reduce((sum, w) => sum + w, 0);
      expect(total).toBe(100);
    }
  );
});

describe('F1 price vs. budget', () => {
  it('gives 100 up to 70% of the budget', () => {
    expect(scorePrice(35000, 50000)).toBe(100);
    expect(scorePrice(20000, 50000)).toBe(100);
  });
  it('falls linearly to 60 at the full budget', () => {
    expect(scorePrice(40000, 50000)).toBeCloseTo(86.67, 2);
    expect(scorePrice(50000, 50000)).toBeCloseTo(60, 10);
  });
});

describe('F2 area vs. minimum', () => {
  it('gives 60 at the minimum and 100 from 1.5 × minimum', () => {
    expect(scoreArea(500, 500)).toBe(60);
    expect(scoreArea(750, 500)).toBe(100);
    expect(scoreArea(1000, 500)).toBe(100);
    expect(scoreArea(625, 500)).toBe(80);
  });
});

describe('F3 road access', () => {
  it('multiplies surface score by ownership factor', () => {
    expect(scoreRoad(parcelWith({ road_access: 'asfalt', road_ownership: 'publike' })).score).toBe(100);
    expect(scoreRoad(parcelWith({ road_access: 'asfalt', road_ownership: 'private' })).score).toBe(80);
    expect(scoreRoad(parcelWith({ road_access: 'makadam', road_ownership: 'publike' })).score).toBe(60);
    expect(scoreRoad(parcelWith({ road_access: 'makadam', road_ownership: 'private' })).score).toBe(48);
  });
  it('treats no access as a known fact (0), not as missing data', () => {
    const result = scoreRoad(parcelWith({ road_access: 'pa_qasje', road_ownership: null }));
    expect(result).toEqual({ score: 0, coverage: 1, missingFields: [] });
  });
  it('is unavailable when road data is missing', () => {
    const result = scoreRoad(parcelWith({ road_access: null, road_ownership: null }));
    expect(result.score).toBeNull();
    expect(result.missingFields).toEqual(['road_access', 'road_ownership']);
  });
});

describe('F4 infrastructure', () => {
  it('counts a missing service (false) as 0 points', () => {
    const f4 = computeFactors(exampleParcel, criteria('Residential')).F4;
    expect(f4.score).toBeCloseTo(70, 10); // 0.4 × 100 + 0.3 × 100 + 0.3 × 0
    expect(f4.coverage).toBe(1);
  });
  it('excludes an unknown service (null) and lowers coverage', () => {
    const f4 = computeFactors(parcelWith({ has_sewage: null }), criteria('Residential')).F4;
    expect(f4.score).toBeCloseTo(100, 10);
    expect(f4.coverage).toBeCloseTo(0.7, 10);
    expect(f4.missingFields).toEqual(['has_sewage']);
  });
});

describe('F5 building index', () => {
  it('interpolates between the type-specific limits', () => {
    expect(scoreBuildingCoefficient(0.4, 'Residential')).toBeCloseTo(70, 10);
    expect(scoreBuildingCoefficient(0.2, 'Residential')).toBe(40);
    expect(scoreBuildingCoefficient(0.6, 'Residential')).toBe(100);
    expect(scoreBuildingCoefficient(0.4, 'Commercial')).toBe(40);
  });
});

describe('F6 proximity', () => {
  it('uses the Residential sub-weights (KRITERET §12 example)', () => {
    // centre 3 km → 91, services 2 km → 85, transport 0.8 km → 91
    const f6 = computeFactors(exampleParcel, criteria('Residential')).F6;
    expect(f6.score).toBeCloseTo(88.6, 10);
  });
  it('uses different sub-weights for Commercial', () => {
    const f6 = computeFactors(exampleParcel, criteria('Commercial')).F6;
    expect(f6.score).toBeCloseTo(90.4, 10);
  });
});

describe('F7 slope', () => {
  it('gives 100 up to 5% and 10 from 25%', () => {
    expect(scoreSlope(5)).toBe(100);
    expect(scoreSlope(8)).toBeCloseTo(86.5, 10);
    expect(scoreSlope(25)).toBe(10);
    expect(scoreSlope(40)).toBe(10);
  });
});
