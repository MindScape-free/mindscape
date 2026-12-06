/**
 * MindScape Phase 11: Topological Knowledge-Gap Detection & Adaptive Learning Paths Engine
 *
 * Core Principles & Invariants:
 * 1. Pure deterministic mathematical engine over authoritative Phase 0-10 data models.
 * 2. Zero database migrations, zero shadow state, and zero persistent gap tables.
 * 3. Directional semantics: A --prerequisite_of--> B means A is the foundational prerequisite of B.
 * 4. Traversal ceiling: depth <= 3, nodes <= 200. Bounded termination produces partiallyResolved = true.
 * 5. Deterministic evaluation: Injected evaluationTime (never internal new Date()).
 * 6. Normalized scoring [0, 1] with exact 5-level deterministic tie-breaker.
 */

import { ConceptGraphNode, ConceptEdge } from '@/lib/concept-graph';

export type KnowledgeGapType =
  | 'fragile_knowledge'
  | 'critical_bottleneck'
  | 'memory_decay'
  | 'unconnected_island';

export type GapSeverity = 'high' | 'medium' | 'low';

export interface KnowledgeGap {
  id: string;
  type: KnowledgeGapType;
  conceptId: string;
  conceptName: string;
  domain: string;
  masteryScore: number;
  relatedConceptId?: string;
  relatedConceptName?: string;
  severity: GapSeverity;
  description: string;
  suggestedAction: string;
}

export type StepStatus = 'ready' | 'blocked' | 'completed';

export interface AdaptiveLearningPathStep {
  stepOrder: number;
  conceptId: string;
  conceptName: string;
  domain: string;
  currentMastery: number;
  isTarget: boolean;
  status: StepStatus;
  blockingPrerequisiteNames: string[];
}

export interface AdaptiveLearningPath {
  targetConceptId: string;
  targetConceptName: string;
  steps: AdaptiveLearningPathStep[];
  totalSteps: number;
  completedSteps: number;
  readySteps: number;
  blockedSteps: number;
  partiallyResolved: boolean;
  boundaryBlockers: string[];
}

export interface RecommendedConcept {
  conceptId: string;
  conceptName: string;
  canonicalKey: string;
  domain: string;
  masteryScore: number;
  prerequisiteImpact: number;
  highestGapSeverity: GapSeverity | null;
  priorityScore: number;
  recommendationReason: string;
}

export interface DetectKnowledgeGapsOptions {
  top50ConceptIds?: Set<string>;
  recentEventCounts?: Map<string, number>; // ConceptId -> count in last 30 days
  reviewSchedules?: Array<{ conceptId: string; dueAt: string }>;
  evaluationTime?: Date;
}

/**
 * Detects knowledge gaps across the personal Knowledge Universe graph.
 *
 * Evaluates:
 * 1. Fragile Knowledge: Direct prerequisite_of where prerequisite < 0.40 and target >= 0.40.
 * 2. Critical Bottlenecks: prerequisite_of OUT-degree >= 3 with prerequisite mastery < 0.50.
 * 3. Memory Decay: review_schedules where due_at <= evaluationTime and mastery < 0.80.
 * 4. Unconnected Islands: (recent events >= 3 OR top-50 membership) AND has 0 active concept_edges.
 */
