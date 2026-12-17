import { isAuthRetryableFetchError, type Session } from '@supabase/supabase-js';
import AuthScreen from './src/components/AuthScreen';
import ParcelAnalysis from './src/components/ParcelAnalysis';
import ParcelComparison from './src/components/ParcelComparison';
import ParcelMap from './src/components/ParcelMap';
import { requestParcelAnalysis, type AnalysisOutcome } from './src/lib/ai/parcelAnalysis';
import type { AiExplanation } from './src/lib/ai/types';
import { canCompare, compareParcels } from './src/lib/scoring/compare';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { supabase } from "./src/lib/supabase";
import { logUsageEvent } from './src/lib/usage';
import { rankParcels, type RankedParcel } from './src/lib/scoring/evaluate';
import {
  BLOCKING_REASON_LABELS,
  LEGAL_VERIFICATION_NOTE,
  STATUS_LABELS,
  WARNING_REASON_LABELS,
} from './src/lib/scoring/messages';
import type { InvestmentType, Parcel, SearchCriteria } from './src/lib/scoring/types';

/** Columns needed by the scoring model (KRITERET.md, src/lib/scoring/types.ts). */
const PARCEL_COLUMNS = [
  'id', 'name', 'location', 'area_m2', 'price_eur', 'is_demo',
  'zoning', 'road_access', 'road_ownership',
  'has_water', 'has_electricity', 'has_sewage',
  'building_coefficient',
  'distance_center_km', 'distance_essential_services_km', 'distance_public_transport_km',
  'slope_percentage', 'noise_level',
  'ownership_status', 'has_legal_encumbrance', 'flood_risk', 'environmental_risk',
  'source', 'verification_status',
  'latitude', 'longitude',
].join(', ');

type InvestmentRequest = {
  id: string;
  investment_type: string;
  location: string;
  budget_eur: number;
  created_at: string;
};

type FormMessage = { kind: 'success' | 'error'; text: string };

function requestFailure(message: string, error: unknown, status?: number): string {
  const couldBeTransportError = status === 0 || error instanceof TypeError ||
    (isAuthRetryableFetchError(error) && error.status === 0);
  const detail = error && typeof error === 'object' && 'message' in error ? error.message : null;
  const isNetworkFailure = couldBeTransportError && typeof detail === 'string' &&
    /^(?:TypeError: |FetchError: )?(?:network request failed|failed to fetch|fetch failed|load failed|networkerror when attempting to fetch resource\.?)[.!]?$/i.test(detail);

  return isNetworkFailure
    ? `${message} Check your connection and try again.`
    : `${message} Please try again.`;
}

type SubmittedSearch = {
  id: number;
  criteria: Readonly<SearchCriteria>;
};

type ParcelSearch = SubmittedSearch & (
  | { status: 'saving' }
  | { status: 'loading' | 'retrying' }
  | { status: 'error'; message: string }
  | { status: 'success'; rankedParcels: RankedParcel[] }
);

type AuthContext = { userId: string; id: number };
type ParcelSelection = { searchId: number; parcelId: string };

function explanationCacheKey(auth: AuthContext, selection: ParcelSelection): string {
  return `${auth.id}:${selection.searchId}:${selection.parcelId}`;
}

type AiRequest = {
  auth: AuthContext;
  selection: ParcelSelection;
} & (AnalysisOutcome | {
  status: 'loading';
  controller: AbortController;
  timeout: ReturnType<typeof setTimeout>;
});

const INVESTMENT_TYPES: { name: InvestmentType; icon: string }[] = [
  { name: 'Residential', icon: '⌂' },
  { name: 'Commercial', icon: '▦' },
  { name: 'Industrial', icon: '▤' },
];

const LOCATIONS = ['Mitrovica', 'Prishtina', 'Peja'];

/*
  {
    id: 'DEMO PARCEL A',
    neighborhood: 'Example zone A',
    area: '1,200 m²',
    price: '€48,000',
    score: 86,
  },
  {
    id: 'DEMO PARCEL B',
    neighborhood: 'Example zone B',
    area: '850 m²',
    price: '€36,500',
    score: 78,
  },
  {
    id: 'DEMO PARCEL C',
    neighborhood: 'Example zone C',
    area: '1,600 m²',
    price: '€62,000',
    score: 72,
  },
];

*/

