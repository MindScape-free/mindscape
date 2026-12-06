/**
 * MindScape Phase 17 — Analytical & Adaptive Assessment Engine
 *
 * Implements:
 * 1. Authoritative Normative Tier Quota Table for N in [8, 16] (V-R8).
 * 2. Bounded Adaptive Difficulty Controller with clamping to [1, 5] (V-R5).
 * 3. Topological distance concept weighting W_c = 1 + 0.5 / (1 + d) (V-R7).
 * 4. Authoritative Synoptic Verification calculation strictly from durable event metadata (V-R17).
 * 5. Deterministic blueprint generation across goal subgraph (<= 10 concepts).
 *
 * Core Governance:
 * - Pure computation: zero database writes, zero mastery mutations (V-R6).
 * - Exclusively derives verification transcripts from factual ledger entries.
 */

import { CognitiveTier, BlueprintSlot } from './assessment-crypto';

export interface AuthoritativeFactualEventInput {
  question_id: string;
  slot_index: number;
  concept_id: string;
  cognitive_tier: CognitiveTier;
  difficulty: number;
  selected_option_index: number;
  is_correct: boolean;
  resulting_difficulty: number;
  answered_at: string;
}

export interface ConceptOutcomes {
  conceptId: string;
  conceptName: string;
  score: number;
  isPrerequisite: boolean;
  status: 'verified' | 'remedial_needed';
}

export interface SynopticVerificationTranscript {
  transcriptId: string; // UUID
  targetGoalId: string;
  targetGoalName: string;
  verificationStatus: 'verified' | 'partial' | 'unverified' | 'insufficient_evidence';
  synopticScore: number; // 0.0 - 100.0
  targetConceptScore: number; // 0.0 - 100.0
  prerequisiteFloorScore: number; // 0.0 - 100.0
  hasUnresolvedCriticalPrereqs: boolean;
  unresolvedPrerequisiteNames: string[];
  tierBreakdown: Record<CognitiveTier, { correct: number; total: number; accuracy: number }>;
  conceptOutcomes: ConceptOutcomes[];
  verifiedAt: string; // ISO timestamp
  durationSeconds: number;
  // Phase 18 credential provenance fields (read-only, populated by calculateSynopticVerification)
  assessmentSessionId: string; // Durable ledger anchor for idempotent credential issuance (W-R11)
  targetConceptId: string;     // Historical provenance identifier (mirrors targetGoalId)
  targetConceptName: string;   // Human-readable historical competency claim (mirrors targetGoalName)
  totalQuestions: number;      // Total synoptic questions answered
  conceptsVerifiedCount: number; // Count of concepts with status 'verified' in conceptOutcomes
  evidenceAsOf: string;        // ISO timestamp of last answered event (evidence cutoff for signing)
}

/**
 * Authoritative Normative Quota Table for N in [8, 16] (Table 3.2).
 * Guarantees sum(q_i) === N without runtime floating-point divergence.
 */
export const AUTHORITATIVE_QUOTA_TABLE: Record<number, Record<CognitiveTier, number>> = {
  8: { remember: 2, understand: 2, apply: 2, analyze: 2 },
  9: { remember: 2, understand: 3, apply: 3, analyze: 1 },
  10: { remember: 2, understand: 3, apply: 3, analyze: 2 },
  11: { remember: 2, understand: 4, apply: 3, analyze: 2 },
  12: { remember: 2, understand: 4, apply: 4, analyze: 2 },
  13: { remember: 3, understand: 4, apply: 4, analyze: 2 },
  14: { remember: 2, understand: 5, apply: 5, analyze: 2 },
  15: { remember: 3, understand: 5, apply: 4, analyze: 3 },
  16: { remember: 3, understand: 5, apply: 5, analyze: 3 },
};

/**
 * Retrieves the normative cognitive-tier quotas for a given assessment length N.
 */
export function getAuthoritativeTierQuotas(totalQuestions: number): Record<CognitiveTier, number> {
  const quotas = AUTHORITATIVE_QUOTA_TABLE[totalQuestions];
  if (!quotas) {
    throw new Error(
      `[assessment-engine] Unsupported assessment length: ${totalQuestions}. Permitted range is N in [8, 16].`
    );
  }
  return { ...quotas };
}

/**
 * Bounded Adaptive Difficulty Controller.
 * Steps difficulty: +1 if correct, -1 if incorrect, strictly clamped to [1, 5].
 */
export function stepAdaptiveDifficulty(currentDifficulty: number, isCorrect: boolean): number {
  const clamped = Math.max(1, Math.min(5, Math.round(currentDifficulty)));
  if (isCorrect) {
    return Math.min(5, clamped + 1);
  }
  return Math.max(1, clamped - 1);
}

