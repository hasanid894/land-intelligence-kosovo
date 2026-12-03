/**
 * Test data for the scoring model.
 * The base parcel and request are the worked example from KRITERET.md §12.
 */

import type { Parcel, SearchCriteria } from '../types';

/** KRITERET §12: €40,000 · 800 m² · makadam/publike · water + electricity, no sewage. */
export const exampleParcel: Parcel = {
  id: 'example',
  name: 'Parcela shembull',
  location: 'Mitrovica',
  area_m2: 800,
  price_eur: 40000,
  is_demo: true,
  zoning: 'banesore',
  road_access: 'makadam',
  road_ownership: 'publike',
  has_water: true,
  has_electricity: true,
  has_sewage: false,
  building_coefficient: 0.4,
  distance_center_km: 3,
  distance_essential_services_km: 2,
  distance_public_transport_km: 0.8,
  slope_percentage: 8,
  noise_level: 'e_qete',
  ownership_status: 'i_deklaruar_rregullt',
  has_legal_encumbrance: false,
  flood_risk: 'i_ulet',
  environmental_risk: 'i_ulet',
  source: 'test',
  verification_status: 'sintetike',
};

/** KRITERET §12: budget €50,000 · minimum area 500 m². */
export function criteria(
  investmentType: SearchCriteria['investmentType'] = 'Residential'
): SearchCriteria {
  return {
    investmentType,
    location: 'Mitrovica',
    minAreaM2: 500,
    maxBudgetEur: 50000,
  };
}

/** Copy of the example parcel with some fields changed. */
export function parcelWith(changes: Partial<Parcel>): Parcel {
  return { ...exampleParcel, ...changes };
}
