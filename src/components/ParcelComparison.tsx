/**
 * Side-by-side comparison of two parcels (HARTA.md, Screen 5).
 *
 * Displays the result of compareParcels(); it calculates nothing itself.
 * Independent of navigation: everything comes through props.
 */

import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { FactorComparison, ParcelComparisonResult } from '../lib/scoring/compare';
import {
  FACTOR_LABELS,
  LEGAL_VERIFICATION_NOTE,
  STATUS_LABELS,
  WARNING_REASON_LABELS,
} from '../lib/scoring/messages';
import type { ScoringResult } from '../lib/scoring/types';

type Props = {
  comparison: ParcelComparisonResult;
  onClose?: () => void;
};

export default function ParcelComparison({ comparison, onClose }: Props) {
  const { a, b } = comparison;

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>COMPARE PARCELS</Text>
          <Text style={styles.title}>{a.result.investmentType} investment</Text>
        </View>
        {onClose && (
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.closeButton}>
            <Text style={styles.closeButtonText}>Clear</Text>
          </Pressable>
        )}
      </View>

      {/* Parcel names */}
      <View style={styles.row}>
        <Text style={styles.labelCell} />
        <Text style={[styles.valueCell, styles.parcelName]}>A · {a.parcel.name}</Text>
        <Text style={[styles.valueCell, styles.parcelName]}>B · {b.parcel.name}</Text>
      </View>

      {/* Key figures */}
      <Row
        label="Status"
        valueA={STATUS_LABELS[a.result.status]}
        valueB={STATUS_LABELS[b.result.status]}
        styleA={statusStyle(a.result.status)}
        styleB={statusStyle(b.result.status)}
      />
      <Row
        label="Suitability"
        valueA={String(a.result.score)}
        valueB={String(b.result.score)}
        winner={comparison.higherScore}
      />
      <Row
        label="Price / m²"
        valueA={formatPricePerM2(a.result.pricePerM2)}
        valueB={formatPricePerM2(b.result.pricePerM2)}
        winner={comparison.lowerPricePerM2}
      />
      <Row
        label="Area"
        valueA={`${a.parcel.area_m2.toLocaleString()} m²`}
        valueB={`${b.parcel.area_m2.toLocaleString()} m²`}
      />
      <Row
        label="Price"
        valueA={`€${a.parcel.price_eur.toLocaleString()}`}
        valueB={`€${b.parcel.price_eur.toLocaleString()}`}
      />
      <Row
        label="Data coverage"
        valueA={`${a.result.dataCoverage}%`}
        valueB={`${b.result.dataCoverage}%`}
      />

      {/* Factors */}
      <Text style={styles.sectionTitle}>Factors</Text>
      {comparison.factors.map((factor) => (
        <FactorRow key={factor.id} factor={factor} />
      ))}

      {/* Warnings */}
      <Text style={styles.sectionTitle}>To verify</Text>
      <WarningList label="A" result={a.result} />
      <WarningList label="B" result={b.result} />

      {/* Summary */}
      <Text style={styles.sectionTitle}>Summary</Text>
      <Text style={styles.summaryText}>{buildSummary(comparison)}</Text>
      <Text style={styles.legalNote}>{LEGAL_VERIFICATION_NOTE}</Text>
    </View>
  );
}

function Row({
  label,
  valueA,
  valueB,
  winner,
  styleA,
  styleB,
}: {
  label: string;
  valueA: string;
  valueB: string;
  winner?: 'a' | 'b' | 'tie';
  styleA?: object;
  styleB?: object;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.labelCell}>{label}</Text>
      <Text style={[styles.valueCell, winner === 'a' && styles.winnerValue, styleA]}>
        {valueA}
        {winner === 'a' ? ' ◀' : ''}
      </Text>
      <Text style={[styles.valueCell, winner === 'b' && styles.winnerValue, styleB]}>
        {valueB}
        {winner === 'b' ? ' ◀' : ''}
      </Text>
    </View>
  );
}

function FactorRow({ factor }: { factor: FactorComparison }) {
  const format = (score: number | null) => (score === null ? '–' : String(Math.round(score)));

  if (factor.weight === 0) {
    return (
      <Row label={FACTOR_LABELS[factor.id]} valueA="Not weighted" valueB="Not weighted" />
    );
  }

  return (
    <Row
      label={`${FACTOR_LABELS[factor.id]} (${factor.weight}% of score)`}
      valueA={format(factor.scoreA)}
      valueB={format(factor.scoreB)}
      winner={factor.winner === 'a' || factor.winner === 'b' ? factor.winner : undefined}
    />
  );
}

