import {
  getAuthoritativeTierQuotas,
  stepAdaptiveDifficulty,
  computeConceptDistanceWeight,
  computeQuestionWeight,
  calculateConceptScore,
  generateAssessmentBlueprint,
  calculateSynopticVerification,
  AuthoritativeFactualEventInput,
  AUTHORITATIVE_QUOTA_TABLE,
} from '@/lib/assessment-engine';

describe('Phase 17 Assessment Engine', () => {
  describe('Authoritative Quota Table (V-R8)', () => {
    it('returns exact normative quotas for every N in [8, 16]', () => {
      const expected = {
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

      for (let n = 8; n <= 16; n++) {
        const quotas = getAuthoritativeTierQuotas(n);
        expect(quotas).toEqual(expected[n as keyof typeof expected]);
        const sum = quotas.remember + quotas.understand + quotas.apply + quotas.analyze;
        expect(sum).toBe(n);
      }
    });

    it('rejects N outside [8, 16]', () => {
      expect(() => getAuthoritativeTierQuotas(7)).toThrow(/Unsupported assessment length/);
      expect(() => getAuthoritativeTierQuotas(17)).toThrow(/Unsupported assessment length/);
    });
  });

  describe('Bounded Adaptive Difficulty Controller (V-R5)', () => {
    it('increases difficulty on correct answer up to ceiling 5', () => {
      expect(stepAdaptiveDifficulty(1, true)).toBe(2);
      expect(stepAdaptiveDifficulty(3, true)).toBe(4);
      expect(stepAdaptiveDifficulty(4, true)).toBe(5);
      expect(stepAdaptiveDifficulty(5, true)).toBe(5); // Clamped at 5
    });

    it('decreases difficulty on incorrect answer down to floor 1', () => {
      expect(stepAdaptiveDifficulty(5, false)).toBe(4);
      expect(stepAdaptiveDifficulty(3, false)).toBe(2);
      expect(stepAdaptiveDifficulty(2, false)).toBe(1);
      expect(stepAdaptiveDifficulty(1, false)).toBe(1); // Clamped at 1
    });
  });

  describe('Concept Distance & Question Weights (V-R7)', () => {
    it('computes locked Phase 16 concept distance weights', () => {
      expect(computeConceptDistanceWeight(0)).toBe(1.5); // Target
      expect(computeConceptDistanceWeight(1)).toBe(1.25); // Direct prerequisite
      expect(computeConceptDistanceWeight(2)).toBeCloseTo(1.167, 2); // Depth 2
    });

    it('computes difficulty question weights', () => {
      expect(computeQuestionWeight(1)).toBe(0.6);
      expect(computeQuestionWeight(3)).toBe(0.8);
      expect(computeQuestionWeight(5)).toBe(1.0);
    });
  });

  describe('Concept Score Calculation', () => {
    it('weights correct answers by question difficulty', () => {
      // 1 correct at D=5 (w=1.0), 1 incorrect at D=1 (w=0.6)
      // total = 1.6, earned = 1.0 -> 1.0 / 1.6 * 100 = 62.5%
      const score = calculateConceptScore([
        { difficulty: 5, isCorrect: true },
        { difficulty: 1, isCorrect: false },
      ]);
      expect(score).toBe(62.5);
    });

    it('returns 0 for empty answers', () => {
      expect(calculateConceptScore([])).toBe(0.0);
    });
  });

  describe('Blueprint Generation', () => {
    const mockConcepts = [
      { id: 'target-1', name: 'Target Concept', distance: 0, masterySnapshot: 40 },
      { id: 'prereq-1', name: 'Direct Prereq', distance: 1, masterySnapshot: 65 },
      { id: 'prereq-2', name: 'Foundational Prereq', distance: 2, masterySnapshot: 50 },
    ];

    it('generates deterministic slots topologically sequenced', () => {
      const blueprint = generateAssessmentBlueprint('target-1', mockConcepts, 10);
      expect(blueprint.blueprintSlots).toHaveLength(10);

      // Deepest distance prerequisites should come before terminal concept
      const firstSlot = blueprint.blueprintSlots[0];
      const lastSlot = blueprint.blueprintSlots[9];

      expect(firstSlot.conceptId).toBe('prereq-2'); // distance 2
      expect(lastSlot.conceptId).toBe('target-1'); // distance 0
    });

    it('captures unassessed critical prerequisites when subgraph exceeds 10 concepts', () => {
      // 1 target + 15 prereqs = 16 concepts total, all with low mastery (<80%)
      const largeSubgraph = [
        { id: 'target-1', name: 'Target', distance: 0, masterySnapshot: 70 },
      ];
      for (let i = 1; i <= 15; i++) {
        largeSubgraph.push({
          id: `prereq-${i}`,
          name: `Prereq ${i}`,
          distance: 1,
          masterySnapshot: 45, // All have low mastery (<80%)
        });
      }

      const blueprint = generateAssessmentBlueprint('target-1', largeSubgraph, 10);
      expect(blueprint.sampledConceptIds.length).toBeLessThanOrEqual(10);
      // Unsampled prereqs with mastery < 80% should be flagged (15 - 9 = 6 unsampled)
      expect(blueprint.unassessedCriticalPrereqs.length).toBeGreaterThan(0);
      expect(blueprint.unassessedCriticalPrereqs.length).toBe(6);
    });
  });

  describe('Authoritative Synoptic Verification Calculation (V-R17)', () => {
    const targetId = 'target-concept-uuid';
    const prereqId = 'prereq-concept-uuid';
    const conceptWeights = {
      [targetId]: 1.5,
      [prereqId]: 1.25,
    };
    const conceptNames = {
      [targetId]: 'Neural Networks',
      [prereqId]: 'Linear Algebra',
    };
    const startedAt = '2026-09-19T18:00:00.000Z';

    it('calculates verified status when all criteria pass', () => {
      // 10 answers: 6 target (all correct), 4 prereq (all correct)
      const events: AuthoritativeFactualEventInput[] = [
        { question_id: 'q0', slot_index: 0, concept_id: prereqId, cognitive_tier: 'remember', difficulty: 3, selected_option_index: 0, is_correct: true, resulting_difficulty: 4, answered_at: '2026-09-19T18:02:00.000Z' },
        { question_id: 'q1', slot_index: 1, concept_id: prereqId, cognitive_tier: 'remember', difficulty: 4, selected_option_index: 0, is_correct: true, resulting_difficulty: 5, answered_at: '2026-09-19T18:03:00.000Z' },
        { question_id: 'q2', slot_index: 2, concept_id: prereqId, cognitive_tier: 'understand', difficulty: 5, selected_option_index: 0, is_correct: true, resulting_difficulty: 5, answered_at: '2026-09-19T18:04:00.000Z' },
        { question_id: 'q3', slot_index: 3, concept_id: prereqId, cognitive_tier: 'understand', difficulty: 5, selected_option_index: 0, is_correct: true, resulting_difficulty: 5, answered_at: '2026-09-19T18:05:00.000Z' },
        { question_id: 'q4', slot_index: 4, concept_id: targetId, cognitive_tier: 'understand', difficulty: 5, selected_option_index: 0, is_correct: true, resulting_difficulty: 5, answered_at: '2026-09-19T18:06:00.000Z' },
        { question_id: 'q5', slot_index: 5, concept_id: targetId, cognitive_tier: 'apply', difficulty: 5, selected_option_index: 0, is_correct: true, resulting_difficulty: 5, answered_at: '2026-09-19T18:07:00.000Z' },
        { question_id: 'q6', slot_index: 6, concept_id: targetId, cognitive_tier: 'apply', difficulty: 5, selected_option_index: 0, is_correct: true, resulting_difficulty: 5, answered_at: '2026-09-19T18:08:00.000Z' },
        { question_id: 'q7', slot_index: 7, concept_id: targetId, cognitive_tier: 'apply', difficulty: 5, selected_option_index: 0, is_correct: true, resulting_difficulty: 5, answered_at: '2026-09-19T18:09:00.000Z' },
        { question_id: 'q8', slot_index: 8, concept_id: targetId, cognitive_tier: 'analyze', difficulty: 5, selected_option_index: 0, is_correct: true, resulting_difficulty: 5, answered_at: '2026-09-19T18:10:00.000Z' },
        { question_id: 'q9', slot_index: 9, concept_id: targetId, cognitive_tier: 'analyze', difficulty: 5, selected_option_index: 0, is_correct: true, resulting_difficulty: 5, answered_at: '2026-09-19T18:12:00.000Z' },
      ];

      const transcript = calculateSynopticVerification({
        authoritativeHistory: events,
        unassessedCriticalPrereqs: [],
        conceptWeights,
        targetConceptId: targetId,
        targetGoalName: 'Deep Learning Mastery',
        conceptNames,
        assessmentStartedAt: startedAt,
        totalQuestions: 10,
      });

      expect(transcript.verificationStatus).toBe('verified');
      expect(transcript.synopticScore).toBe(100);
      expect(transcript.prerequisiteFloorScore).toBe(100);
      expect(transcript.durationSeconds).toBe(720); // 12 minutes (720s)
      expect(transcript.hasUnresolvedCriticalPrereqs).toBe(false);
      expect(transcript.tierBreakdown.analyze.accuracy).toBe(100);
    });

    it('downgrades status to partial when prerequisite floor is below 60%', () => {
      // Learner aces target concept (100%), but fails prerequisite concept (0%)
      const events: AuthoritativeFactualEventInput[] = [
        { question_id: 'q0', slot_index: 0, concept_id: prereqId, cognitive_tier: 'remember', difficulty: 3, selected_option_index: 1, is_correct: false, resulting_difficulty: 2, answered_at: '2026-09-19T18:02:00.000Z' },
        { question_id: 'q1', slot_index: 1, concept_id: prereqId, cognitive_tier: 'remember', difficulty: 2, selected_option_index: 1, is_correct: false, resulting_difficulty: 1, answered_at: '2026-09-19T18:03:00.000Z' },
        { question_id: 'q2', slot_index: 2, concept_id: prereqId, cognitive_tier: 'understand', difficulty: 1, selected_option_index: 1, is_correct: false, resulting_difficulty: 1, answered_at: '2026-09-19T18:04:00.000Z' },
        { question_id: 'q3', slot_index: 3, concept_id: prereqId, cognitive_tier: 'understand', difficulty: 1, selected_option_index: 1, is_correct: false, resulting_difficulty: 1, answered_at: '2026-09-19T18:05:00.000Z' },
        { question_id: 'q4', slot_index: 4, concept_id: targetId, cognitive_tier: 'understand', difficulty: 1, selected_option_index: 0, is_correct: true, resulting_difficulty: 2, answered_at: '2026-09-19T18:06:00.000Z' },
        { question_id: 'q5', slot_index: 5, concept_id: targetId, cognitive_tier: 'apply', difficulty: 2, selected_option_index: 0, is_correct: true, resulting_difficulty: 3, answered_at: '2026-09-19T18:07:00.000Z' },
        { question_id: 'q6', slot_index: 6, concept_id: targetId, cognitive_tier: 'apply', difficulty: 3, selected_option_index: 0, is_correct: true, resulting_difficulty: 4, answered_at: '2026-09-19T18:08:00.000Z' },
        { question_id: 'q7', slot_index: 7, concept_id: targetId, cognitive_tier: 'apply', difficulty: 4, selected_option_index: 0, is_correct: true, resulting_difficulty: 5, answered_at: '2026-09-19T18:09:00.000Z' },
        { question_id: 'q8', slot_index: 8, concept_id: targetId, cognitive_tier: 'analyze', difficulty: 5, selected_option_index: 0, is_correct: true, resulting_difficulty: 5, answered_at: '2026-09-19T18:10:00.000Z' },
        { question_id: 'q9', slot_index: 9, concept_id: targetId, cognitive_tier: 'analyze', difficulty: 5, selected_option_index: 0, is_correct: true, resulting_difficulty: 5, answered_at: '2026-09-19T18:12:00.000Z' },
      ];

      const transcript = calculateSynopticVerification({
        authoritativeHistory: events,
        unassessedCriticalPrereqs: [],
        conceptWeights,
        targetConceptId: targetId,
        targetGoalName: 'Deep Learning Mastery',
        conceptNames,
        assessmentStartedAt: startedAt,
        totalQuestions: 10,
      });

      expect(transcript.prerequisiteFloorScore).toBe(0.0);
      expect(transcript.targetConceptScore).toBe(100.0);
      // Prerequisite failure strictly downgrades status to partial (V-R4)
      expect(transcript.verificationStatus).toBe('partial');
    });

    it('downgrades status to partial when unassessed critical prerequisites exist', () => {
      const allCorrectEvents: AuthoritativeFactualEventInput[] = Array.from({ length: 10 }, (_, i) => ({
        question_id: `q${i}`,
        slot_index: i,
        concept_id: i < 4 ? prereqId : targetId,
        cognitive_tier: 'apply',
        difficulty: 3,
        selected_option_index: 0,
        is_correct: true,
        resulting_difficulty: 4,
        answered_at: '2026-09-19T18:10:00.000Z',
      }));

      const transcript = calculateSynopticVerification({
        authoritativeHistory: allCorrectEvents,
        unassessedCriticalPrereqs: [
          { conceptId: 'unsampled-prereq-1', conceptName: 'Multivariate Calculus', snapshotMastery: 45 },
        ],
        conceptWeights,
        targetConceptId: targetId,
        targetGoalName: 'Deep Learning Mastery',
        conceptNames,
        assessmentStartedAt: startedAt,
        totalQuestions: 10,
      });

      expect(transcript.hasUnresolvedCriticalPrereqs).toBe(true);
      // Gated to partial because unassessed critical foundation is unresolved
      expect(transcript.verificationStatus).toBe('partial');
    });

    it('returns insufficient_evidence when questions answered < totalQuestions', () => {
      const incompleteEvents: AuthoritativeFactualEventInput[] = [
        { question_id: 'q0', slot_index: 0, concept_id: targetId, cognitive_tier: 'remember', difficulty: 3, selected_option_index: 0, is_correct: true, resulting_difficulty: 4, answered_at: '2026-09-19T18:02:00.000Z' },
      ];

      const transcript = calculateSynopticVerification({
        authoritativeHistory: incompleteEvents,
        unassessedCriticalPrereqs: [],
        conceptWeights,
        targetConceptId: targetId,
        targetGoalName: 'Goal',
        conceptNames,
        assessmentStartedAt: startedAt,
        totalQuestions: 10,
      });

      expect(transcript.verificationStatus).toBe('insufficient_evidence');
    });
  });
});
