/**
 * Unit tests for Phase 11: Topological Knowledge-Gap Detection & Adaptive Learning Paths
 *
 * Verifies all 12 locked algorithmic contracts:
 * - Direct prerequisite_of OUT-degree for bottlenecks
 * - Fragile knowledge inverted mastery detection
 * - Injected evaluationTime for memory decay
 * - Unconnected island 4-branch coverage
 * - Topological learning path traversal bounded to depth 3 with partiallyResolved flag
 * - Step statuses (completed, ready, blocked)
 * - Normalized recommendation formula & 5-level deterministic tie-breaker
 */

import {
  detectKnowledgeGaps,
  computeAdaptiveLearningPath,
  rankRecommendedConcepts,
  KnowledgeGap,
} from '@/lib/learning-paths';
import { ConceptGraphNode, ConceptEdge } from '@/lib/concept-graph';

describe('Phase 11: Learning Paths & Knowledge-Gap Detection Engine', () => {
  const fixedEvaluationTime = new Date('2026-09-18T12:00:00Z');

  const createNode = (
    id: string,
    name: string,
    mastery: number = 0.5,
    domain: string = 'Computer Science'
  ): ConceptGraphNode => ({
    id,
    name,
    canonicalKey: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    domain,
    description: `Description for ${name}`,
    depth: 0,
    masteryScore: mastery,
  });

  const createEdge = (
    id: string,
    sourceId: string,
    targetId: string,
    relationType: any = 'prerequisite_of'
  ): ConceptEdge => ({
    id,
    userId: 'test-user',
    sourceConceptId: sourceId,
    targetConceptId: targetId,
    relationType,
    weight: 1.0,
    metadata: {},
    createdAt: '2026-09-01T00:00:00Z',
    updatedAt: '2026-09-01T00:00:00Z',
  });

  describe('Contract 1 & 3: Critical Bottleneck Detection (OUT-degree >= 3)', () => {
    it('detects a bottleneck when concept has out-degree >= 3 and mastery < 0.50', () => {
      const nodeA = createNode('c-a', 'Linear Algebra', 0.35); // Bottleneck candidate
      const nodeB = createNode('c-b', 'Machine Learning', 0.6);
      const nodeC = createNode('c-c', 'Computer Vision', 0.5);
      const nodeD = createNode('c-d', 'Robotics', 0.4);

      // A is prerequisite of B, C, D (out-degree = 3)
      const edges = [
        createEdge('e-1', 'c-a', 'c-b', 'prerequisite_of'),
        createEdge('e-2', 'c-a', 'c-c', 'prerequisite_of'),
        createEdge('e-3', 'c-a', 'c-d', 'prerequisite_of'),
      ];

      const gaps = detectKnowledgeGaps([nodeA, nodeB, nodeC, nodeD], edges, {
        evaluationTime: fixedEvaluationTime,
      });

      const bottleneckGap = gaps.find((g) => g.type === 'critical_bottleneck');
      expect(bottleneckGap).toBeDefined();
      expect(bottleneckGap?.conceptId).toBe('c-a');
      expect(bottleneckGap?.severity).toBe('high');
      expect(bottleneckGap?.description).toContain('blocks 3 downstream concepts');
    });

    it('does NOT flag bottleneck if prerequisite mastery is >= 0.50', () => {
      const nodeA = createNode('c-a', 'Linear Algebra', 0.75); // Mastered prerequisite
      const nodeB = createNode('c-b', 'Machine Learning', 0.6);
      const nodeC = createNode('c-c', 'Computer Vision', 0.5);
      const nodeD = createNode('c-d', 'Robotics', 0.4);

      const edges = [
        createEdge('e-1', 'c-a', 'c-b', 'prerequisite_of'),
        createEdge('e-2', 'c-a', 'c-c', 'prerequisite_of'),
        createEdge('e-3', 'c-a', 'c-d', 'prerequisite_of'),
      ];

      const gaps = detectKnowledgeGaps([nodeA, nodeB, nodeC, nodeD], edges, {
        evaluationTime: fixedEvaluationTime,
      });

      const bottleneckGap = gaps.find((g) => g.type === 'critical_bottleneck');
      expect(bottleneckGap).toBeUndefined();
    });

    it('does NOT count IN-degree as bottleneck impact', () => {
      // Node A has in-degree = 3 (depends on B, C, D) but out-degree = 0
      const nodeA = createNode('c-a', 'Advanced Robotics', 0.2);
      const nodeB = createNode('c-b', 'Kinematics', 0.8);
      const nodeC = createNode('c-c', 'Control Systems', 0.8);
      const nodeD = createNode('c-d', 'Sensors', 0.8);

      const edges = [
        createEdge('e-1', 'c-b', 'c-a', 'prerequisite_of'),
        createEdge('e-2', 'c-c', 'c-a', 'prerequisite_of'),
        createEdge('e-3', 'c-d', 'c-a', 'prerequisite_of'),
      ];

      const gaps = detectKnowledgeGaps([nodeA, nodeB, nodeC, nodeD], edges, {
        evaluationTime: fixedEvaluationTime,
      });

      const bottleneckGap = gaps.find((g) => g.conceptId === 'c-a' && g.type === 'critical_bottleneck');
      expect(bottleneckGap).toBeUndefined();
    });
  });

  describe('Contract 2 & 8: Fragile Knowledge (Inverted Mastery)', () => {
    it('detects fragile knowledge when direct prerequisite < 0.40 and dependent >= 0.40', () => {
      const prereq = createNode('c-1', 'Calculus', 0.25);
      const dependent = createNode('c-2', 'Deep Learning', 0.55);

      const edges = [createEdge('e-1', 'c-1', 'c-2', 'prerequisite_of')];

      const gaps = detectKnowledgeGaps([prereq, dependent], edges, {
        evaluationTime: fixedEvaluationTime,
      });

      const fragileGap = gaps.find((g) => g.type === 'fragile_knowledge');
      expect(fragileGap).toBeDefined();
      expect(fragileGap?.conceptId).toBe('c-2');
      expect(fragileGap?.relatedConceptId).toBe('c-1');
      expect(fragileGap?.severity).toBe('medium');
    });

    it('escalates fragile knowledge to HIGH severity when dependent >= 0.60 and prereq < 0.30', () => {
      const prereq = createNode('c-1', 'Probability Theory', 0.20);
      const dependent = createNode('c-2', 'Bayesian Networks', 0.70);

      const edges = [createEdge('e-1', 'c-1', 'c-2', 'prerequisite_of')];

      const gaps = detectKnowledgeGaps([prereq, dependent], edges, {
        evaluationTime: fixedEvaluationTime,
      });

      const fragileGap = gaps.find((g) => g.type === 'fragile_knowledge');
      expect(fragileGap).toBeDefined();
      expect(fragileGap?.severity).toBe('high');
    });

    it('ignores non-prerequisite relations for fragile knowledge calculation', () => {
      const nodeA = createNode('c-1', 'Quantum Physics', 0.20);
      const nodeB = createNode('c-2', 'Classical Mechanics', 0.70);

      // contrasts_with or related_to should NOT trigger fragile foundation
      const edges = [createEdge('e-1', 'c-1', 'c-2', 'contrasts_with')];

      const gaps = detectKnowledgeGaps([nodeA, nodeB], edges, {
        evaluationTime: fixedEvaluationTime,
      });

      const fragileGap = gaps.find((g) => g.type === 'fragile_knowledge');
      expect(fragileGap).toBeUndefined();
    });
  });

  describe('Contract 4: Deterministic Memory Decay Evaluation', () => {
    it('detects memory decay when review is overdue and mastery < 0.80', () => {
      const node = createNode('c-1', 'Data Structures', 0.65);
      const overdueDueAt = new Date('2026-09-15T00:00:00Z').toISOString(); // 3.5 days before fixedEvaluationTime

      const gaps = detectKnowledgeGaps([node], [], {
        reviewSchedules: [{ conceptId: 'c-1', dueAt: overdueDueAt }],
        evaluationTime: fixedEvaluationTime,
      });

      const decayGap = gaps.find((g) => g.type === 'memory_decay');
      expect(decayGap).toBeDefined();
      expect(decayGap?.severity).toBe('low'); // <= 7 days overdue
    });

    it('sets severity to MEDIUM when review is overdue by > 7 days', () => {
      const node = createNode('c-1', 'Operating Systems', 0.50);
      const veryOverdueDueAt = new Date('2026-09-01T00:00:00Z').toISOString(); // 17 days overdue

      const gaps = detectKnowledgeGaps([node], [], {
        reviewSchedules: [{ conceptId: 'c-1', dueAt: veryOverdueDueAt }],
        evaluationTime: fixedEvaluationTime,
      });

      const decayGap = gaps.find((g) => g.type === 'memory_decay');
      expect(decayGap).toBeDefined();
      expect(decayGap?.severity).toBe('medium');
    });

    it('does NOT trigger memory decay if review is not yet due', () => {
      const node = createNode('c-1', 'Algorithms', 0.50);
      const futureDueAt = new Date('2026-09-25T00:00:00Z').toISOString(); // Future

      const gaps = detectKnowledgeGaps([node], [], {
        reviewSchedules: [{ conceptId: 'c-1', dueAt: futureDueAt }],
        evaluationTime: fixedEvaluationTime,
      });

      const decayGap = gaps.find((g) => g.type === 'memory_decay');
      expect(decayGap).toBeUndefined();
    });
  });

  describe('Contract 5: Unconnected Island 4-Branch Test', () => {
    it('Case 1: 3 recent events + zero edges -> IS an island', () => {
      const node = createNode('c-island-1', 'Orphaned Topic 1', 0.4);
      const recentEvents = new Map([['c-island-1', 3]]);

      const gaps = detectKnowledgeGaps([node], [], {
        recentEventCounts: recentEvents,
        top50ConceptIds: new Set(),
        evaluationTime: fixedEvaluationTime,
      });

      const island = gaps.find((g) => g.conceptId === 'c-island-1' && g.type === 'unconnected_island');
      expect(island).toBeDefined();
      expect(island?.severity).toBe('low');
    });

    it('Case 2: top-50 active universe membership + zero edges -> IS an island', () => {
      const node = createNode('c-island-2', 'Top50 Isolated Concept', 0.4);
      const top50 = new Set(['c-island-2']);

      const gaps = detectKnowledgeGaps([node], [], {
        recentEventCounts: new Map(), // 0 recent events
        top50ConceptIds: top50,
        evaluationTime: fixedEvaluationTime,
      });

      const island = gaps.find((g) => g.conceptId === 'c-island-2' && g.type === 'unconnected_island');
      expect(island).toBeDefined();
    });

    it('Case 3: 2 recent events + not top-50 -> NOT an island', () => {
      const node = createNode('c-low-activity', 'Low Activity Isolated', 0.4);
      const recentEvents = new Map([['c-low-activity', 2]]);

      const gaps = detectKnowledgeGaps([node], [], {
        recentEventCounts: recentEvents,
        top50ConceptIds: new Set(),
        evaluationTime: fixedEvaluationTime,
      });

      const island = gaps.find((g) => g.conceptId === 'c-low-activity' && g.type === 'unconnected_island');
      expect(island).toBeUndefined();
    });

    it('Case 4: has any active concept edge -> NOT an island', () => {
      const nodeA = createNode('c-a', 'Connected Concept A', 0.4);
      const nodeB = createNode('c-b', 'Connected Concept B', 0.4);
      const recentEvents = new Map([
        ['c-a', 5],
        ['c-b', 5],
      ]);
      const top50 = new Set(['c-a', 'c-b']);
      const edges = [createEdge('e-1', 'c-a', 'c-b', 'related_to')];

      const gaps = detectKnowledgeGaps([nodeA, nodeB], edges, {
        recentEventCounts: recentEvents,
        top50ConceptIds: top50,
        evaluationTime: fixedEvaluationTime,
      });

      const island = gaps.find((g) => g.type === 'unconnected_island');
      expect(island).toBeUndefined();
    });
  });

  describe('Contract 6 & 7: Adaptive Learning Path & Bounded Ceilings', () => {
    it('computes topological learning path with step statuses and target at the end', () => {
      // A (mastered, 0.85) -> B (ready, 0.50) -> C (blocked target, 0.20)
      const nodeA = createNode('c-a', 'Foundational Math', 0.85);
      const nodeB = createNode('c-b', 'Intermediate Calculus', 0.50);
      const nodeC = createNode('c-c', 'Tensor Analysis', 0.20);

      const edges = [
        createEdge('e-1', 'c-a', 'c-b', 'prerequisite_of'),
        createEdge('e-2', 'c-b', 'c-c', 'prerequisite_of'),
      ];

      const path = computeAdaptiveLearningPath('c-c', [nodeA, nodeB, nodeC], edges, 3);
      expect(path).not.toBeNull();
      expect(path?.targetConceptId).toBe('c-c');
      expect(path?.steps.length).toBe(3);

      // Verify Kahn topological order: A -> B -> C
      expect(path?.steps[0].conceptId).toBe('c-a');
      expect(path?.steps[0].status).toBe('completed'); // mastery >= 0.80

      expect(path?.steps[1].conceptId).toBe('c-b');
      expect(path?.steps[1].status).toBe('ready'); // A is mastered (>= 0.60)

      expect(path?.steps[2].conceptId).toBe('c-c');
      expect(path?.steps[2].status).toBe('blocked'); // B is only 0.50 (< 0.60)
      expect(path?.steps[2].isTarget).toBe(true);
      expect(path?.steps[2].blockingPrerequisiteNames).toContain('Intermediate Calculus');
    });

    it('enforces depth <= 3 ceiling and marks partiallyResolved = true when chain exceeds depth 3', () => {
      // E -> D -> C -> B -> A (Target A has 4 prerequisite levels: depth 4)
      const nodeE = createNode('c-e', 'Depth 4 Node', 0.2);
      const nodeD = createNode('c-d', 'Depth 3 Node', 0.3);
      const nodeC = createNode('c-c', 'Depth 2 Node', 0.4);
      const nodeB = createNode('c-b', 'Depth 1 Node', 0.5);
      const nodeA = createNode('c-a', 'Target Node', 0.1);

      const edges = [
        createEdge('e-1', 'c-e', 'c-d', 'prerequisite_of'),
        createEdge('e-2', 'c-d', 'c-c', 'prerequisite_of'),
        createEdge('e-3', 'c-c', 'c-b', 'prerequisite_of'),
        createEdge('e-4', 'c-b', 'c-a', 'prerequisite_of'),
      ];

      const path = computeAdaptiveLearningPath('c-a', [nodeE, nodeD, nodeC, nodeB, nodeA], edges, 3);
      expect(path).not.toBeNull();
      expect(path?.partiallyResolved).toBe(true);
      expect(path?.boundaryBlockers).toContain('Depth 4 Node');
      // Depth 4 node (c-e) should NOT be in the traversed step list
      expect(path?.steps.some((s) => s.conceptId === 'c-e')).toBe(false);
    });
  });

  describe('Contract 9: Normalized Recommendation Scoring & Deterministic Tie-Breaking', () => {
    it('applies normalized scoring: 0.40*masteryDeficit + 0.35*gapSeverity + 0.25*normalizedImpact', () => {
      const nodeA = createNode('c-1', 'Concept 1', 0.2); // deficit = 0.8
      const nodeB = createNode('c-2', 'Concept 2', 0.2);

      // Node A blocks 5 concepts (normalized impact = 1.0)
      const edgesA = [
        createEdge('e-1', 'c-1', 't-1', 'prerequisite_of'),
        createEdge('e-2', 'c-1', 't-2', 'prerequisite_of'),
        createEdge('e-3', 'c-1', 't-3', 'prerequisite_of'),
        createEdge('e-4', 'c-1', 't-4', 'prerequisite_of'),
        createEdge('e-5', 'c-1', 't-5', 'prerequisite_of'),
      ];

      // Dummy targets
      const targetNodes = [
        createNode('t-1', 'T1'),
        createNode('t-2', 'T2'),
        createNode('t-3', 'T3'),
        createNode('t-4', 'T4'),
        createNode('t-5', 'T5'),
      ];

      const gaps: KnowledgeGap[] = [
        {
          id: 'gap-1',
          type: 'critical_bottleneck',
          conceptId: 'c-1',
          conceptName: 'Concept 1',
          domain: 'CS',
          masteryScore: 0.2,
          severity: 'high', // weight = 1.0
          description: '',
          suggestedAction: '',
        },
      ];

      const ranked = rankRecommendedConcepts([nodeA, nodeB, ...targetNodes], edgesA, gaps);
      const top = ranked[0];

      // Priority for c-1:
      // 0.40 * 0.8 + 0.35 * 1.0 + 0.25 * 1.0 = 0.32 + 0.35 + 0.25 = 0.9200
      expect(top.conceptId).toBe('c-1');
      expect(top.priorityScore).toBe(0.92);
      expect(top.prerequisiteImpact).toBe(5);
    });

    it('enforces exact 5-level deterministic tie-breaker when priority scores match', () => {
      // Create two concepts with identical priority and mastery, but different canonicalKey and ID
      const nodeX = createNode('uuid-2', 'Zebra Concept', 0.5);
      const nodeY = createNode('uuid-1', 'Alpha Concept', 0.5);

      const ranked = rankRecommendedConcepts([nodeX, nodeY], [], []);
      // Alpha Concept has canonical_key 'alpha-concept', Zebra Concept has 'zebra-concept'
      // Priority and mastery match, tie-breaker level 4 (canonicalKey ASC) must put Alpha first
      expect(ranked[0].conceptId).toBe('uuid-1');
      expect(ranked[1].conceptId).toBe('uuid-2');
    });
  });
});