function WarningList({ label, result }: { label: string; result: ScoringResult }) {
  if (result.warnings.length === 0) {
    return <Text style={styles.listItem}>{label}: no warnings</Text>;
  }
  return (
    <>
      {result.warnings.map((warning) => (
        <Text key={`${label}-${warning}`} style={styles.warningText}>
          {label}: ⚠ {WARNING_REASON_LABELS[warning]}
        </Text>
      ))}
    </>
  );
}

/** Whole euros, the same format on every device. */
function formatPricePerM2(value: number): string {
  return `€${Math.round(value).toLocaleString()}`;
}

/**
 * Plain-language summary built only from the comparison data.
 * Starts with the score, then explains which factors make the difference:
 * counting factors alone can mislead, because factors have different weights.
 */
function buildSummary(comparison: ParcelComparisonResult): string {
  const { a, b, winsA, winsB, ties, factors, higherScore } = comparison;
  const parts: string[] = [];

  // 1. Score
  if (higherScore === 'tie') {
    parts.push(`Both parcels have the same suitability score (${a.result.score}).`);
  } else {
    const [high, low] = higherScore === 'a' ? [a, b] : [b, a];
    parts.push(
      `Parcel ${higherScore.toUpperCase()} has the higher suitability score ` +
        `(${high.result.score} vs ${low.result.score}).`
    );
  }

  // 2. Factor count
  parts.push(`A is stronger in ${winsA} factor(s), B in ${winsB}, with ${ties} tie(s).`);

  // 3. Factors with the largest impact on the score difference
  const biggest = factors
    .filter((factor) => factor.scoreImpact !== 0)
    .sort((x, y) => Math.abs(y.scoreImpact) - Math.abs(x.scoreImpact))
    .slice(0, 2)
    .map((factor) => `${FACTOR_LABELS[factor.id]} (${factor.scoreImpact > 0 ? 'A' : 'B'})`);
  if (biggest.length > 0) {
    parts.push(`The biggest differences come from ${biggest.join(' and ')}.`);
  }

  const needsVerification = [
    a.result.status === 'needs_verification' ? 'A' : null,
    b.result.status === 'needs_verification' ? 'B' : null,
  ].filter(Boolean);

  if (needsVerification.length > 0) {
    parts.push(
      `Parcel ${needsVerification.join(' and ')} needs verification before a decision.`
    );
  }

  return parts.join(' ');
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const COLORS = {
  navy: '#17324D',
  text: '#31465C',
  muted: '#7B8A9B',
  line: '#E8EDF3',
  green: '#3A9271',
  greenDark: '#267554',
  amberDark: '#A66D19',
  red: '#B34747',
  white: '#FFFFFF',
  blue: '#2F6FE4',
};

function statusStyle(status: ScoringResult['status']) {
  if (status === 'eligible') return { color: COLORS.greenDark, fontWeight: '700' as const };
  if (status === 'needs_verification') return { color: COLORS.amberDark, fontWeight: '700' as const };
  return { color: COLORS.red, fontWeight: '700' as const };
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: COLORS.white,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: '#BBD3FB',
    padding: 15,
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  headerText: {
    flex: 1,
  },
  eyebrow: {
    color: COLORS.green,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  title: {
    color: COLORS.navy,
    fontSize: 15,
    fontWeight: '700',
    marginTop: 3,
  },
  closeButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#EDF4FF',
  },
  closeButtonText: {
    color: COLORS.blue,
    fontSize: 12,
    fontWeight: '700',
  },
  row: {
    flexDirection: 'row',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  labelCell: {
    flex: 1.2,
    color: COLORS.muted,
    fontSize: 11,
    paddingRight: 6,
  },
  valueCell: {
    flex: 1,
    color: COLORS.text,
    fontSize: 12,
    paddingRight: 6,
  },
  parcelName: {
    color: COLORS.navy,
    fontWeight: '700',
    fontSize: 11,
  },
  winnerValue: {
    color: COLORS.greenDark,
    fontWeight: '800',
  },
  sectionTitle: {
    color: COLORS.navy,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 14,
    marginBottom: 4,
  },
  listItem: {
    color: COLORS.text,
    fontSize: 12,
    lineHeight: 18,
  },
  warningText: {
    color: '#8A5A12',
    fontSize: 12,
    lineHeight: 18,
  },
  summaryText: {
    color: COLORS.text,
    fontSize: 12,
    lineHeight: 18,
  },
  legalNote: {
    color: COLORS.muted,
    fontSize: 10,
    lineHeight: 15,
    fontStyle: 'italic',
    marginTop: 8,
  },
});