/**
 * Computes Phase 16 locked concept distance weight:
 * W_c = 1.0 + 0.5 / (1 + distance)
 */
export function computeConceptDistanceWeight(distance: number): number {
  const d = Math.max(0, distance);
  return 1.0 + 0.5 / (1.0 + d);
}

/**
 * Computes difficulty question weight:
 * w(D) = 0.5 + 0.1 * D (w in [0.6, 1.0] for D in [1, 5]).
 */
export function computeQuestionWeight(difficulty: number): number {
  const clampedD = Math.max(1, Math.min(5, difficulty));
  return 0.5 + 0.1 * clampedD;
}

/**
 * Calculates weighted concept score from an array of answers:
 * S_c = sum(w(D_q) * isCorrect) / sum(w(D_q)) * 100
 */
export function calculateConceptScore(
  answers: Array<{ difficulty: number; isCorrect: boolean }>
): number {
  if (!answers || answers.length === 0) {
    return 0.0;
  }
  let totalWeight = 0;
  let earnedWeight = 0;

  for (const ans of answers) {
    const w = computeQuestionWeight(ans.difficulty);
    totalWeight += w;
    if (ans.isCorrect) {
      earnedWeight += w;
    }
  }

  if (totalWeight === 0) return 0.0;
  const score = (earnedWeight / totalWeight) * 100.0;
  return Math.round(score * 10) / 10;
}

export interface SubgraphConceptInput {
  id: string;
  name: string;
  distance: number; // 0 for target, 1 for direct prerequisite, etc.
  masterySnapshot: number; // 0 - 100
}

export interface BlueprintGenerationResult {
  blueprintSlots: BlueprintSlot[];
  conceptWeights: Record<string, number>;
  unassessedCriticalPrereqs: Array<{ conceptId: string; conceptName: string; snapshotMastery: number }>;
  sampledConceptIds: string[];
}

/**
 * Deterministically generates assessment blueprint slots and concept weights.
 * - Caps concepts to <= 10.
 * - Samples target concept for 30-40% of slots, prerequisites for 60-70%.
 * - Identifies unassessed critical prerequisites (mastery < 80%) not sampled.
 */