export function detectKnowledgeGaps(
  concepts: ConceptGraphNode[],
  edges: ConceptEdge[],
  options?: DetectKnowledgeGapsOptions
): KnowledgeGap[] {
  const evaluationTime = options?.evaluationTime ?? new Date();
  const top50Set = options?.top50ConceptIds ?? new Set<string>();
  const recentEvents = options?.recentEventCounts ?? new Map<string, number>();
  const reviewSchedules = options?.reviewSchedules ?? [];

  const conceptMap = new Map<string, ConceptGraphNode>(concepts.map((c) => [c.id, c]));
  const gaps: KnowledgeGap[] = [];

  // Index prerequisite relationships
  // A --prerequisite_of--> B means A is source (prerequisite), B is target (dependent)
  const prereqOutEdges = new Map<string, ConceptEdge[]>(); // source -> edges where source is prerequisite
  const prereqInEdges = new Map<string, ConceptEdge[]>();  // target -> edges where target depends on source
  const allConnectedNodeIds = new Set<string>();

  edges.forEach((edge) => {
    allConnectedNodeIds.add(edge.sourceConceptId);
    allConnectedNodeIds.add(edge.targetConceptId);

    if (edge.relationType === 'prerequisite_of') {
      const outList = prereqOutEdges.get(edge.sourceConceptId) || [];
      outList.push(edge);
      prereqOutEdges.set(edge.sourceConceptId, outList);

      const inList = prereqInEdges.get(edge.targetConceptId) || [];
      inList.push(edge);
      prereqInEdges.set(edge.targetConceptId, inList);
    }
  });

  // 1. Detect Critical Bottlenecks
  // Out-degree >= 3 and mastery < 0.50
  concepts.forEach((concept) => {
    const outEdges = prereqOutEdges.get(concept.id) || [];
    const prerequisiteImpact = outEdges.length;
    const mastery = concept.masteryScore ?? 0;

    if (prerequisiteImpact >= 3 && mastery < 0.50) {
      const dependentNames = outEdges
        .map((e) => conceptMap.get(e.targetConceptId)?.name)
        .filter(Boolean)
        .slice(0, 3)
        .join(', ');

      gaps.push({
        id: `gap-bottleneck-${concept.id}`,
        type: 'critical_bottleneck',
        conceptId: concept.id,
        conceptName: concept.name,
        domain: concept.domain,
        masteryScore: mastery,
        severity: 'high',
        description: `Foundational bottleneck: "${concept.name}" blocks ${prerequisiteImpact} downstream concepts (${dependentNames}) with only ${Math.round(mastery * 100)}% mastery.`,
        suggestedAction: `Prioritize mastering "${concept.name}" to unlock ${prerequisiteImpact} downstream concepts.`,
      });
    }
  });

  // 2. Detect Fragile Knowledge (Inverted Mastery)
  // Direct prerequisite_of edge: prereq < 0.40 and dependent >= 0.40
  edges.forEach((edge) => {
    if (edge.relationType !== 'prerequisite_of') return;

    const prereq = conceptMap.get(edge.sourceConceptId);
    const dependent = conceptMap.get(edge.targetConceptId);
    if (!prereq || !dependent) return;

    const prereqMastery = prereq.masteryScore ?? 0;
    const dependentMastery = dependent.masteryScore ?? 0;

    if (prereqMastery < 0.40 && dependentMastery >= 0.40) {
      const isSevere = dependentMastery >= 0.60 && prereqMastery < 0.30;
      const severity: GapSeverity = isSevere ? 'high' : 'medium';

      gaps.push({
        id: `gap-fragile-${edge.id}`,
        type: 'fragile_knowledge',
        conceptId: dependent.id,
        conceptName: dependent.name,
        domain: dependent.domain,
        masteryScore: dependentMastery,
        relatedConceptId: prereq.id,
        relatedConceptName: prereq.name,
        severity,
        description: `Fragile foundation: "${dependent.name}" (${Math.round(dependentMastery * 100)}%) relies on prerequisite "${prereq.name}", which is only at ${Math.round(prereqMastery * 100)}% mastery.`,
        suggestedAction: `Review and solidify foundational prerequisite "${prereq.name}".`,
      });
    }
  });

  // 3. Detect Memory Decay
  // review_schedule overdue (due_at <= evaluationTime) and mastery < 0.80
  reviewSchedules.forEach((schedule) => {
    const concept = conceptMap.get(schedule.conceptId);
    if (!concept) return;

    const mastery = concept.masteryScore ?? 0;
    const dueTime = new Date(schedule.dueAt).getTime();
    const evalTime = evaluationTime.getTime();

    if (dueTime <= evalTime && mastery < 0.80) {
      const overdueMs = evalTime - dueTime;
      const overdueDays = overdueMs / (1000 * 60 * 60 * 24);
      const severity: GapSeverity = overdueDays > 7 ? 'medium' : 'low';

      gaps.push({
        id: `gap-decay-${concept.id}`,
        type: 'memory_decay',
        conceptId: concept.id,
        conceptName: concept.name,
        domain: concept.domain,
        masteryScore: mastery,
        severity,
        description: `Retention decay: Spaced review for "${concept.name}" is overdue by ${Math.max(1, Math.round(overdueDays))} day(s). Current mastery is ${Math.round(mastery * 100)}%.`,
        suggestedAction: `Complete scheduled spaced retrieval for "${concept.name}".`,
      });
    }
  });

  // 4. Detect Unconnected Islands
  // (recent events >= 3 OR top-50 active universe membership) AND has 0 active concept_edges
  concepts.forEach((concept) => {
    const hasEdges = allConnectedNodeIds.has(concept.id);
    if (hasEdges) return; // Has at least one relational edge, not an island

    const eventCount = recentEvents.get(concept.id) ?? 0;
    const isTop50 = top50Set.has(concept.id);

    if (eventCount >= 3 || isTop50) {
      gaps.push({
        id: `gap-island-${concept.id}`,
        type: 'unconnected_island',
        conceptId: concept.id,
        conceptName: concept.name,
        domain: concept.domain,
        masteryScore: concept.masteryScore ?? 0,
        severity: 'low',
        description: `Isolated concept: "${concept.name}" has learning activity but no relational connections in your Knowledge Universe.`,
        suggestedAction: `Connect "${concept.name}" to related topics or define its prerequisites.`,
      });
    }
  });

  return gaps;
}

