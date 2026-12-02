/**
 * Parcel suitability analysis (HARTA.md, Screen 4).
 *
 * Shows the ScoringResult in an explainable way: score, status, the eight
 * factors with their weights, advantages, limitations, what must be verified,
 * and the optional AI explanation. Scoring values come from src/lib/scoring.
 *
 * Independent of navigation: it receives everything through props, so it can
 * be placed in any screen.
 */

import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { AiExplanationState } from '../lib/ai/types';
import {
  ASSESSMENT_LABELS,
  BLOCKING_REASON_LABELS,
  FACTOR_LABELS,
  FIELD_LABELS,
  LEGAL_VERIFICATION_NOTE,
  STATUS_LABELS,
  WARNING_REASON_LABELS,
} from '../lib/scoring/messages';
import type { FactorAssessment, FactorResult, Parcel, ScoringResult } from '../lib/scoring/types';

type Props = {
  parcel: Parcel;
  result: ScoringResult;
  aiExplanation?: AiExplanationState;
  aiCooldown?: boolean;
  onGenerateAiExplanation?: () => void;
  onRetryAiExplanation?: () => void;
};

export default function ParcelAnalysis({
  parcel,
  result,
  aiExplanation = { status: 'idle' },
  aiCooldown = false,
  onGenerateAiExplanation,
  onRetryAiExplanation,
}: Props) {
  const advantages = result.factors.filter((factor) => factor.assessment === 'advantage');
  const limitations = result.factors.filter((factor) => factor.assessment === 'limitation');
  const missingFields = result.factors
    .filter((factor) => factor.weight > 0)
    .flatMap((factor) => factor.missingFields);

  return (
    <View style={styles.container}>
      {/* Score and status */}
      <View style={styles.summaryRow}>
        <View style={styles.summaryText}>
          <Text style={styles.eyebrow}>SUITABILITY ANALYSIS</Text>
          <Text style={styles.investmentType}>
            {result.investmentType} investment
          </Text>
          <Text style={[styles.status, statusStyle(result.status)]}>
            {STATUS_LABELS[result.status]}
          </Text>
        </View>
        <View style={styles.scoreBox}>
          <Text style={styles.scoreNumber}>
            {result.status === 'ineligible' ? '–' : result.score}
          </Text>
          <Text style={styles.scoreLabel}>/ 100</Text>
        </View>
      </View>

      <View style={styles.metaRow}>
        <Text style={styles.metaText}>Data coverage: {result.dataCoverage}%</Text>
        <Text style={styles.metaText}>
          €{Math.round(result.pricePerM2).toLocaleString()} / m²
        </Text>
        <Text style={styles.metaText}>Source: {parcel.verification_status}</Text>
      </View>

      {/* Blocking reasons and warnings */}
      {result.blockingReasons.map((reason) => (
        <Text key={reason} style={styles.blockingText}>
          ✕ {BLOCKING_REASON_LABELS[reason]}
        </Text>
      ))}
      {result.warnings.map((warning) => (
        <Text key={warning} style={styles.warningText}>
          ⚠ {WARNING_REASON_LABELS[warning]}
        </Text>
      ))}

      {/* Eight factors */}
      <Text style={styles.sectionTitle}>Factors</Text>
      {result.factors.map((factor) => (
        <FactorRow key={factor.id} factor={factor} />
      ))}

      {/* Advantages and limitations */}
      {advantages.length > 0 && (
        <>
          <Text style={styles.sectionTitle}>Advantages</Text>
          {advantages.map((factor) => (
            <Text key={factor.id} style={styles.listItem}>
              ✓ {FACTOR_LABELS[factor.id]}
            </Text>
          ))}
        </>
      )}
      {limitations.length > 0 && (
        <>
          <Text style={styles.sectionTitle}>Limitations</Text>
          {limitations.map((factor) => (
            <Text key={factor.id} style={styles.listItem}>
              – {FACTOR_LABELS[factor.id]}
            </Text>
          ))}
        </>
      )}

      {/* To verify */}
      <Text style={styles.sectionTitle}>To verify</Text>
      {missingFields.length === 0 && (
        <Text style={styles.listItem}>All scoring data is available.</Text>
      )}
      {missingFields.map((field) => (
        <Text key={field} style={styles.listItem}>
          ? {FIELD_LABELS[field] ?? field}: information unavailable
        </Text>
      ))}
      <Text style={styles.legalNote}>{LEGAL_VERIFICATION_NOTE}</Text>

      {/* AI explanation */}
      <AiSection
        state={aiExplanation}
        cooldown={aiCooldown}
        onGenerate={onGenerateAiExplanation}
        onRetry={onRetryAiExplanation}
      />
    </View>
  );
}

function FactorRow({ factor }: { factor: FactorResult }) {
  const hasScore = factor.score !== null && factor.weight > 0;
  const score = factor.score === null ? null : Math.round(factor.score);

  return (
    <View style={styles.factorRow}>
      <View style={styles.factorHeader}>
        <Text style={styles.factorLabel}>{FACTOR_LABELS[factor.id]}</Text>
        <Text style={styles.factorWeight}>{factor.weight}% of the score</Text>
      </View>
      <View style={styles.barTrack}>
        {hasScore && (
          <View
            style={[
              styles.barFill,
              assessmentColor(factor.assessment),
              { width: `${score}%` },
            ]}
          />
        )}
      </View>
      <Text style={styles.factorAssessment}>
        {hasScore ? `${score} · ` : ''}
        {ASSESSMENT_LABELS[factor.assessment]}
      </Text>
    </View>
  );
}

