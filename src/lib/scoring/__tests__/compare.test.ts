/**
 * Comparison of two parcels (HARTA.md, Screen 5).
 */

import { describe, expect, it } from '@jest/globals';
import { canCompare, compareParcels } from '../compare';
import { rankParcels } from '../evaluate';
import { criteria, parcelWith } from '../__fixtures__/examples';

const parcelA = parcelWith({ id: 'a', name: 'A' });
const parcelB = parcelWith({
  id: 'b',
  name: 'B',
  price_eur: 30000,
  area_m2: 1000,
  road_access: 'asfalt',
  has_sewage: true,
  slope_percentage: 1,
  distance_center_km: 2,
  distance_essential_services_km: 1.5,
  distance_public_transport_km: 0.7,
});

function rank() {
  const ranked = rankParcels([parcelA, parcelB], criteria('Residential'));
  const a = ranked.find((item) => item.parcel.id === 'a')!;
  const b = ranked.find((item) => item.parcel.id === 'b')!;
  return { a, b };
}

describe('compareParcels', () => {
  it('finds the stronger parcel for each factor', () => {
    const { a, b } = rank();
    const comparison = compareParcels(a, b);
    const winners = Object.fromEntries(comparison.factors.map((f) => [f.id, f.winner]));
    expect(winners).toEqual({
      F1: 'b', F2: 'tie', F3: 'b', F4: 'b', F5: 'tie', F6: 'b', F7: 'b', F8: 'tie',
    });
    expect(comparison.winsA).toBe(0);
    expect(comparison.winsB).toBe(5);
    expect(comparison.ties).toBe(3);
    expect(comparison.higherScore).toBe('b');
    expect(comparison.lowerPricePerM2).toBe('b');
  });

  it('score impacts add up to the unrounded score difference', () => {
    const { a, b } = rank();
    const comparison = compareParcels(a, b);
    const totalImpact = comparison.factors.reduce((sum, f) => sum + f.scoreImpact, 0);
    expect(Math.abs(totalImpact - (a.result.score - b.result.score))).toBeLessThan(1);
  });

  it('refuses parcels evaluated for different investment types', () => {
    const { a, b } = rank();
    const other = { ...b, result: { ...b.result, investmentType: 'Industrial' as const } };
    expect(() => compareParcels(a, other)).toThrow();
  });
});

describe('canCompare', () => {
  it('excludes ineligible parcels', () => {
    const [blocked] = rankParcels(
      [parcelWith({ id: 'x', zoning: 'bujqesore' })],
      criteria('Residential')
    );
    expect(canCompare(blocked)).toBe(false);
    expect(canCompare(rank().a)).toBe(true);
  });
});
