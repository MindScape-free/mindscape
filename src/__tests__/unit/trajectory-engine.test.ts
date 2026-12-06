import {
  calculateConceptWeight,
  calculateConceptRetentionDecay,
  evaluatePacing,
  sortTopologically,
  unrollTargetPrerequisiteSubgraph,
  unrollDomainSubgraph,
  calculateGoalTrajectory,
  DEFAULT_MAX_NEW_CONCEPTS_PER_DAY,
  MAX_DOMAIN_CONCEPTS,
  MAX_CONCEPT_PREREQ_DEPTH,
  MAX_CONCEPT_PREREQ_NODES,
} from '@/lib/trajectory-engine';
import { DEFAULT_LAMBDA } from '@/lib/mastery-engine';

describe('Phase 16 Trajectory Engine — Mathematical & Algorithmic Invariants', () => {
  const asOf = new Date('2026-09-19T12:00:00.000Z');

  describe('1. Weight Formula (T-R1)', () => {
    it('calculates deterministic weight with non-zero denominator at distance 0', () => {
      const w0 = calculateConceptWeight(0);
      expect(w0).toBeCloseTo(1.5, 5); // 1.0 + 0.5 / (1 + 0) = 1.5
    });

    it('calculates decreasing weights for deeper prerequisite distances', () => {
      const w1 = calculateConceptWeight(1);
      const w2 = calculateConceptWeight(2);
      const w3 = calculateConceptWeight(3);

      expect(w1).toBeCloseTo(1.25, 5); // 1.0 + 0.5 / 2 = 1.25
      expect(w2).toBeCloseTo(1.16667, 4); // 1.0 + 0.5 / 3 = 1.1667
      expect(w3).toBeCloseTo(1.125, 5); // 1.0 + 0.5 / 4 = 1.125

      expect(w0Weight(0)).toBeGreaterThan(w1);
      expect(w1).toBeGreaterThan(w2);
      expect(w2).toBeGreaterThan(w3);
    });

    function w0Weight(d: number) {
      return calculateConceptWeight(d);
    }
  });

  describe('2. Concept Retention Decay & Zero Attempts', () => {
    it('returns 0.0 for unrated concepts (0 attempts)', () => {
      const decay = calculateConceptRetentionDecay(
        85,
        0, // 0 attempts
        null,
        '2026-09-01T12:00:00.000Z',
        new Date('2026-09-29T12:00:00.000Z'),
        asOf,
        DEFAULT_LAMBDA
      );
      expect(decay).toBe(0.0);
    });

    it('calculates exact half-life decay at 30 days for 100% mastery', () => {
      const baseline = new Date('2026-09-19T12:00:00.000Z');
      const targetDate = new Date('2026-10-19T12:00:00.000Z'); // 30 days later

      const decay = calculateConceptRetentionDecay(
        100,
        5,
        baseline.toISOString(),
        baseline.toISOString(),
        targetDate,
        asOf,
        DEFAULT_LAMBDA
      );

      // 30 days with DEFAULT_LAMBDA (0.023105) ~ 0.50
      expect(decay).toBeCloseTo(0.5, 2);
    });

    it('calculates quarter-life decay at 60 days', () => {
      const baseline = new Date('2026-09-19T12:00:00.000Z');
      const targetDate = new Date('2026-11-18T12:00:00.000Z'); // 60 days later

      const decay = calculateConceptRetentionDecay(
        100,
        5,
        baseline.toISOString(),
        baseline.toISOString(),
        targetDate,
        asOf,
        DEFAULT_LAMBDA
      );

      expect(decay).toBeCloseTo(0.25, 2);
    });
  });

  describe('3. Prerequisite Bottleneck Floor (T-R3)', () => {
    it('strictly clamps readiness score <= 25% when a critical prerequisite has 0% retention', () => {
      const targetId = 'c-target';
      const prereqId = 'c-prereq';

      const concepts = [
        { id: targetId, name: 'Target Concept', domain: 'Math', created_at: asOf.toISOString() },
        { id: prereqId, name: 'Prerequisite Concept', domain: 'Math', created_at: asOf.toISOString() },
      ];

      const edges = [
        { from_concept_id: prereqId, to_concept_id: targetId, relationship_type: 'prerequisite_of' },
      ];

      // Target is 100% mastered, prerequisite has 0 attempts (0% retention)
      const masteryRecords = [
        { concept_id: targetId, mastery_score: 100, attempts_count: 10, last_attempt_at: asOf.toISOString() },
        { concept_id: prereqId, mastery_score: 0, attempts_count: 0, last_attempt_at: null },
      ];

      const result = calculateGoalTrajectory({
        scope: 'concept',
        targetConceptId: targetId,
        asOf,
        targetDate: asOf, // same day
        concepts,
        edges,
        masteryRecords,
        reviewSchedules: [],
        activeGaps: [],
        historicalThroughput: 1.0,
      });

      // Without bottleneck floor, weighted avg would be around:
      // (1.5 * 100 + 1.25 * 0) / (1.5 + 1.25) = 150 / 2.75 ~ 54.5%
      // With bottleneck floor: min(54.5, 0 + 25) = 25.0%
      expect(result.baseReadinessScore).toBeGreaterThan(50);
      expect(result.prerequisiteFloor).toBe(0.0);
      expect(result.goalReadinessScore).toBe(25.0);
    });

    it('does not clamp an isolated concept without prerequisites', () => {
      const targetId = 'c-isolated';
      const concepts = [
        { id: targetId, name: 'Isolated Concept', domain: 'Physics', created_at: asOf.toISOString() },
      ];

      const masteryRecords = [
        { concept_id: targetId, mastery_score: 90, attempts_count: 5, last_attempt_at: asOf.toISOString() },
      ];

      const result = calculateGoalTrajectory({
        scope: 'concept',
        targetConceptId: targetId,
        asOf,
        targetDate: asOf,
        concepts,
        edges: [],
        masteryRecords,
        reviewSchedules: [],
        activeGaps: [],
        historicalThroughput: 1.0,
      });

      expect(result.prerequisiteFloor).toBe(100.0);
      expect(result.goalReadinessScore).toBe(90.0);
    });
  });

  describe('4. Kahn Topological Sorting & Cycle Detection (T-C2)', () => {
    it('produces valid topological sequence where prerequisites precede dependents', () => {
      const conceptsMap = new Map([
        ['A', { id: 'A', name: 'A', domain: 'CS', created_at: asOf.toISOString() }],
        ['B', { id: 'B', name: 'B', domain: 'CS', created_at: asOf.toISOString() }],
        ['C', { id: 'C', name: 'C', domain: 'CS', created_at: asOf.toISOString() }],
      ]);

      // A -> B -> C (A is prereq of B, B is prereq of C)
      const edges = [
        { from: 'A', to: 'B' },
        { from: 'B', to: 'C' },
      ];

      const masteryMap = new Map([['A', 80], ['B', 70], ['C', 60]]);

      const topo = sortTopologically(['A', 'B', 'C'], edges, conceptsMap, masteryMap);

      expect(topo.graphIntegrity).toBe('valid');
      expect(topo.sortedConceptIds).toEqual(['A', 'B', 'C']);
      expect(topo.cycleNodeIds.size).toBe(0);
    });

    it('detects cycles defensively and marks graphIntegrity cycle_detected', () => {
      const conceptsMap = new Map([
        ['X', { id: 'X', name: 'X', domain: 'CS', created_at: asOf.toISOString() }],
        ['Y', { id: 'Y', name: 'Y', domain: 'CS', created_at: asOf.toISOString() }],
      ]);

      // Circular: X -> Y and Y -> X
      const edges = [
        { from: 'X', to: 'Y' },
        { from: 'Y', to: 'X' },
      ];

      const masteryMap = new Map([['X', 50], ['Y', 50]]);

      const topo = sortTopologically(['X', 'Y'], edges, conceptsMap, masteryMap);

      expect(topo.graphIntegrity).toBe('cycle_detected');
      expect(topo.cycleNodeIds.has('X')).toBe(true);
      expect(topo.cycleNodeIds.has('Y')).toBe(true);
    });
  });

  describe('5. Boundedness & Domain Ceiling (T-R7 & T-R8)', () => {
    it('caps domain concepts at MAX_DOMAIN_CONCEPTS (200) and marks partiallyResolved', () => {
      const allConceptsMap = new Map<string, any>();
      for (let i = 0; i < 250; i++) {
        const id = `c-${i}`;
        allConceptsMap.set(id, { id, name: `Concept ${i}`, domain: 'AI', created_at: asOf.toISOString() });
      }

      const masteryMap = new Map<string, number>();
      const gapsMap = new Map<string, number>();

      const subgraph = unrollDomainSubgraph(
        'AI',
        allConceptsMap,
        new Map(),
        masteryMap,
        gapsMap,
        MAX_DOMAIN_CONCEPTS
      );

      expect(subgraph.nodes.size).toBe(200);
      expect(subgraph.partiallyResolved).toBe(true);
      expect(subgraph.boundaryBlockers.length).toBe(50);
    });

    it('flags cross-domain prerequisite ancestors with isCrossDomain = true', () => {
      const targetId = 'c-ml';
      const crossPrereqId = 'c-linear-algebra';

      const conceptsMap = new Map([
        [targetId, { id: targetId, name: 'Machine Learning', domain: 'Computer Science', created_at: asOf.toISOString() }],
        [crossPrereqId, { id: crossPrereqId, name: 'Linear Algebra', domain: 'Mathematics', created_at: asOf.toISOString() }],
      ]);

      const inboundPrereqMap = new Map([[targetId, [crossPrereqId]]]);

      const subgraph = unrollTargetPrerequisiteSubgraph(
        targetId,
        conceptsMap,
        inboundPrereqMap,
        MAX_CONCEPT_PREREQ_DEPTH,
        MAX_CONCEPT_PREREQ_NODES
      );

      const crossNode = subgraph.nodes.get(crossPrereqId);
      expect(crossNode).toBeDefined();
      expect(crossNode?.isCrossDomain).toBe(true);
    });
  });

  describe('6. Pacing Status Evaluation (T-R4 & T-R5)', () => {
    it('returns insufficient_history when historical velocity is 0 and concepts are unmastered', () => {
      const status = evaluatePacing(5, 1.0, 0);
      expect(status).toBe('insufficient_history');
    });

    it('returns ahead when 0 concepts are unmastered', () => {
      const status = evaluatePacing(0, 0, 2.0);
      expect(status).toBe('ahead');
    });

    it('returns ahead when required velocity is <= 0.5 * historical', () => {
      const status = evaluatePacing(3, 0.4, 1.0);
      expect(status).toBe('ahead');
    });

    it('returns on_track when required velocity is <= 1.0 * historical', () => {
      const status = evaluatePacing(3, 0.9, 1.0);
      expect(status).toBe('on_track');
    });

    it('returns at_risk when required velocity is between 1.0 and 2.0 * historical', () => {
      const status = evaluatePacing(3, 1.5, 1.0);
      expect(status).toBe('at_risk');
    });

    it('returns infeasible when required velocity > 2.0 * historical', () => {
      const status = evaluatePacing(10, 3.5, 1.0);
      expect(status).toBe('infeasible');
    });
  });

  describe('7. Daily Prescription Composition & Deduplication (T-R6 & T-R11)', () => {
    it('deduplicates concepts appearing in reviews and active gaps under review priority', () => {
      const targetId = 'c-target';
      const concepts = [
        { id: targetId, name: 'Dual Candidate', domain: 'Biology', created_at: asOf.toISOString() },
      ];

      const masteryRecords = [
        { concept_id: targetId, mastery_score: 50, attempts_count: 2, last_attempt_at: asOf.toISOString() },
      ];

      // Overdue review
      const reviewSchedules = [
        { concept_id: targetId, due_at: new Date('2026-09-18T12:00:00.000Z').toISOString(), box_level: 1 },
      ];

      // Active gap
      const activeGaps: any[] = [
        {
          id: 'g-1',
          conceptId: targetId,
          conceptName: 'Dual Candidate',
          domain: 'Biology',
          type: 'fragile_knowledge',
          severity: 'high',
        },
      ];

      const result = calculateGoalTrajectory({
        scope: 'concept',
        targetConceptId: targetId,
        asOf,
        targetDate: new Date('2026-09-26T12:00:00.000Z'),
        concepts,
        edges: [],
        masteryRecords,
        reviewSchedules,
        activeGaps,
        historicalThroughput: 1.0,
      });

      // Should only appear once in daily prescription
      expect(result.dailyPrescription.length).toBe(1);
      expect(result.dailyPrescription[0].conceptId).toBe(targetId);
      expect(result.dailyPrescription[0].category).toBe('due_review');
    });

    it('caps unblocked frontier concepts at DEFAULT_MAX_NEW_CONCEPTS_PER_DAY (5)', () => {
      const concepts = [];
      const masteryRecords = [];

      for (let i = 0; i < 15; i++) {
        const id = `node-${i}`;
        concepts.push({ id, name: `Node ${i}`, domain: 'General', created_at: asOf.toISOString() });
        masteryRecords.push({ concept_id: id, mastery_score: 20, attempts_count: 1, last_attempt_at: asOf.toISOString() });
      }

      // Domain scope with 15 unmastered independent nodes
      const result = calculateGoalTrajectory({
        scope: 'domain',
        targetDomain: 'General',
        asOf,
        targetDate: new Date('2026-09-20T12:00:00.000Z'), // 1 day remaining -> required velocity = 15
        concepts,
        edges: [],
        masteryRecords,
        reviewSchedules: [],
        activeGaps: [],
        historicalThroughput: 5.0,
        maxNewConceptsPerDay: DEFAULT_MAX_NEW_CONCEPTS_PER_DAY,
      });

      const frontierConcepts = result.dailyPrescription.filter(p => p.category === 'unblocked_frontier');
      expect(frontierConcepts.length).toBeLessThanOrEqual(DEFAULT_MAX_NEW_CONCEPTS_PER_DAY);
      expect(frontierConcepts.length).toBe(5);
    });
  });
});