function AiSection({
  state,
  cooldown,
  onGenerate,
  onRetry,
}: {
  state: AiExplanationState;
  cooldown: boolean;
  onGenerate?: () => void;
  onRetry?: () => void;
}) {
  if (state.status === 'idle' && !onGenerate) return null;

  const action = state.status === 'idle' ? onGenerate : state.status === 'error' ? onRetry : undefined;

  return (
    <View style={styles.aiBox}>
      <Text style={styles.aiTitle}>AI explanation</Text>

      {state.status === 'loading' && (
        <View style={styles.aiLoading}>
          <ActivityIndicator />
          <Text style={styles.aiText}>Generating explanation...</Text>
        </View>
      )}

      {state.status === 'error' && (
        <Text style={styles.aiText}>{state.message}</Text>
      )}

      {action && (
        <>
          {cooldown && (
            <Text style={styles.aiText}>Please wait before requesting another AI analysis.</Text>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: cooldown }}
            disabled={cooldown}
            onPress={action}
            style={[styles.retryButton, cooldown && styles.disabledButton]}
          >
            <Text style={styles.retryButtonText}>
              {state.status === 'idle' ? 'Generate AI Analysis' : 'Try again'}
            </Text>
          </Pressable>
        </>
      )}

      {state.status === 'success' && (
        <>
          <Text style={styles.aiText}>{state.explanation.summary}</Text>
          <AiList title="Strengths" items={state.explanation.strengths} />
          <AiList title="Concerns" items={state.explanation.concerns} />
          <AiList title="Verification steps" items={state.explanation.verificationSteps} />
          <Text style={styles.legalNote}>{state.explanation.disclaimer}</Text>
        </>
      )}
    </View>
  );
}

function AiList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <>
      <Text style={styles.aiSubtitle}>{title}</Text>
      {items.map((item, index) => (
        <Text key={`${title}-${index}`} style={styles.listItem}>
          • {item}
        </Text>
      ))}
    </>
  );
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
  amber: '#D49A3A',
  amberDark: '#A66D19',
  red: '#B34747',
  grey: '#C5CDD6',
  blueSoft: '#EDF4FF',
};

function statusStyle(status: ScoringResult['status']) {
  if (status === 'eligible') return { color: COLORS.greenDark };
  if (status === 'needs_verification') return { color: COLORS.amberDark };
  return { color: COLORS.red };
}

function assessmentColor(assessment: FactorAssessment) {
  if (assessment === 'advantage') return { backgroundColor: COLORS.green };
  if (assessment === 'limitation') return { backgroundColor: COLORS.red };
  if (assessment === 'neutral') return { backgroundColor: COLORS.amber };
  return { backgroundColor: COLORS.grey };
}

const styles = StyleSheet.create({
  container: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  summaryText: {
    flex: 1,
  },
  eyebrow: {
    color: COLORS.green,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  investmentType: {
    color: COLORS.navy,
    fontSize: 15,
    fontWeight: '700',
    marginTop: 3,
  },
  status: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 3,
  },
  scoreBox: {
    alignItems: 'center',
  },
  scoreNumber: {
    color: COLORS.navy,
    fontSize: 28,
    fontWeight: '800',
  },
  scoreLabel: {
    color: COLORS.muted,
    fontSize: 10,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 8,
    marginBottom: 4,
  },
  metaText: {
    color: COLORS.muted,
    fontSize: 11,
  },
  blockingText: {
    color: COLORS.red,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 6,
  },
  warningText: {
    color: '#8A5A12',
    fontSize: 11,
    lineHeight: 16,
    marginTop: 6,
  },
  sectionTitle: {
    color: COLORS.navy,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 16,
    marginBottom: 6,
  },
  factorRow: {
    marginBottom: 10,
  },
  factorHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  factorLabel: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '600',
  },
  factorWeight: {
    color: COLORS.muted,
    fontSize: 10,
  },
  barTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.line,
    overflow: 'hidden',
  },
  barFill: {
    height: 7,
    borderRadius: 4,
  },
  factorAssessment: {
    color: COLORS.muted,
    fontSize: 10,
    marginTop: 3,
  },
  listItem: {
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
  aiBox: {
    marginTop: 16,
    padding: 12,
    borderRadius: 12,
    backgroundColor: COLORS.blueSoft,
  },
  aiTitle: {
    color: COLORS.navy,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
  },
  aiSubtitle: {
    color: COLORS.navy,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 8,
    marginBottom: 2,
  },
  aiLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  aiText: {
    color: COLORS.text,
    fontSize: 12,
    lineHeight: 18,
  },
  retryButton: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
  },
  retryButtonText: {
    color: '#2F6FE4',
    fontSize: 12,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.5,
  },
});