export function generateAssessmentBlueprint(
  targetConceptId: string,
  subgraphConcepts: SubgraphConceptInput[],
  totalQuestions: number = 10
): BlueprintGenerationResult {
  const N = Math.max(8, Math.min(16, totalQuestions));
  const quotas = getAuthoritativeTierQuotas(N);

  const targetConcept = subgraphConcepts.find((c) => c.id === targetConceptId);
  const prerequisites = subgraphConcepts.filter((c) => c.id !== targetConceptId);

  // Concept Sampling Ceiling: Maximum 10 concepts
  // Deterministic sorting of prerequisites:
  // 1. Lowest current mastery score first
  // 2. Highest distance (topological depth)
  // 3. Alphabetical name
  const sortedPrereqs = [...prerequisites].sort((a, b) => {
    if (a.masterySnapshot !== b.masterySnapshot) return a.masterySnapshot - b.masterySnapshot;
    if (a.distance !== b.distance) return b.distance - a.distance;
    return a.name.localeCompare(b.name);
  });

  const maxPrereqsToSample = targetConcept ? 9 : 10;
  const sampledPrereqs = sortedPrereqs.slice(0, maxPrereqsToSample);
  const unsampledPrereqs = sortedPrereqs.slice(maxPrereqsToSample);

  // Unassessed critical prerequisites: unsampled concepts with mastery < 80% (V-R4 & V-R11)
  const unassessedCriticalPrereqs = unsampledPrereqs
    .filter((c) => c.masterySnapshot < 80.0)
    .map((c) => ({
      conceptId: c.id,
      conceptName: c.name,
      snapshotMastery: c.masterySnapshot,
    }));

  const allSampledConcepts: SubgraphConceptInput[] = [];
  if (targetConcept) {
    allSampledConcepts.push(targetConcept);
  }
  allSampledConcepts.push(...sampledPrereqs);

  // Concept weights precomputed
  const conceptWeights: Record<string, number> = {};
  for (const c of allSampledConcepts) {
    conceptWeights[c.id] = computeConceptDistanceWeight(c.distance);
  }

  // Quota allocation across concepts:
  // Target concept: ~30-40% of questions (e.g. 3 or 4 questions for N=10)
  // Prerequisites: ~60-70% distributed across prerequisites
  const targetQuestionCount = targetConcept
    ? sampledPrereqs.length > 0
      ? Math.max(2, Math.min(Math.round(N * 0.35), N - sampledPrereqs.length))
      : N
    : 0;

  const prereqQuestionCount = N - targetQuestionCount;

  // Distribute slots to concepts
  const conceptSlotAssignments: Array<{ conceptId: string; conceptName: string; distance: number }> = [];

  // Distribute prerequisite questions among sampled prerequisites
  if (sampledPrereqs.length > 0) {
    for (let i = 0; i < prereqQuestionCount; i++) {
      const prereq = sampledPrereqs[i % sampledPrereqs.length];
      conceptSlotAssignments.push({
        conceptId: prereq.id,
        conceptName: prereq.name,
        distance: prereq.distance,
      });
    }
  }

  // Add target concept questions
  if (targetConcept) {
    for (let i = 0; i < targetQuestionCount; i++) {
      conceptSlotAssignments.push({
        conceptId: targetConcept.id,
        conceptName: targetConcept.name,
        distance: 0,
      });
    }
  }

  // Sort slots in topological order: deepest prerequisite (highest distance) -> terminal target (distance 0)
  conceptSlotAssignments.sort((a, b) => {
    if (a.distance !== b.distance) return b.distance - a.distance;
    return a.conceptName.localeCompare(b.conceptName);
  });

  // Assign cognitive tiers matching Table 3.2 quotas:
  // remember -> understand -> apply -> analyze (foundational tiers to higher synthesis)
  const tierList: CognitiveTier[] = [];
  for (let i = 0; i < quotas.remember; i++) tierList.push('remember');
  for (let i = 0; i < quotas.understand; i++) tierList.push('understand');
  for (let i = 0; i < quotas.apply; i++) tierList.push('apply');
  for (let i = 0; i < quotas.analyze; i++) tierList.push('analyze');

  const blueprintSlots: BlueprintSlot[] = conceptSlotAssignments.map((assignment, idx) => ({
    slotIndex: idx,
    conceptId: assignment.conceptId,
    conceptName: assignment.conceptName,
    cognitiveTier: tierList[idx] || 'understand',
  }));

  return {
    blueprintSlots,
    conceptWeights,
    unassessedCriticalPrereqs,
    sampledConceptIds: allSampledConcepts.map((c) => c.id),
  };
}

export interface CalculateVerificationParams {
  authoritativeHistory: AuthoritativeFactualEventInput[];
  unassessedCriticalPrereqs: Array<{ conceptId: string; conceptName: string; snapshotMastery: number }>;
  conceptWeights: Record<string, number>;
  targetConceptId: string;
  targetGoalName: string;
  conceptNames: Record<string, string>;
  assessmentStartedAt: string;
  totalQuestions: number;
  assessmentSessionId?: string; // Phase 18 credential provenance anchor (optional for backward compat)
}

/**
 * Evaluates Synoptic Verification strictly from durable learning_events factual metadata.
 * sessionToken.history is explicitly NOT referenced (V-R16 & V-R17).
 */