function InvestmentApp({ auth, isCurrentAuth }: {
  auth: AuthContext;
  isCurrentAuth: (candidate: AuthContext) => boolean;
}) {
  const [investmentType, setInvestmentType] =
    useState<InvestmentType>('Residential');
  const [location, setLocation] = useState('Mitrovica');
  const [minimumArea, setMinimumArea] = useState('');
  const [maximumBudget, setMaximumBudget] = useState('');
  const [requests, setRequests] = useState<InvestmentRequest[]>([]);
  const [isLoadingRequests, setIsLoadingRequests] = useState(true);
  const [requestsError, setRequestsError] = useState<string | null>(null);
  const [formMessage, setFormMessage] = useState<FormMessage | null>(null);
  const showFormError = (text: string) => setFormMessage({ kind: 'error', text });
  const [search, setSearch] = useState<ParcelSearch | null>(null);
  // Keep the active search available synchronously to event handlers and responses.
  const activeSearch = useRef<ParcelSearch | null>(null);
  const nextSearchId = useRef(0);
  const updateSearch = (next: ParcelSearch) => {
    activeSearch.current = next;
    setSearch(next);
  };
  const isCurrentSearch = (candidate: ParcelSearch) => activeSearch.current === candidate;

  const isSaving = search?.status === 'saving' || search?.status === 'loading';
  const isLoadingParcels = search?.status === 'loading' || search?.status === 'retrying';
  const rankedParcels = search?.status === 'success' ? search.rankedParcels : [];
  // Temporary: the analysis opens inside the card until navigation is added.
  const [expandedParcel, setExpandedParcel] = useState<ParcelSelection | null>(null);
  const activeSelection = useRef<ParcelSelection | null>(null);
  const expandedParcelId = expandedParcel?.parcelId;
  const [aiRequest, setAiRequest] = useState<AiRequest | null>(null);
  const activeAiRequest = useRef<AiRequest | null>(null);
  const explanationCache = useRef(new Map<string, AiExplanation>());
  const signingOut = useRef(false);
  const [aiCooldown, setAiCooldown] = useState(0);
  const aiCooldownUntil = useRef(0);

  const publishAiRequest = (next: AiRequest | null) => {
    activeAiRequest.current = next;
    setAiRequest(next);
  };

  const stopPendingAi = () => {
    const request = activeAiRequest.current;
    activeAiRequest.current = null;
    if (request?.status === 'loading') {
      clearTimeout(request.timeout);
      request.controller.abort();
    }
  };

  const selectParcel = (next: ParcelSelection | null) => {
    stopPendingAi();
    activeSelection.current = next;
    setExpandedParcel(next);
    const explanation = next && !signingOut.current && isCurrentAuth(auth)
      ? explanationCache.current.get(explanationCacheKey(auth, next))
      : undefined;
    publishAiRequest(next && explanation ? { status: 'success', explanation, auth, selection: next } : null);
  };

  useEffect(() => {
    if (!aiCooldown) return;
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      const remaining = aiCooldown - Date.now();
      if (remaining <= 0) {
        setAiCooldown(0);
      } else {
        timer = setTimeout(update, Math.min(remaining, 2_147_483_647));
      }
    };
    update();
    return () => clearTimeout(timer);
  }, [aiCooldown]);

  const generateAiAnalysis = async (
    resultSet: Extract<ParcelSearch, { status: 'success' }>,
    selection: ParcelSelection,
    previousRequest: AiRequest | null,
  ) => {
    if (signingOut.current || !isCurrentAuth(auth) ||
        activeSelection.current !== selection || activeSearch.current !== resultSet ||
        selection.searchId !== resultSet.id || activeAiRequest.current !== previousRequest ||
        Date.now() < aiCooldownUntil.current) return;
    if (previousRequest && (previousRequest.status !== 'error' || !previousRequest.retryable)) return;

    const controller = new AbortController();
    const finish = (outcome: AnalysisOutcome) => {
      if (activeAiRequest.current !== attempt || !isCurrentAuth(attempt.auth) ||
          activeSelection.current !== selection || activeSearch.current !== resultSet) return;

      if (outcome.status === 'success') {
        if (controller.signal.aborted) return;
        explanationCache.current.set(explanationCacheKey(attempt.auth, selection), outcome.explanation);
        logUsageEvent({
          eventType: 'ai_explanation',
          investmentType: resultSet.criteria.investmentType,
          location: resultSet.criteria.location,
          parcelId: selection.parcelId,
        });
      }

      if (outcome.status === 'error' && outcome.retryAt !== undefined) {
        aiCooldownUntil.current = outcome.retryAt;
        setAiCooldown(outcome.retryAt);
      }
      publishAiRequest({ ...outcome, auth, selection });
    };
    // Each attempt has a distinct object identity, including retries on the same parcel.
    const attempt: AiRequest = {
      auth,
      selection,
      status: 'loading',
      controller,
      timeout: setTimeout(() => {
        controller.abort();
        finish({ status: 'error', message: 'AI analysis took too long. Please try again.', retryable: true });
      }, 30_000),
    };
    publishAiRequest(attempt);

    try {
      const outcome = await requestParcelAnalysis(
        selection.parcelId,
        resultSet.criteria,
        auth.userId,
        controller.signal,
      );
      finish(outcome);
    } finally {
      clearTimeout(attempt.timeout);
    }
  };
  // Map view of the results (HARTA.md, Screen 2).
  const [showMap, setShowMap] = useState(false);

  /** Opens the analysis of a parcel in the current results and records the view. */
  const openParcelAnalysis = (parcelId: string) => {
    if (!search || !isCurrentSearch(search) || activeSelection.current?.parcelId === parcelId) return;
    selectParcel({ searchId: search.id, parcelId });
    logUsageEvent({
      eventType: 'analysis_view',
      investmentType: search.criteria.investmentType,
      location: search.criteria.location,
      parcelId,
    });
  };

  // Temporary: up to two parcels selected for comparison (Screen 5).
  const [comparedParcelIds, setComparedParcelIds] = useState<string[]>([]);

  const toggleCompare = (parcelId: string) => {
    if (!search || !isCurrentSearch(search)) return;
    const adding = !comparedParcelIds.includes(parcelId);
    setComparedParcelIds((current) =>
      current.includes(parcelId)
        ? current.filter((id) => id !== parcelId)
        : [...current, parcelId].slice(-2)
    );
    if (adding && comparedParcelIds.length >= 1) {
      logUsageEvent({
        eventType: 'comparison',
        investmentType: search.criteria.investmentType,
        location: search.criteria.location,
      });
    }
  };

  const fetchRequests = async () => {
    setIsLoadingRequests(true);
    setRequestsError(null);

    try {
      const { data, error, status } = await supabase
        .from('investment_requests')
        .select('id, investment_type, location, budget_eur, created_at')
        .order('created_at', { ascending: false });

      if (error) {
        setRequestsError(requestFailure('Could not load saved investment requests.', error, status));
      } else {
        setRequests(data ?? []);
      }
    } catch (error) {
      setRequestsError(requestFailure('Could not load saved investment requests.', error));
    } finally {
      setIsLoadingRequests(false);
    }
  };

  useEffect(() => {
    void fetchRequests();
    return () => {
      activeSearch.current = null;
      activeSelection.current = null;
      stopPendingAi();
      explanationCache.current.clear();
    };
  }, []);

  const fetchParcels = async (
    attempt: SubmittedSearch & { status: 'loading' | 'retrying' },
  ) => {
    const { id, criteria } = attempt;
    const failureMessage = 'Could not load parcel results.';

    try {
      const { data, error, status } = await supabase
        .from('parcels')
        .select(PARCEL_COLUMNS)
        .eq('location', criteria.location)
        .gte('area_m2', criteria.minAreaM2)
        .lte('price_eur', criteria.maxBudgetEur)
        .eq('is_demo', true);

      if (!isCurrentSearch(attempt)) return;
      if (error) {
        updateSearch({ id, criteria, status: 'error', message: requestFailure(failureMessage, error, status) });
        return;
      }

      updateSearch({
        id,
        criteria,
        status: 'success',
        rankedParcels: rankParcels((data ?? []) as unknown as Parcel[], criteria),
      });
      logUsageEvent({
        eventType: 'search',
        investmentType: criteria.investmentType,
        location: criteria.location,
      });
    } catch (error) {
      if (isCurrentSearch(attempt)) {
        updateSearch({ id, criteria, status: 'error', message: requestFailure(failureMessage, error) });
      }
    }
  };

  const retryParcelSearch = (failedSearch: ParcelSearch) => {
    if (failedSearch.status !== 'error' || !isCurrentSearch(failedSearch)) return;

    const attempt = {
      id: failedSearch.id,
      criteria: failedSearch.criteria,
      status: 'retrying' as const,
    };
    updateSearch(attempt);
    void fetchParcels(attempt);
  };

  const handleSaveRequest = async () => {
    const status = activeSearch.current?.status;
    if (status === 'saving' || status === 'loading') return;

    setFormMessage(null);
    const normalizedMinimumArea = minimumArea.trim();
    const normalizedBudget = maximumBudget.replace(/,/g, '').trim();
    const area = Number(normalizedMinimumArea);
    const budget = Number(normalizedBudget);

    if (!investmentType || !location || !normalizedMinimumArea || !normalizedBudget) {
      showFormError(
        'Please select an investment type and location, and enter area and budget.'
      );
      return;
    }

    if (location !== location.trim() || location.length > 100 || /\p{Cc}/u.test(location)) {
      showFormError('Please select a valid location.');
      return;
    }

    if (!Number.isSafeInteger(area) || area <= 0) {
      showFormError('Minimum area must be a positive whole number in m².');
      return;
    }

    if (!Number.isSafeInteger(budget) || budget <= 0) {
      showFormError('Budget must be a positive whole number in euros.');
      return;
    }

    const criteria: Readonly<SearchCriteria> = Object.freeze({
      investmentType,
      location,
      minAreaM2: area,
      maxBudgetEur: budget,
    });
    const submittedSearch = { id: ++nextSearchId.current, criteria, status: 'saving' as const };
    updateSearch(submittedSearch);
    explanationCache.current.clear();
    selectParcel(null);
    setComparedParcelIds([]);

    let saveError: string | null;
    try {
      const { error, status } = await supabase.from('investment_requests').insert({
        investment_type: criteria.investmentType,
        location: criteria.location,
        budget_eur: criteria.maxBudgetEur,
        min_area_m2: criteria.minAreaM2,
      });
      saveError = error ? requestFailure('Could not save your investment request.', error, status) : null;
    } catch (error) {
      saveError = requestFailure('Could not save your investment request.', error);
    }

    if (!isCurrentSearch(submittedSearch)) return;
    setFormMessage(
      saveError === null
        ? { kind: 'success', text: 'Investment request saved successfully.' }
        : { kind: 'error', text: saveError }
    );

    const attempt = { ...submittedSearch, status: 'loading' as const };
    updateSearch(attempt);
    await fetchParcels(attempt);
    if (saveError === null && activeSearch.current?.id === submittedSearch.id) {
      await fetchRequests();
    }
  };

  const recommendedParcels = rankedParcels.filter(
    ({ result }) => result.status !== 'ineligible'
  );
  const notMatchingParcels = rankedParcels.filter(
    ({ result }) => result.status === 'ineligible'
  );
  const comparedParcels = comparedParcelIds
    .map((id) => recommendedParcels.find(({ parcel }) => parcel.id === id))
    .filter((item): item is RankedParcel => item !== undefined && canCompare(item));
  const comparison =
    comparedParcels.length === 2
      ? compareParcels(comparedParcels[0], comparedParcels[1])
      : null;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          
          <Pressable
              accessibilityRole="button"
              onPress={async () => {
                if (signingOut.current) return;
                signingOut.current = true;
                stopPendingAi();
                explanationCache.current.clear();
                setAiRequest(null);
                try {
                  const { error } = await supabase.auth.signOut();
                  if (error) showFormError(requestFailure('Could not log out.', error));
                } catch (error) {
                  showFormError(requestFailure('Could not log out.', error));
                } finally {
                  signingOut.current = false;
                }
              }}
              style={styles.logoutButton}
            >
              <Text style={styles.logoutText}>Log out</Text>
            </Pressable>
            <View style={styles.brandRow}>
            <View style={styles.brandMark}>
              <View style={styles.brandMarkInner} />
            </View>
            <View>
              <Text style={styles.brandName}>LAND INTELLIGENCE</Text>
              <Text style={styles.brandRegion}>KOSOVO</Text>
            </View>
            <View style={styles.prototypeTag}>
              <Text style={styles.prototypeTagText}>PROTOTYPE</Text>
            </View>
          </View>

          <View style={styles.hero}>
            <View style={styles.eyebrow}>
              <View style={styles.eyebrowDot} />
              <Text style={styles.eyebrowText}>PARCEL DISCOVERY</Text>
            </View>
            <Text style={styles.title}>Find land for your next big idea.</Text>
            <Text style={styles.subtitle}>
              Set your investment criteria to explore land parcel examples
              across Kosovo.
            </Text>
          </View>

          <View style={styles.formCard}>
            <View style={styles.sectionHeading}>
              <Text style={styles.sectionNumber}>01</Text>
              <Text style={styles.sectionTitle}>Investment type</Text>
            </View>

            <View style={styles.investmentOptions}>
              {INVESTMENT_TYPES.map((option) => {
                const selected = investmentType === option.name;
                return (
                  <Pressable
                    key={option.name}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    onPress={() => setInvestmentType(option.name)}
                    style={[
                      styles.investmentOption,
                      selected && styles.investmentOptionSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.optionIcon,
                        selected && styles.optionIconSelected,
                      ]}
                    >
                      {option.icon}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.optionLabel,
                        selected && styles.optionLabelSelected,
                      ]}
                    >
                      {option.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Preferred location</Text>
              <View style={styles.locationOptions}>
                {LOCATIONS.map((option) => {
                  const selected = location === option;
                  return (
                    <Pressable
                      key={option}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      onPress={() => setLocation(option)}
                      style={[
                        styles.locationOption,
                        selected && styles.locationOptionSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.locationOptionText,
                          selected && styles.locationOptionTextSelected,
                        ]}
                      >
                        {option}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.helperText}>
                Choose a municipality to explore.
              </Text>
            </View>

            <View style={styles.criteriaRow}>
              <View style={[styles.fieldGroup, styles.criteriaField]}>
                <Text style={styles.fieldLabel}>Minimum land area</Text>
                <View style={styles.inputWrap}>
                  <TextInput
                    accessibilityLabel="Minimum land area in square meters"
                    keyboardType="decimal-pad"
                    onChangeText={setMinimumArea}
                    placeholder="e.g. 500"
                    placeholderTextColor={COLORS.placeholder}
                    returnKeyType="done"
                    style={styles.input}
                    value={minimumArea}
                  />
                  <Text style={styles.inputSuffix}>m²</Text>
                </View>
              </View>
              <View style={[styles.fieldGroup, styles.criteriaField]}>
                <Text style={styles.fieldLabel}>Maximum budget</Text>
                <View style={styles.inputWrap}>
                  <Text style={styles.inputPrefix}>€</Text>
                  <TextInput
                    accessibilityLabel="Maximum budget in euros"
                    keyboardType="decimal-pad"
                    onChangeText={setMaximumBudget}
                    placeholder="e.g. 50,000"
                    placeholderTextColor={COLORS.placeholder}
                    returnKeyType="done"
                    style={styles.input}
                    value={maximumBudget}
                  />
                </View>
              </View>
            </View>

            <Pressable
              accessibilityRole="button"
              disabled={isSaving}
              onPress={() => void handleSaveRequest()}
              style={({ pressed }) => [
                styles.findButton,
                pressed && styles.findButtonPressed,
              ]}
            >
              <Text style={styles.findButtonText}>
                {isSaving ? 'Saving request...' : 'Save & Find Suitable Land'}
              </Text>
              <Text style={styles.findButtonArrow}>→</Text>
            </Pressable>
            <Text style={styles.buttonNote}>
              Parcels are scored with the documented criteria (KRITERET.md).
            </Text>
            {formMessage && (
              <Text style={[styles.formMessage, formMessage.kind === 'error' && styles.formError]}>
                {formMessage.text}
              </Text>
            )}
          </View>

          {search && search.status !== 'saving' && (
            <View style={styles.resultsSection}>
              <View style={styles.resultsHeadingRow}>
                <View>
                  <Text style={styles.resultsEyebrow}>YOUR SEARCH</Text>
                  <Text style={styles.resultsTitle}>Available parcels</Text>
                </View>
                <View style={styles.demoBadge}>
                  <Text style={styles.demoBadgeText}>DEMO DATA</Text>
                </View>
              </View>
              <Text style={styles.resultsDescription}>
                {search.criteria.investmentType} · {search.criteria.location}
                {'\n'}Synthetic demo parcels ranked by suitability for this
                investment. Scores are indicative, not verified assessments.
              </Text>
              <Text style={styles.legalNote}>{LEGAL_VERIFICATION_NOTE}</Text>
              {search.status === 'success' && rankedParcels.length > 0 && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setShowMap((visible) => !visible)}
                  style={[styles.analysisToggle, styles.mapToggle]}
                >
                  <Text style={styles.analysisToggleText}>
                    {showMap ? 'Hide map' : 'Show map'}
                  </Text>
                </Pressable>
              )}
              {showMap && search.status === 'success' && rankedParcels.length > 0 && (
                <ParcelMap
                  rankedParcels={rankedParcels}
                  location={search.criteria.location}
                  onOpenAnalysis={openParcelAnalysis}
                />
              )}
              {comparison && (
                <ParcelComparison
                  comparison={comparison}
                  onClose={() => setComparedParcelIds([])}
                />
              )}
              {!comparison && comparedParcelIds.length === 1 && (
                <Text style={styles.compareHint}>
                  Select one more parcel to compare.
                </Text>
              )}
              {isLoadingParcels && (
                <Text style={styles.stateText}>Loading parcel results...</Text>
              )}
              {search.status === 'error' && (
                <View>
                  <Text style={styles.errorText}>{search.message}</Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => retryParcelSearch(search)}
                    style={styles.retryButton}
                  >
                    <Text style={styles.retryButtonText}>Try again</Text>
                  </Pressable>
                </View>
              )}
              {search.status === 'success' && rankedParcels.length === 0 && (
                <Text style={styles.stateText}>
                  No demo parcels match these criteria.
                </Text>
              )}
              {search.status === 'success' &&
                rankedParcels.length > 0 &&
                recommendedParcels.length === 0 && (
                  <Text style={styles.stateText}>
                    None of the matching parcels allow this type of investment.
                  </Text>
                )}
              {search.status === 'success' && recommendedParcels.map(({ parcel, result }) => (
                <View key={parcel.id} style={styles.parcelCard}>
                  <View style={styles.parcelTopRow}>
                    <View style={styles.parcelPin}>
                      <Text style={styles.parcelPinText}>⌖</Text>
                    </View>
                    <View style={styles.parcelIdentity}>
                      <Text style={styles.parcelId}>DEMO DATA · {parcel.name}</Text>
                      <Text style={styles.parcelLocation}>
                        {parcel.location}
                      </Text>
                    </View>
                    <View style={styles.demoScore}>
                      <Text style={styles.demoScoreNumber}>{result.score}</Text>
                      <Text style={styles.demoScoreLabel}>SUITABILITY</Text>
                    </View>
                  </View>
                  <View
                    style={[
                      styles.statusBadge,
                      result.status === 'eligible'
                        ? styles.statusBadgeEligible
                        : styles.statusBadgeWarning,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusBadgeText,
                        result.status === 'eligible'
                          ? styles.statusBadgeTextEligible
                          : styles.statusBadgeTextWarning,
                      ]}
                    >
                      {STATUS_LABELS[result.status]}
                    </Text>
                  </View>
                  {result.warnings.map((warning) => (
                    <Text key={warning} style={styles.warningText}>
                      ⚠ {WARNING_REASON_LABELS[warning]}
                    </Text>
                  ))}
                  <View style={styles.parcelDivider} />
                  <View style={styles.parcelDetails}>
                    <View>
                      <Text style={styles.detailLabel}>AREA</Text>
                      <Text style={styles.detailValue}>
                        {parcel.area_m2.toLocaleString()} m²
                      </Text>
                    </View>
                    <View>
                      <Text style={styles.detailLabel}>ASKING PRICE</Text>
                      <Text style={styles.detailValue}>
                        €{parcel.price_eur.toLocaleString()}
                      </Text>
                    </View>
                    <View>
                      <Text style={styles.detailLabel}>DATA COVERAGE</Text>
                      <Text style={styles.detailValue}>{result.dataCoverage}%</Text>
                    </View>
                  </View>
                  <View style={styles.cardActions}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        if (!isCurrentSearch(search)) return;
                        if (activeSelection.current?.parcelId === parcel.id) {
                          selectParcel(null);
                        } else {
                          openParcelAnalysis(parcel.id);
                        }
                      }}
                      style={styles.analysisToggle}
                    >
                      <Text style={styles.analysisToggleText}>
                        {expandedParcelId === parcel.id ? 'Hide analysis' : 'Show analysis'}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: comparedParcelIds.includes(parcel.id) }}
                      onPress={() => toggleCompare(parcel.id)}
                      style={[
                        styles.analysisToggle,
                        comparedParcelIds.includes(parcel.id) && styles.compareSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.analysisToggleText,
                          comparedParcelIds.includes(parcel.id) && styles.compareSelectedText,
                        ]}
                      >
                        {comparedParcelIds.includes(parcel.id) ? '✓ Comparing' : 'Compare'}
                      </Text>
                    </Pressable>
                  </View>
                  {expandedParcel?.parcelId === parcel.id && (
                    <ParcelAnalysis
                      parcel={parcel}
                      result={result}
                      aiExplanation={aiRequest?.selection === expandedParcel ? aiRequest : undefined}
                      aiCooldown={aiCooldown > 0}
                      onGenerateAiExplanation={() => void generateAiAnalysis(search, expandedParcel, null)}
                      onRetryAiExplanation={aiRequest?.selection === expandedParcel &&
                        aiRequest.status === 'error' && aiRequest.retryable
                        ? () => void generateAiAnalysis(search, expandedParcel, aiRequest)
                        : undefined}
                    />
                  )}
                </View>
              ))}
              {search.status === 'success' && notMatchingParcels.length > 0 && (
                <View style={styles.notMatchingSection}>
                  <Text style={styles.resultsEyebrow}>NOT A MATCH</Text>
                  <Text style={styles.notMatchingTitle}>
                    Not suitable for {search.criteria.investmentType.toLowerCase()} investment
                  </Text>
                  {notMatchingParcels.map(({ parcel, result }) => (
                    <View key={parcel.id} style={styles.notMatchingCard}>
                      <Text style={styles.notMatchingName}>{parcel.name}</Text>
                      <Text style={styles.notMatchingDetails}>
                        {parcel.area_m2.toLocaleString()} m² · €
                        {parcel.price_eur.toLocaleString()}
                      </Text>
                      {result.blockingReasons.map((reason) => (
                        <Text key={reason} style={styles.notMatchingReason}>
                          ✕ {BLOCKING_REASON_LABELS[reason]}
                        </Text>
                      ))}
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}

          <View style={styles.requestsSection}>
            <View style={styles.resultsHeadingRow}>
              <View>
                <Text style={styles.resultsEyebrow}>SAVED REQUESTS</Text>
                <Text style={styles.resultsTitle}>Investment requests</Text>
              </View>
            </View>
            {isLoadingRequests && (
              <Text style={styles.stateText}>Loading saved requests...</Text>
            )}
            {!isLoadingRequests && requestsError && (
              <View>
                <Text style={styles.errorText}>{requestsError}</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void fetchRequests()}
                  style={styles.retryButton}
                >
                  <Text style={styles.retryButtonText}>Try again</Text>
                </Pressable>
              </View>
            )}
            {!isLoadingRequests && !requestsError && requests.length === 0 && (
              <Text style={styles.stateText}>No saved requests yet.</Text>
            )}
            {!isLoadingRequests && !requestsError && requests.length > 0 &&
              requests.map((request) => (
                <View key={request.id} style={styles.requestCard}>
                  <View style={styles.requestCardHeader}>
                    <Text style={styles.requestType}>
                      {request.investment_type}
                    </Text>
                    <Text style={styles.requestDate}>
                      {new Date(request.created_at).toLocaleDateString()}
                    </Text>
                  </View>
                  <Text style={styles.requestLocation}>{request.location}</Text>
                  <Text style={styles.requestBudget}>
                    Budget: €{request.budget_eur.toLocaleString()}
                  </Text>
                </View>
              ))}
          </View>

          <View style={styles.disclaimer}>
            <Text style={styles.disclaimerMark}>i</Text>
            <Text style={styles.disclaimerText}>
              Early prototype using demonstration data. Parcel details and
              suitability scores are not verified.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const COLORS = {
  background: '#FFFFFF',
  white: '#FFFFFF',
  navy: '#17324D',
  blue: '#2F6FE4',
  blueDark: '#245BBF',
  blueSoft: '#EDF4FF',
  green: '#3A9271',
  greenSoft: '#E8F4EE',
  text: '#31465C',
  muted: '#7B8A9B',
  line: '#E8EDF3',
  placeholder: '#A8B3C0',
};

const styles = StyleSheet.create({
  logoutButton: {
  alignSelf: 'flex-end',
  paddingVertical: 10,
  paddingHorizontal: 14,
  marginBottom: 12,
},

logoutText: {
  color: '#B34747',
  fontSize: 13,
  fontWeight: '700',
},
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  flex: {
    flex: 1,
  },
  content: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingHorizontal: 22,
    paddingTop: 16,
    paddingBottom: 28,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 28,
  },
  brandMark: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: COLORS.navy,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  brandMarkInner: {
    width: 13,
    height: 17,
    borderWidth: 2,
    borderColor: '#B8E1CC',
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    transform: [{ rotate: '45deg' }],
  },
  brandName: {
    color: COLORS.navy,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.15,
  },
  brandRegion: {
    color: COLORS.muted,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 2.3,
    marginTop: 2,
  },
  prototypeTag: {
    marginLeft: 'auto',
    borderColor: '#DCE8DF',
    borderWidth: 1,
    backgroundColor: '#F0F7F2',
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  prototypeTagText: {
    color: COLORS.green,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  hero: {
    marginBottom: 22,
  },
  eyebrow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  eyebrowDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.green,
    marginRight: 7,
  },
  eyebrowText: {
    color: COLORS.green,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  title: {
    color: COLORS.navy,
    fontSize: 31,
    lineHeight: 37,
    fontWeight: '800',
    letterSpacing: -0.8,
    maxWidth: 390,
  },
  subtitle: {
    color: COLORS.muted,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 9,
    maxWidth: 390,
  },
  formCard: {
    backgroundColor: COLORS.white,
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: '#EDF1F5',
    shadowColor: '#1C3551',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.055,
    shadowRadius: 18,
    elevation: 2,
  },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  sectionNumber: {
    color: COLORS.blue,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginRight: 9,
  },
  sectionTitle: {
    color: COLORS.navy,
    fontSize: 16,
    fontWeight: '700',
  },
  investmentOptions: {
    flexDirection: 'row',
    gap: 9,
    marginBottom: 21,
  },
  investmentOption: {
    flex: 1,
    minHeight: 79,
    paddingHorizontal: 6,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 14,
    backgroundColor: COLORS.white,
  },
  investmentOptionSelected: {
    backgroundColor: COLORS.blueSoft,
    borderColor: '#BBD3FB',
  },
  optionIcon: {
    color: '#8090A2',
    fontSize: 23,
    fontWeight: '600',
    lineHeight: 27,
    marginBottom: 4,
  },
  optionIconSelected: {
    color: COLORS.blue,
  },
  optionLabel: {
    color: COLORS.muted,
    fontSize: 10,
    fontWeight: '600',
  },
  optionLabelSelected: {
    color: COLORS.blueDark,
    fontWeight: '700',
  },
  fieldGroup: {
    marginBottom: 18,
  },
  fieldLabel: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 9,
  },
  locationOptions: {
    flexDirection: 'row',
    gap: 8,
  },
  locationOption: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: '#F5F7FA',
    borderWidth: 1,
    borderColor: '#F0F2F5',
  },
  locationOptionSelected: {
    backgroundColor: COLORS.greenSoft,
    borderColor: '#CDE6D7',
  },
  locationOptionText: {
    color: COLORS.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  locationOptionTextSelected: {
    color: '#267554',
    fontWeight: '700',
  },
  helperText: {
    color: COLORS.muted,
    fontSize: 10,
    marginTop: 7,
  },
  criteriaRow: {
    flexDirection: 'row',
    gap: 11,
  },
  criteriaField: {
    flex: 1,
    minWidth: 0,
    marginBottom: 18,
  },
  inputWrap: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.line,
    paddingHorizontal: 11,
    backgroundColor: '#FCFDFE',
  },
  input: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 10,
    color: COLORS.navy,
    fontSize: 13,
  },
  inputPrefix: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: '600',
    marginRight: 5,
  },
  inputSuffix: {
    color: COLORS.muted,
    fontSize: 11,
    fontWeight: '600',
    marginLeft: 5,
  },
  findButton: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: COLORS.blue,
    shadowColor: COLORS.blue,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.2,
    shadowRadius: 9,
    elevation: 3,
  },
  findButtonPressed: {
    backgroundColor: COLORS.blueDark,
    transform: [{ scale: 0.99 }],
  },
  findButtonText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.15,
  },
  findButtonArrow: {
    color: COLORS.white,
    fontSize: 19,
    marginLeft: 10,
    marginTop: -2,
  },
  buttonNote: {
    color: COLORS.muted,
    fontSize: 10,
    textAlign: 'center',
    marginTop: 10,
  },
  formMessage: {
    color: COLORS.green,
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
    marginTop: 10,
  },
  formError: {
    color: '#B34747',
  },
  resultsSection: {
    marginTop: 27,
  },
  resultsHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  resultsEyebrow: {
    color: COLORS.green,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.3,
    marginBottom: 4,
  },
  resultsTitle: {
    color: COLORS.navy,
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  demoBadge: {
    backgroundColor: '#FFF5E7',
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  demoBadgeText: {
    color: '#A66D19',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  resultsDescription: {
    color: COLORS.muted,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 13,
  },
  parcelCard: {
    backgroundColor: COLORS.white,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: '#EDF1F5',
    padding: 15,
    marginBottom: 10,
  },
  parcelTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  parcelPin: {
    width: 37,
    height: 37,
    borderRadius: 12,
    backgroundColor: COLORS.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  parcelPinText: {
    color: COLORS.green,
    fontSize: 21,
  },
  parcelIdentity: {
    flex: 1,
    minWidth: 0,
  },
  parcelId: {
    color: COLORS.blue,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  parcelLocation: {
    color: COLORS.navy,
    fontSize: 12,
    fontWeight: '600',
  },
  demoScore: {
    alignItems: 'center',
    marginLeft: 8,
  },
  demoScoreNumber: {
    color: COLORS.navy,
    fontSize: 17,
    fontWeight: '800',
  },
  demoScoreLabel: {
    color: COLORS.green,
    fontSize: 7,
    fontWeight: '800',
    letterSpacing: 0.45,
    marginTop: 2,
  },
  parcelDivider: {
    height: 1,
    backgroundColor: COLORS.line,
    marginVertical: 12,
  },
  parcelDetails: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  detailLabel: {
    color: COLORS.muted,
    fontSize: 8,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  detailValue: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  scoreDisclaimer: {
    color: COLORS.muted,
    fontSize: 9,
    fontStyle: 'italic',
  },
  requestsSection: {
    marginTop: 27,
  },
  stateText: {
    color: COLORS.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  cardActions: {
    flexDirection: 'row',
    gap: 8,
  },
  compareSelected: {
    backgroundColor: COLORS.blue,
  },
  compareSelectedText: {
    color: COLORS.white,
  },
  compareHint: {
    color: COLORS.blueDark,
    fontSize: 12,
    marginBottom: 12,
  },
  mapToggle: {
    marginTop: 0,
    marginBottom: 12,
  },
  analysisToggle: {
    alignSelf: 'flex-start',
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: COLORS.blueSoft,
  },
  analysisToggleText: {
    color: COLORS.blueDark,
    fontSize: 12,
    fontWeight: '700',
  },
  legalNote: {
    color: COLORS.muted,
    fontSize: 10,
    lineHeight: 15,
    fontStyle: 'italic',
    marginBottom: 13,
  },
  statusBadge: {
    alignSelf: 'flex-start',
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: 10,
  },
  statusBadgeEligible: {
    backgroundColor: COLORS.greenSoft,
  },
  statusBadgeWarning: {
    backgroundColor: '#FFF5E7',
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  statusBadgeTextEligible: {
    color: '#267554',
  },
  statusBadgeTextWarning: {
    color: '#A66D19',
  },
  warningText: {
    color: '#8A5A12',
    fontSize: 11,
    lineHeight: 16,
    marginTop: 6,
  },
  notMatchingSection: {
    marginTop: 18,
  },
  notMatchingTitle: {
    color: COLORS.navy,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 10,
  },
  notMatchingCard: {
    backgroundColor: '#FAFBFC',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 12,
    marginBottom: 8,
  },
  notMatchingName: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  notMatchingDetails: {
    color: COLORS.muted,
    fontSize: 11,
    marginTop: 3,
  },
  notMatchingReason: {
    color: '#B34747',
    fontSize: 11,
    lineHeight: 16,
    marginTop: 6,
  },
  errorText: {
    color: '#B34747',
    fontSize: 12,
    lineHeight: 18,
  },
  retryButton: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: COLORS.blueSoft,
  },
  retryButtonText: {
    color: COLORS.blueDark,
    fontSize: 11,
    fontWeight: '700',
  },
  requestCard: {
    backgroundColor: COLORS.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EDF1F5',
    padding: 14,
    marginBottom: 9,
  },
  requestCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  requestType: {
    color: COLORS.navy,
    fontSize: 13,
    fontWeight: '700',
  },
  requestDate: {
    color: COLORS.muted,
    fontSize: 10,
  },
  requestLocation: {
    color: COLORS.text,
    fontSize: 12,
    marginTop: 7,
  },
  requestBudget: {
    color: COLORS.green,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 5,
  },
  disclaimer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 21,
    paddingHorizontal: 3,
  },
  disclaimerMark: {
    width: 16,
    height: 16,
    borderRadius: 8,
    overflow: 'hidden',
    textAlign: 'center',
    color: COLORS.green,
    backgroundColor: COLORS.greenSoft,
    fontSize: 10,
    fontWeight: '800',
    lineHeight: 16,
    marginRight: 8,
  },
  disclaimerText: {
    flex: 1,
    color: COLORS.muted,
    fontSize: 10,
    lineHeight: 15,
  },
});

export default function App() {
  const [auth, setAuth] = useState<AuthContext | null>(null);
  const activeAuth = useRef<AuthContext | null>(null);
  const nextAuthId = useRef(0);
  const [loadingSession, setLoadingSession] = useState(true);

  useEffect(() => {
    let mounted = true;
    let receivedAuthEvent = false;

    const applySession = (session: Session | null) => {
      const userId = session?.user.id;
      // Token refresh updates the shared client's session and keeps this UI context.
      if (userId !== activeAuth.current?.userId) {
        const next = userId ? { userId, id: ++nextAuthId.current } : null;
        activeAuth.current = next;
        setAuth(next);
      }
      setLoadingSession(false);
    };

    supabase.auth.getSession().then(({ data }) => {
      if (mounted && !receivedAuthEvent) applySession(data.session);
    }).catch(() => {
      if (mounted) {
        setLoadingSession(false);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (mounted) {
          receivedAuthEvent = true;
          applySession(nextSession);
        }
      }
    );

    return () => {
      mounted = false;
      activeAuth.current = null;
      listener.subscription.unsubscribe();
    };
  }, []);

  if (loadingSession) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Text style={{ textAlign: 'center', marginTop: 60 }}>
          Checking session...
        </Text>
      </SafeAreaView>
    );
  }

  if (!auth) {
    return <AuthScreen />;
  }

  return <InvestmentApp key={auth.id} auth={auth} isCurrentAuth={(candidate) => activeAuth.current === candidate} />;
}
