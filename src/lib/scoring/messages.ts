/**
 * User-facing texts for scoring results.
 *
 * The scoring logic returns codes (e.g. 'private_road'); this file turns them
 * into text. Keeping all texts here means the UI can be translated later
 * without touching the logic. Meaning follows KRITERET.md §4 and §10.
 */

import type { BlockingReason, EligibilityStatus, WarningReason } from './types';

export const STATUS_LABELS: Record<EligibilityStatus, string> = {
  eligible: 'Eligible',
  needs_verification: 'Needs verification',
  ineligible: 'Not eligible',
};

/** Critical obstacles: the parcel is not recommended (KRITERET §4.1). */
export const BLOCKING_REASON_LABELS: Record<BlockingReason, string> = {
  zoning_incompatible: 'Land use (zoning) does not allow this type of investment.',
  no_road_access: 'The parcel has no road access.',
};

/** Warnings: the parcel needs verification (KRITERET §4.3). */
export const WARNING_REASON_LABELS: Record<WarningReason, string> = {
  zoning_unknown: 'Land use (zoning) is unknown. Verify it with the municipality.',
  road_unknown: 'Road access is unknown and needs verification.',
  private_road: 'Private road. The legal right of way must be verified.',
  ownership_in_procedure: 'Ownership is in procedure. Verify it at the cadastre.',
  legal_encumbrance: 'Legal encumbrance (mortgage, dispute or restriction).',
  high_flood_risk: 'High flood risk area.',
  high_environmental_risk: 'Near pollution sources. An environmental assessment is needed.',
  low_data_coverage: 'Insufficient data for a reliable assessment.',
};

/** Always shown with results (KRITERET §10). */
export const LEGAL_VERIFICATION_NOTE =
  'Ownership and legal encumbrances must always be verified at the cadastre and with a notary.';