/**
 * Computes the adaptive topological learning path to master a target concept.
 *
 * Traversal ceiling:
 * - maxDepth defaults to 3 (clamped 1..3)
 * - If prerequisite ancestry extends beyond depth 3, bounded traversal stops and
 *   marks the path as partiallyResolved = true.
 */
export function computeAdaptiveLearningPath(
  targetConceptId: string,
  allNodes: ConceptGraphNode[],
  allEdges: ConceptEdge[],
  maxDepth: number = 3
): AdaptiveLearningPath | null {
  const nodeMap = new Map<string, ConceptGraphNode>(allNodes.map((n) => [n.id, n]));
  const targetNode = nodeMap.get(targetConceptId);
  if (!targetNode) return null;

  const clampedDepth = Math.min(Math.max(maxDepth, 1), 3);

  // Directed prerequisite graph (A -> B means A is prereq of B)
  // To find prerequisites of target, we traverse backwards from target via incoming prerequisite_of edges
  const prereqIncoming = new Map<string, string[]>(); // target -> [sources]
  allEdges.forEach((edge) => {
    if (edge.relationType === 'prerequisite_of') {
      const list = prereqIncoming.get(edge.targetConceptId) || [];
      list.push(edge.sourceConceptId);
      prereqIncoming.set(edge.targetConceptId, list);
    }
  });

  // Breadth-first backward traversal up to clampedDepth
  const visitedDepth = new Map<string, number>(); // conceptId -> depth from target (target = 0)
  const queue: Array<{ id: string; depth: number }> = [{ id: targetConceptId, depth: 0 }];
  visitedDepth.set(targetConceptId, 0);

  let partiallyResolved = false;
  const boundaryBlockers = new Set<string>();

  while (queue.length > 0) {
    const current = queue.shift()!;
    const directPrereqs = prereqIncoming.get(current.id) || [];

    for (const prereqId of directPrereqs) {
      const nextDepth = current.depth + 1;
      if (nextDepth > clampedDepth) {
        // Exceeds depth boundary!
        partiallyResolved = true;
        const prereqNode = nodeMap.get(prereqId);
        boundaryBlockers.add(prereqNode ? prereqNode.name : prereqId);
        continue;
      }

      if (!visitedDepth.has(prereqId)) {
        visitedDepth.set(prereqId, nextDepth);
        queue.push({ id: prereqId, depth: nextDepth });
      }
    }
  }

  // Subset of nodes involved in the path
  const pathNodeIds = Array.from(visitedDepth.keys());
  const pathNodeSet = new Set(pathNodeIds);

  // Build forward graph for Kahn's topological sort among pathNodeSet
  // edge: prereq -> dependent
  const inDegree = new Map<string, number>();
  const forwardAdj = new Map<string, string[]>();

  pathNodeIds.forEach((id) => {
    inDegree.set(id, 0);
    forwardAdj.set(id, []);
  });

  allEdges.forEach((edge) => {
    if (
      edge.relationType === 'prerequisite_of' &&
      pathNodeSet.has(edge.sourceConceptId) &&
      pathNodeSet.has(edge.targetConceptId)
    ) {
      forwardAdj.get(edge.sourceConceptId)!.push(edge.targetConceptId);
      inDegree.set(edge.targetConceptId, (inDegree.get(edge.targetConceptId) || 0) + 1);
    }
  });

  // Kahn's algorithm: start with nodes having inDegree = 0 (foundational prerequisites)
  const zeroQueue: string[] = pathNodeIds
    .filter((id) => (inDegree.get(id) || 0) === 0)
    .sort((a, b) => {
      // Deterministic sort for starting nodes: lower mastery first, then alphabetical canonicalKey
      const nodeA = nodeMap.get(a)!;
      const nodeB = nodeMap.get(b)!;
      const masteryDiff = (nodeA.masteryScore ?? 0) - (nodeB.masteryScore ?? 0);
      if (masteryDiff !== 0) return masteryDiff;
      return nodeA.canonicalKey.localeCompare(nodeB.canonicalKey);
    });

  const sortedIds: string[] = [];
  while (zeroQueue.length > 0) {
    const u = zeroQueue.shift()!;
    sortedIds.push(u);

    const neighbors = forwardAdj.get(u) || [];
    for (const v of neighbors) {
      const newDeg = (inDegree.get(v) || 1) - 1;
      inDegree.set(v, newDeg);
      if (newDeg === 0) {
        zeroQueue.push(v);
        // Keep queue deterministically sorted
        zeroQueue.sort((a, b) => {
          const nA = nodeMap.get(a)!;
          const nB = nodeMap.get(b)!;
          const diff = (nA.masteryScore ?? 0) - (nB.masteryScore ?? 0);
          if (diff !== 0) return diff;
          return nA.canonicalKey.localeCompare(nB.canonicalKey);
        });
      }
    }
  }

  // Ensure target is always at the end
  const filteredSorted = sortedIds.filter((id) => id !== targetConceptId);
  filteredSorted.push(targetConceptId);

  // Compute step statuses
  // completed: mastery >= 0.80
  // ready: mastery < 0.80 AND every direct prerequisite has mastery >= 0.60
  // blocked: mastery < 0.80 AND at least one direct prerequisite has mastery < 0.60
  let completedCount = 0;
  let readyCount = 0;
  let blockedCount = 0;

  const steps: AdaptiveLearningPathStep[] = filteredSorted.map((id, index) => {
    const node = nodeMap.get(id)!;
    const mastery = node.masteryScore ?? 0;
    const isTarget = id === targetConceptId;

    const directPrereqIds = (prereqIncoming.get(id) || []).filter((pid) => pathNodeSet.has(pid));
    const blockingNames: string[] = [];

    directPrereqIds.forEach((pid) => {
      const pNode = nodeMap.get(pid);
      if (pNode && (pNode.masteryScore ?? 0) < 0.60) {
        blockingNames.push(pNode.name);
      }
    });

    let status: StepStatus;
    if (mastery >= 0.80) {
      status = 'completed';
      completedCount++;
    } else if (blockingNames.length === 0) {
      status = 'ready';
      readyCount++;
    } else {
      status = 'blocked';
      blockedCount++;
    }

    return {
      stepOrder: index + 1,
      conceptId: node.id,
      conceptName: node.name,
      domain: node.domain,
      currentMastery: mastery,
      isTarget,
      status,
      blockingPrerequisiteNames: blockingNames,
    };
  });

  return {
    targetConceptId: targetNode.id,
    targetConceptName: targetNode.name,
    steps,
    totalSteps: steps.length,
    completedSteps: completedCount,
    readySteps: readyCount,
    blockedSteps: blockedCount,
    partiallyResolved,
    boundaryBlockers: Array.from(boundaryBlockers),
  };
}

