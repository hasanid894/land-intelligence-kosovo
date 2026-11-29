/**
 * Comparison of two parcels (HARTA.md, Screen 5).
 *
 * Uses the existing ScoringResult of each parcel; it calculates no new scores.
 * For each factor it shows which parcel is stronger, then summarises the
 * differences in score, price per m², area, status and warnings.
 */

import type { RankedParcel } from './evaluate';
import type { FactorId } from './types';

/** Which parcel is stronger for a factor. */
export type FactorWinner = 'a' | 'b' | 'tie' | 'not_comparable';

export type FactorComparison = {
  id: FactorId;
  /** Same for both parcels: they are compared for the same investment type. */
  weight: number;
  scoreA: number | null;
  scoreB: number | null;
  winner: FactorWinner;
  /**
   * Points of the score difference (A − B) that come from this factor:
   * weight × (scoreA − scoreB) / 100. Positive favours A, negative favours B.
   * 0 when not comparable. Approximate when some data is missing, because the
   * weights are then redistributed (KRITERET §8).
   */
  scoreImpact: number;
};

export type ParcelComparisonResult = {
  a: RankedParcel;
  b: RankedParcel;
  factors: FactorComparison[];
  /** Number of factors where each parcel is stronger. */
  winsA: number;
  winsB: number;
  ties: number;
  /** Which parcel has the higher Suitability Score. */
  higherScore: 'a' | 'b' | 'tie';
  /** Which parcel is cheaper per m² (KRITERET §11). */
  lowerPricePerM2: 'a' | 'b' | 'tie';
};

/**
 * Only eligible parcels or parcels that need verification can be compared.
 * An ineligible parcel does not allow the investment at all (KRITERET §4).
 */
export function canCompare(parcel: RankedParcel): boolean {
  return parcel.result.status !== 'ineligible';
}

function pickHigher(valueA: number, valueB: number): 'a' | 'b' | 'tie' {
  if (valueA === valueB) return 'tie';
  return valueA > valueB ? 'a' : 'b';
}

/**
 * Factor scores are compared after rounding, as shown on screen:
 * 86.67 and 86.9 both appear as 87 and count as a tie.
 */
function compareFactor(weight: number, scoreA: number | null, scoreB: number | null): FactorWinner {
  if (weight === 0 || scoreA === null || scoreB === null) return 'not_comparable';
  return pickHigher(Math.round(scoreA), Math.round(scoreB));
}

export function compareParcels(a: RankedParcel, b: RankedParcel): ParcelComparisonResult {
  if (a.result.investmentType !== b.result.investmentType) {
    throw new Error('Parcels must be evaluated for the same investment type.');
  }

  const factors: FactorComparison[] = a.result.factors.map((factorA) => {
    const factorB = b.result.factors.find((factor) => factor.id === factorA.id);
    const scoreB = factorB ? factorB.score : null;
    const winner = compareFactor(factorA.weight, factorA.score, scoreB);
    return {
      id: factorA.id,
      weight: factorA.weight,
      scoreA: factorA.score,
      scoreB,
      winner,
      scoreImpact:
        winner === 'not_comparable'
          ? 0
          : (factorA.weight * ((factorA.score as number) - (scoreB as number))) / 100,
    };
  });

  const count = (winner: FactorWinner) =>
    factors.filter((factor) => factor.winner === winner).length;

  const lowerPrice = pickHigher(b.result.pricePerM2, a.result.pricePerM2);

  return {
    a,
    b,
    factors,
    winsA: count('a'),
    winsB: count('b'),
    ties: count('tie'),
    higherScore: pickHigher(a.result.score, b.result.score),
    lowerPricePerM2: lowerPrice,
  };
}