export function calculateSynopticVerification(
  params: CalculateVerificationParams
): SynopticVerificationTranscript {
  const {
    authoritativeHistory,
    unassessedCriticalPrereqs,
    conceptWeights,
    targetConceptId,
    targetGoalName,
    conceptNames,
    assessmentStartedAt,
    totalQuestions,
    assessmentSessionId = '',
  } = params;

  // Group events by concept
  const conceptEventsMap = new Map<string, Array<{ difficulty: number; isCorrect: boolean }>>();
  const tierBreakdownMap: Record<CognitiveTier, { correct: number; total: number }> = {
    remember: { correct: 0, total: 0 },
    understand: { correct: 0, total: 0 },
    apply: { correct: 0, total: 0 },
    analyze: { correct: 0, total: 0 },
  };

  for (const evt of authoritativeHistory) {
    if (!conceptEventsMap.has(evt.concept_id)) {
      conceptEventsMap.set(evt.concept_id, []);
    }
    conceptEventsMap.get(evt.concept_id)!.push({
      difficulty: evt.difficulty,
      isCorrect: evt.is_correct,
    });

    const tier = evt.cognitive_tier;
    if (tierBreakdownMap[tier]) {
      tierBreakdownMap[tier].total += 1;
      if (evt.is_correct) {
        tierBreakdownMap[tier].correct += 1;
      }
    }
  }

  // Calculate concept scores
  const conceptOutcomes: ConceptOutcomes[] = [];
  let weightedSynopticNumerator = 0;
  let totalConceptWeights = 0;

  let targetConceptScore = 0;
  const prereqScores: number[] = [];

  for (const [conceptId, answers] of conceptEventsMap.entries()) {
    const score = calculateConceptScore(answers);
    const isPrereq = conceptId !== targetConceptId;
    const weight = conceptWeights[conceptId] ?? 1.25;

    conceptOutcomes.push({
      conceptId,
      conceptName: conceptNames[conceptId] || 'Concept',
      score,
      isPrerequisite: isPrereq,
      status: score >= 60.0 ? 'verified' : 'remedial_needed',
    });

    weightedSynopticNumerator += score * weight;
    totalConceptWeights += weight;

    if (conceptId === targetConceptId) {
      targetConceptScore = score;
    } else {
      prereqScores.push(score);
    }
  }

  // Synoptic score
  const synopticScore =
    totalConceptWeights > 0
      ? Math.round((weightedSynopticNumerator / totalConceptWeights) * 10) / 10
      : 0.0;

  // Prerequisite floor
  const prerequisiteFloorScore =
    prereqScores.length > 0 ? Math.min(...prereqScores) : 100.0;

  const hasUnresolvedCriticalPrereqs = unassessedCriticalPrereqs.length > 0;

  // Verification status gating (Contract 3.10)
  let verificationStatus: 'verified' | 'partial' | 'unverified' | 'insufficient_evidence';

  if (authoritativeHistory.length < totalQuestions) {
    verificationStatus = 'insufficient_evidence';
  } else if (
    synopticScore >= 80.0 &&
    targetConceptScore >= 75.0 &&
    prerequisiteFloorScore >= 60.0 &&
    !hasUnresolvedCriticalPrereqs
  ) {
    verificationStatus = 'verified';
  } else if (
    (synopticScore >= 50.0 && synopticScore < 80.0) ||
    (synopticScore >= 80.0 && prerequisiteFloorScore < 60.0) ||
    (synopticScore >= 80.0 && hasUnresolvedCriticalPrereqs)
  ) {
    verificationStatus = 'partial';
  } else {
    verificationStatus = 'unverified';
  }

  // Tier breakdown
  const tierBreakdown: Record<CognitiveTier, { correct: number; total: number; accuracy: number }> = {
    remember: {
      ...tierBreakdownMap.remember,
      accuracy:
        tierBreakdownMap.remember.total > 0
          ? Math.round((tierBreakdownMap.remember.correct / tierBreakdownMap.remember.total) * 100)
          : 0,
    },
    understand: {
      ...tierBreakdownMap.understand,
      accuracy:
        tierBreakdownMap.understand.total > 0
          ? Math.round((tierBreakdownMap.understand.correct / tierBreakdownMap.understand.total) * 100)
          : 0,
    },
    apply: {
      ...tierBreakdownMap.apply,
      accuracy:
        tierBreakdownMap.apply.total > 0
          ? Math.round((tierBreakdownMap.apply.correct / tierBreakdownMap.apply.total) * 100)
          : 0,
    },
    analyze: {
      ...tierBreakdownMap.analyze,
      accuracy:
        tierBreakdownMap.analyze.total > 0
          ? Math.round((tierBreakdownMap.analyze.correct / tierBreakdownMap.analyze.total) * 100)
          : 0,
    },
  };

  // Authoritative duration
  const lastEvent = authoritativeHistory[authoritativeHistory.length - 1];
  const lastAnsweredAt = lastEvent?.answered_at || new Date().toISOString();
  const startTime = new Date(assessmentStartedAt).getTime();
  const endTime = new Date(lastAnsweredAt).getTime();
  const durationSeconds = Math.max(1, Math.round((endTime - startTime) / 1000));

  const verifiedAt = new Date().toISOString();
  const evidenceAsOf = lastAnsweredAt;
  const conceptsVerifiedCount = conceptOutcomes.filter((c) => c.status === 'verified').length;

  return {
    transcriptId: crypto.randomUUID(),
    targetGoalId: targetConceptId,
    targetGoalName,
    verificationStatus,
    synopticScore,
    targetConceptScore,
    prerequisiteFloorScore,
    hasUnresolvedCriticalPrereqs,
    unresolvedPrerequisiteNames: unassessedCriticalPrereqs.map((c) => c.conceptName),
    tierBreakdown,
    conceptOutcomes,
    verifiedAt,
    durationSeconds,
    // Phase 18 credential provenance fields
    assessmentSessionId,
    targetConceptId,
    targetConceptName: targetGoalName,
    totalQuestions,
    conceptsVerifiedCount,
    evidenceAsOf,
  };
}