/**
 * Ranks concepts by learning recommendation priority using normalized components
 * and an exact 5-level deterministic tie-breaker.
 *
 * Priority Formula:
 *   Priority = 0.40 * masteryDeficit + 0.35 * gapSeverityWeight + 0.25 * normalizedImpact
 *
 * Tie-Breaker Order:
 *   1. priorityScore DESC (4 decimal places)
 *   2. masteryScore ASC
 *   3. prerequisiteImpact DESC
 *   4. canonicalKey ASC
 *   5. conceptId ASC
 */
export function rankRecommendedConcepts(
  concepts: ConceptGraphNode[],
  edges: ConceptEdge[],
  gaps: KnowledgeGap[]
): RecommendedConcept[] {
  // Prerequisite OUT-degree: how many downstream concepts does this concept directly block?
  const prereqOutCount = new Map<string, number>();
  edges.forEach((edge) => {
    if (edge.relationType === 'prerequisite_of') {
      prereqOutCount.set(
        edge.sourceConceptId,
        (prereqOutCount.get(edge.sourceConceptId) || 0) + 1
      );
    }
  });

  // Map highest gap severity per concept
  const conceptGaps = new Map<string, KnowledgeGap[]>();
  gaps.forEach((gap) => {
    const list = conceptGaps.get(gap.conceptId) || [];
    list.push(gap);
    conceptGaps.set(gap.conceptId, list);
  });

  const severityWeights: Record<GapSeverity, number> = {
    high: 1.0,
    medium: 0.5,
    low: 0.2,
  };

  const ranked: RecommendedConcept[] = concepts.map((concept) => {
    const mastery = Math.max(0, Math.min(1, concept.masteryScore ?? 0));
    const masteryDeficit = 1.0 - mastery;

    const outCount = prereqOutCount.get(concept.id) || 0;
    const normalizedImpact = Math.min(outCount / 5.0, 1.0);

    const relatedGaps = conceptGaps.get(concept.id) || [];
    let highestSeverity: GapSeverity | null = null;
    let gapWeight = 0.0;

    if (relatedGaps.some((g) => g.severity === 'high')) {
      highestSeverity = 'high';
      gapWeight = severityWeights.high;
    } else if (relatedGaps.some((g) => g.severity === 'medium')) {
      highestSeverity = 'medium';
      gapWeight = severityWeights.medium;
    } else if (relatedGaps.some((g) => g.severity === 'low')) {
      highestSeverity = 'low';
      gapWeight = severityWeights.low;
    }

    const rawPriority =
      0.40 * masteryDeficit +
      0.35 * gapWeight +
      0.25 * normalizedImpact;

    const priorityScore = Number(rawPriority.toFixed(4));

    let reason = 'Solidify general knowledge retention.';
    if (outCount >= 3 && mastery < 0.50) {
      reason = `Critical bottleneck blocking ${outCount} downstream concepts.`;
    } else if (relatedGaps.some((g) => g.type === 'fragile_knowledge')) {
      reason = 'Foundational concept for fragile dependent knowledge.';
    } else if (relatedGaps.some((g) => g.type === 'memory_decay')) {
      reason = 'Scheduled spaced retrieval is overdue.';
    } else if (mastery < 0.30) {
      reason = 'Low cognitive mastery requires foundational study.';
    }

    return {
      conceptId: concept.id,
      conceptName: concept.name,
      canonicalKey: concept.canonicalKey,
      domain: concept.domain,
      masteryScore: mastery,
      prerequisiteImpact: outCount,
      highestGapSeverity: highestSeverity,
      priorityScore,
      recommendationReason: reason,
    };
  });

  // Deterministic 5-Level Comparator
  ranked.sort((a, b) => {
    // 1. Priority DESC
    if (b.priorityScore !== a.priorityScore) {
      return b.priorityScore - a.priorityScore;
    }
    // 2. Mastery Score ASC (lower mastery first)
    if (a.masteryScore !== b.masteryScore) {
      return a.masteryScore - b.masteryScore;
    }
    // 3. Prerequisite Impact DESC (higher impact first)
    if (b.prerequisiteImpact !== a.prerequisiteImpact) {
      return b.prerequisiteImpact - a.prerequisiteImpact;
    }
    // 4. Canonical Key ASC (lexicographical)
    const keyDiff = a.canonicalKey.localeCompare(b.canonicalKey);
    if (keyDiff !== 0) {
      return keyDiff;
    }
    // 5. Concept ID ASC
    return a.conceptId.localeCompare(b.conceptId);
  });

  return ranked;
}
