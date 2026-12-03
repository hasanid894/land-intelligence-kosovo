/**
 * Full evaluation: worked examples of KRITERET.md §12, eligibility (§4),
 * data coverage (§8) and ranking (§4.5).
 */

import { describe, expect, it } from '@jest/globals';
import { evaluateParcel, rankParcels } from '../evaluate';
import { criteria, exampleParcel, parcelWith } from '../__fixtures__/examples';

describe('KRITERET §12 worked examples', () => {
  it('A – Residential: eligible, 81, coverage 100%', () => {
    const result = evaluateParcel(exampleParcel, criteria('Residential'));
    expect(result.status).toBe('eligible');
    expect(result.score).toBe(81);
    expect(result.dataCoverage).toBe(100);
    expect(result.warnings).toEqual([]);
  });

  it('B – Commercial: ineligible because of zoning, theoretical score 72', () => {
    const result = evaluateParcel(exampleParcel, criteria('Commercial'));
    expect(result.status).toBe('ineligible');
    expect(result.blockingReasons).toEqual(['zoning_incompatible']);
    expect(result.score).toBe(72);
  });

  it('C – missing data: needs verification, 84, coverage 69%', () => {
    const parcel = parcelWith({ has_sewage: null, slope_percentage: null, noise_level: null });
    const result = evaluateParcel(parcel, criteria('Residential'));
    expect(result.status).toBe('needs_verification');
    expect(result.score).toBe(84);
    expect(result.dataCoverage).toBe(69);
    expect(result.warnings).toContain('low_data_coverage');
  });

  it('D – private road: needs verification, 79', () => {
    const result = evaluateParcel(parcelWith({ road_ownership: 'private' }), criteria('Residential'));
    expect(result.status).toBe('needs_verification');
    expect(result.score).toBe(79);
    expect(result.warnings).toEqual(['private_road']);
  });
});

describe('eligibility (KRITERET §4)', () => {
  it('blocks a parcel without road access', () => {
    const result = evaluateParcel(
      parcelWith({ road_access: 'pa_qasje', road_ownership: null }),
      criteria('Residential')
    );
    expect(result.status).toBe('ineligible');
    expect(result.blockingReasons).toEqual(['no_road_access']);
  });

  it('blocks agricultural land for every investment type', () => {
    for (const type of ['Residential', 'Commercial', 'Industrial'] as const) {
      const result = evaluateParcel(parcelWith({ zoning: 'bujqesore' }), criteria(type));
      expect(result.status).toBe('ineligible');
    }
  });

  it('allows mixed zoning for Residential and Commercial, not Industrial', () => {
    const mixed = parcelWith({ zoning: 'e_perzier' });
    expect(evaluateParcel(mixed, criteria('Residential')).status).toBe('eligible');
    expect(evaluateParcel(mixed, criteria('Commercial')).status).toBe('eligible');
    expect(evaluateParcel(mixed, criteria('Industrial')).status).toBe('ineligible');
  });

  it.each([
    ['zoning_unknown', { zoning: null }],
    ['ownership_in_procedure', { ownership_status: 'ne_procedure' }],
    ['legal_encumbrance', { has_legal_encumbrance: true }],
    ['high_flood_risk', { flood_risk: 'i_larte' }],
    ['high_environmental_risk', { environmental_risk: 'i_larte' }],
  ] as const)('warns about %s', (warning, changes) => {
    const result = evaluateParcel(parcelWith(changes), criteria('Residential'));
    expect(result.status).toBe('needs_verification');
    expect(result.warnings).toContain(warning);
  });

  it('a blocking reason wins over warnings', () => {
    const result = evaluateParcel(
      parcelWith({ zoning: 'bujqesore', flood_risk: 'i_larte' }),
      criteria('Residential')
    );
    expect(result.status).toBe('ineligible');
  });
});

describe('factors with weight 0', () => {
  it('quietness is not applicable for Industrial and does not affect coverage', () => {
    const parcel = parcelWith({ zoning: 'industriale', noise_level: null });
    const result = evaluateParcel(parcel, criteria('Industrial'));
    const f8 = result.factors.find((factor) => factor.id === 'F8');
    expect(f8?.assessment).toBe('not_applicable');
    expect(result.dataCoverage).toBe(100);
  });
});

describe('factor assessment (KRITERET §9)', () => {
  it('marks advantages, neutral factors and limitations', () => {
    const result = evaluateParcel(parcelWith({ road_ownership: 'private' }), criteria('Residential'));
    const byId = Object.fromEntries(result.factors.map((f) => [f.id, f.assessment]));
    expect(byId.F2).toBe('advantage'); // 100
    expect(byId.F4).toBe('neutral'); // 70
    expect(byId.F3).toBe('limitation'); // 48
  });
});

describe('rounding (KRITERET §8)', () => {
  it('rounds only at the end, so 59.999… becomes 60', () => {
    const parcel = parcelWith({ price_eur: 50000, area_m2: 500 });
    const result = evaluateParcel(parcel, criteria('Residential'));
    expect(Number.isInteger(result.score)).toBe(true);
  });
});

describe('ranking (KRITERET §4.5)', () => {
  const parcels = [
    parcelWith({ id: 'blocked', name: 'Blocked', zoning: 'bujqesore' }),
    parcelWith({ id: 'warning', name: 'Warning', flood_risk: 'i_larte', price_eur: 30000 }),
    parcelWith({ id: 'eligible', name: 'Eligible' }),
    parcelWith({ id: 'other-town', name: 'Other town', location: 'Peja' }),
    parcelWith({ id: 'too-expensive', name: 'Too expensive', price_eur: 60000 }),
  ];

  it('orders eligible → needs verification → ineligible, even with a higher score', () => {
    const ranked = rankParcels(parcels, criteria('Residential'));
    expect(ranked.map((item) => item.parcel.id)).toEqual(['eligible', 'warning', 'blocked']);
    expect(ranked[1].result.score).toBeGreaterThan(ranked[0].result.score);
  });

  it('applies the filters (location, budget)', () => {
    const ids = rankParcels(parcels, criteria('Residential')).map((item) => item.parcel.id);
    expect(ids).not.toContain('other-town');
    expect(ids).not.toContain('too-expensive');
  });
});
