/**
 * MindScape Phase 16: Goal-Driven Mastery Trajectory & Exam Readiness Engine
 *
 * Core Principles & Invariants:
 * 1. Pure deterministic mathematical engine over authoritative Phase 0-15 data models.
 * 2. Zero database migrations, zero persistent state, zero telemetry pollution.
 * 3. Authority boundaries:
 *    - Concepts: Phase 3
 *    - Mastery & Decay: Phase 6 (DEFAULT_LAMBDA = 0.023105)
 *    - Review Schedules: Phase 7
 *    - Prerequisite DAG: Phase 9 (concept_edges)
 *    - Diagnostic Gaps: Phase 11 (KnowledgeGap)
 *    - Session Orchestration: Phase 14 (StudySessionModal)
 *    - Historical Acquisition Throughput: Phase 15 (conceptsCreatedInWindow)
 * 4. Boundedness:
 *    - Concept traversal: depth <= 4, nodes <= 100
 *    - Domain traversal: nodes <= 200
 *    - Planning horizon: 0 <= deltaDays <= 365
 *    - Frontier concepts: <= DEFAULT_MAX_NEW_CONCEPTS_PER_DAY (5)
 *    - Total prescription: <= MAX_PRESCRIPTION_SIZE (20)
 * 5. Deterministic weighting: w_i = 1.0 + 0.5 / (1 + distanceFromTarget_i)
 * 6. Prerequisite gating: ReadinessScore = clamp(min(baseScore, prerequisiteFloor + 25.0))
 * 7. Defensive cycle detection: graphIntegrity = 'cycle_detected' with node flagging.
 */

import { DEFAULT_LAMBDA } from '@/lib/mastery-engine';
import { KnowledgeGap } from '@/lib/learning-paths';

// ==========================================
// CONSTANTS & CONFIGURATION
// ==========================================

export const DEFAULT_MAX_NEW_CONCEPTS_PER_DAY = 5;
export const MAX_DOMAIN_CONCEPTS = 200;
export const MAX_CONCEPT_PREREQ_DEPTH = 4;
export const MAX_CONCEPT_PREREQ_NODES = 100;
export const MAX_PLANNING_HORIZON_DAYS = 365;
export const MAX_PRESCRIPTION_SIZE = 20;
export const PREREQUISITE_ALLOWANCE = 25.0; // Point allowance above minimum prerequisite retention

// ==========================================
// TYPE DEFINITIONS
// ==========================================

export type GoalScope = 'concept' | 'domain';

export type PacingStatus =
  | 'ahead'
  | 'on_track'
  | 'at_risk'
  | 'infeasible'
  | 'insufficient_history';

export type GraphIntegrity = 'valid' | 'cycle_detected';

export type PrescribedConceptCategory = 'due_review' | 'active_gap' | 'unblocked_frontier';

export interface PrescribedConcept {
  conceptId: string;
  conceptName: string;
  category: PrescribedConceptCategory;
  domain: string;
  masteryScore: number;
}

export interface TrajectoryNode {
  conceptId: string;
  conceptName: string;
  domain: string;
  distanceFromTarget: number;
  isCrossDomain: boolean;
  isPrerequisite: boolean;
  currentMastery: number;
  projectedRetention: number; // 0.0 to 1.0
  isUnblocked: boolean;
  inCycle?: boolean;
}

export interface GoalTrajectoryCalculationParams {
  scope: GoalScope;
  targetConceptId?: string;
  targetDomain?: string;
  asOf: Date;
  targetDate: Date;
  concepts: Array<{
    id: string;
    name: string;
    domain: string;
    created_at: string;
  }>;
  edges: Array<{
    from_concept_id: string;
    to_concept_id: string;
    relationship_type: string;
  }>;
  masteryRecords: Array<{
    concept_id: string;
    mastery_score: number;
    attempts_count: number;
    last_attempt_at: string | null;
  }>;
  reviewSchedules: Array<{
    concept_id: string;
    due_at: string;
    box_level: number;
  }>;
  activeGaps: KnowledgeGap[];
  historicalThroughput: number; // Concepts created in last 30d / 30 from Phase 15
  maxNewConceptsPerDay?: number;
}

export interface GoalTrajectoryPayload {
  targetName: string;
  goalScope: GoalScope;
  asOf: string;
  targetDate: string;
  daysRemaining: number;
  goalReadinessScore: number; // 0 to 100
  baseReadinessScore: number; // 0 to 100
  prerequisiteFloor: number;  // 0 to 100
  pacingStatus: PacingStatus;
  requiredVelocity: number;   // Concepts per day
  historicalVelocity: number; // Concepts per day
  unmasteredCount: number;
  totalConceptsInGoal: number;
  topologicalNodes: TrajectoryNode[];
  graphIntegrity: GraphIntegrity;
  partiallyResolved: boolean;
  boundaryBlockers: string[];
  dailyPrescription: PrescribedConcept[];
}

// ==========================================
// MATHEMATICAL & CALCULATION HELPERS
// ==========================================

/**
 * Calculates deterministic concept weight.
 * w_i = 1.0 + 0.5 / (1 + distanceFromTarget)
 * Distance 0 (target) -> 1.50
 * Distance 1 -> 1.25
 * Distance 2 -> 1.167
 * Distance 3 -> 1.125
 */
export function calculateConceptWeight(distanceFromTarget: number): number {
  const safeDistance = Math.max(0, distanceFromTarget);
  return 1.0 + 0.5 / (1.0 + safeDistance);
}

/**
 * Calculates projected retention probability at target date using Phase 6 decay.
 * R(t) = (M / 100) * exp(-lambda * deltaDays)
 * Unrated concepts (0 attempts) return 0.0.
 */
export function calculateConceptRetentionDecay(
  masteryScore: number,
  attemptsCount: number,
  lastReviewAt: string | null,
  createdAt: string,
  targetDate: Date,
  asOf: Date,
  lambda: number = DEFAULT_LAMBDA
): number {
  if (attemptsCount === 0) {
    return 0.0;
  }

  const baselineDateStr = lastReviewAt || createdAt;
  const baselineDate = new Date(baselineDateStr);
  const baselineTime = isNaN(baselineDate.getTime()) ? asOf.getTime() : baselineDate.getTime();

  // Elapsed days from baseline to target date
  const elapsedMs = Math.max(0, targetDate.getTime() - baselineTime);
  const elapsedDays = elapsedMs / (1000 * 60 * 60 * 24);

  const normalizedMastery = Math.min(100, Math.max(0, masteryScore)) / 100.0;
  const decayFactor = Math.exp(-lambda * elapsedDays);

  return Math.max(0.0, Math.min(1.0, normalizedMastery * decayFactor));
}

/**
 * Evaluates cognitive pacing deterministically based on unmastered concepts,
 * required velocity, and historical acquisition throughput.
 */
export function evaluatePacing(
  unmasteredCount: number,
  vRequired: number,
  vHist: number
): PacingStatus {
  if (unmasteredCount === 0) return 'ahead';
  if (vHist <= 0) return 'insufficient_history';
  if (vRequired <= 0.5 * vHist) return 'ahead';
  if (vRequired <= 1.0 * vHist) return 'on_track';
  if (vRequired <= 2.0 * vHist) return 'at_risk';
  return 'infeasible';
}

// ==========================================
// TOPOLOGICAL GRAPH EXTRACTION
// ==========================================

interface SubgraphResult {
  nodes: Map<string, { conceptId: string; distance: number; isCrossDomain: boolean; isPrerequisite: boolean }>;
  edges: Array<{ from: string; to: string }>;
  partiallyResolved: boolean;
  boundaryBlockers: string[];
}

/**
 * Unrolls prerequisite subgraph for a single terminal concept.
 * Reverse BFS along inbound prerequisite_of edges (from -> to means from is prerequisite of to).
 */
export function unrollTargetPrerequisiteSubgraph(
  targetConceptId: string,
  allConceptsMap: Map<string, { id: string; name: string; domain: string; created_at: string }>,
  inboundPrereqEdgesMap: Map<string, string[]>, // to_concept_id -> [from_concept_ids]
  maxDepth: number = MAX_CONCEPT_PREREQ_DEPTH,
  maxNodes: number = MAX_CONCEPT_PREREQ_NODES
): SubgraphResult {
  const targetConcept = allConceptsMap.get(targetConceptId);
  const targetDomain = targetConcept ? targetConcept.domain : '';

  const nodes = new Map<string, { conceptId: string; distance: number; isCrossDomain: boolean; isPrerequisite: boolean }>();
  const edges: Array<{ from: string; to: string }> = [];
  let partiallyResolved = false;
  const boundaryBlockers: string[] = [];

  // BFS Queue: [conceptId, currentDepth]
  const queue: Array<[string, number]> = [[targetConceptId, 0]];
  nodes.set(targetConceptId, {
    conceptId: targetConceptId,
    distance: 0,
    isCrossDomain: false,
    isPrerequisite: false,
  });

  while (queue.length > 0) {
    const [currentId, currentDepth] = queue.shift()!;

    if (currentDepth >= maxDepth) {
      const remainingPrereqs = inboundPrereqEdgesMap.get(currentId) || [];
      if (remainingPrereqs.length > 0) {
        partiallyResolved = true;
        for (const prereqId of remainingPrereqs) {
          const prereqConcept = allConceptsMap.get(prereqId);
          boundaryBlockers.push(prereqConcept ? prereqConcept.name : prereqId);
        }
      }
      continue;
    }

    const prereqIds = inboundPrereqEdgesMap.get(currentId) || [];
    for (const prereqId of prereqIds) {
      if (!allConceptsMap.has(prereqId)) continue;

      edges.push({ from: prereqId, to: currentId });

      if (!nodes.has(prereqId)) {
        if (nodes.size >= maxNodes) {
          partiallyResolved = true;
          const prereqConcept = allConceptsMap.get(prereqId);
          boundaryBlockers.push(prereqConcept ? prereqConcept.name : prereqId);
          continue;
        }

        const prereqConcept = allConceptsMap.get(prereqId)!;
        const isCross = prereqConcept.domain !== targetDomain;

        nodes.set(prereqId, {
          conceptId: prereqId,
          distance: currentDepth + 1,
          isCrossDomain: isCross,
          isPrerequisite: true,
        });

        queue.push([prereqId, currentDepth + 1]);
      } else {
        // Update distance if a shorter path to target is found
        const existing = nodes.get(prereqId)!;
        if (currentDepth + 1 < existing.distance) {
          existing.distance = currentDepth + 1;
        }
      }
    }
  }

  return { nodes, edges, partiallyResolved, boundaryBlockers };
}

/**
 * Unrolls prerequisite subgraph for an entire subject domain.
 */
export function unrollDomainSubgraph(
  targetDomain: string,
  allConceptsMap: Map<string, { id: string; name: string; domain: string; created_at: string }>,
  inboundPrereqEdgesMap: Map<string, string[]>,
  masteryMap: Map<string, number>,
  activeGapsMap: Map<string, number>, // conceptId -> gap count
  maxNodes: number = MAX_DOMAIN_CONCEPTS
): SubgraphResult {
  const nodes = new Map<string, { conceptId: string; distance: number; isCrossDomain: boolean; isPrerequisite: boolean }>();
  const edges: Array<{ from: string; to: string }> = [];
  let partiallyResolved = false;
  const boundaryBlockers: string[] = [];

  // 1. Collect all concepts matching domain
  const domainConcepts: Array<{ id: string; name: string; domain: string; created_at: string }> = [];
  for (const concept of allConceptsMap.values()) {
    if (concept.domain.toLowerCase() === targetDomain.toLowerCase()) {
      domainConcepts.push(concept);
    }
  }

  // Deterministic sort: lowest mastery first, then highest gap count, then alphabetical name
  domainConcepts.sort((a, b) => {
    const mastA = masteryMap.get(a.id) ?? 0;
    const mastB = masteryMap.get(b.id) ?? 0;
    if (mastA !== mastB) return mastA - mastB;

    const gapA = activeGapsMap.get(a.id) ?? 0;
    const gapB = activeGapsMap.get(b.id) ?? 0;
    if (gapA !== gapB) return gapB - gapA;

    return a.name.localeCompare(b.name);
  });

  // Check truncation
  let candidateDomainConcepts = domainConcepts;
  if (candidateDomainConcepts.length > maxNodes) {
    partiallyResolved = true;
    for (let i = maxNodes; i < candidateDomainConcepts.length; i++) {
      boundaryBlockers.push(candidateDomainConcepts[i].name);
    }
    candidateDomainConcepts = candidateDomainConcepts.slice(0, maxNodes);
  }

  for (const c of candidateDomainConcepts) {
    nodes.set(c.id, {
      conceptId: c.id,
      distance: 0,
      isCrossDomain: false,
      isPrerequisite: false,
    });
  }

  // 2. Expand inbound prerequisite ancestors (up to depth 2)
  for (const c of candidateDomainConcepts) {
    const prereqIds = inboundPrereqEdgesMap.get(c.id) || [];
    for (const prereqId of prereqIds) {
      if (!allConceptsMap.has(prereqId)) continue;
      edges.push({ from: prereqId, to: c.id });

      if (!nodes.has(prereqId)) {
        if (nodes.size >= maxNodes) {
          partiallyResolved = true;
          const prereqConcept = allConceptsMap.get(prereqId);
          boundaryBlockers.push(prereqConcept ? prereqConcept.name : prereqId);
          continue;
        }

        const prereqConcept = allConceptsMap.get(prereqId)!;
        const isCross = prereqConcept.domain.toLowerCase() !== targetDomain.toLowerCase();

        nodes.set(prereqId, {
          conceptId: prereqId,
          distance: 1,
          isCrossDomain: isCross,
          isPrerequisite: true,
        });

        // Depth 2 ancestors
        const depth2Prereqs = inboundPrereqEdgesMap.get(prereqId) || [];
        for (const d2Id of depth2Prereqs) {
          if (!allConceptsMap.has(d2Id)) continue;
          edges.push({ from: d2Id, to: prereqId });

          if (!nodes.has(d2Id)) {
            if (nodes.size >= maxNodes) {
              partiallyResolved = true;
              const d2Concept = allConceptsMap.get(d2Id);
              boundaryBlockers.push(d2Concept ? d2Concept.name : d2Id);
              continue;
            }
            const d2Concept = allConceptsMap.get(d2Id)!;
            nodes.set(d2Id, {
              conceptId: d2Id,
              distance: 2,
              isCrossDomain: d2Concept.domain.toLowerCase() !== targetDomain.toLowerCase(),
              isPrerequisite: true,
            });
          }
        }
      }
    }
  }

  return { nodes, edges, partiallyResolved, boundaryBlockers };
}

// ==========================================
// TOPOLOGICAL SORT & CYCLE DETECTION
// ==========================================

export interface TopologicalSortResult {
  sortedConceptIds: string[];
  graphIntegrity: GraphIntegrity;
  cycleNodeIds: Set<string>;
}

/**
 * Deterministic Kahn's algorithm topological sorting.
 * In a prerequisite DAG, from -> to means from MUST precede to.
 * Inbound edges to node X = prerequisites of X.
 * Kahn's starts with nodes with in-degree 0 (no prerequisites in the subgraph).
 */
export function sortTopologically(
  nodeIds: string[],
  edges: Array<{ from: string; to: string }>,
  allConceptsMap: Map<string, { id: string; name: string; domain: string; created_at: string }>,
  masteryMap: Map<string, number>
): TopologicalSortResult {
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>(); // from -> [to]

  for (const id of nodeIds) {
    inDegree.set(id, 0);
    adjacency.set(id, []);
  }

  const validEdges = edges.filter(e => inDegree.has(e.from) && inDegree.has(e.to));

  for (const e of validEdges) {
    inDegree.set(e.to, (inDegree.get(e.to) || 0) + 1);
    adjacency.get(e.from)!.push(e.to);
  }

  // Priority queue for zero-in-degree nodes (deterministic: lowest mastery, then alphabetical name)
  const zeroInDegree: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) {
      zeroInDegree.push(id);
    }
  }

  const sortNodes = (ids: string[]) => {
    ids.sort((a, b) => {
      const mA = masteryMap.get(a) ?? 0;
      const mB = masteryMap.get(b) ?? 0;
      if (mA !== mB) return mA - mB;
      const nameA = allConceptsMap.get(a)?.name || a;
      const nameB = allConceptsMap.get(b)?.name || b;
      return nameA.localeCompare(nameB);
    });
  };

  sortNodes(zeroInDegree);

  const sorted: string[] = [];

  while (zeroInDegree.length > 0) {
    const current = zeroInDegree.shift()!;
    sorted.push(current);

    const neighbors = adjacency.get(current) || [];
    for (const neighbor of neighbors) {
      const newDeg = (inDegree.get(neighbor) || 1) - 1;
      inDegree.set(neighbor, newDeg);
      if (newDeg === 0) {
        zeroInDegree.push(neighbor);
      }
    }
    sortNodes(zeroInDegree);
  }

  // Cycle check (T-C2)
  if (sorted.length < nodeIds.length) {
    const cycleNodeIds = new Set<string>();
    for (const [id, deg] of inDegree.entries()) {
      if (deg > 0) {
        cycleNodeIds.add(id);
      }
    }

    // Append remaining nodes in deterministic order, but flag graphIntegrity
    const remaining = nodeIds.filter(id => !sorted.includes(id));
    sortNodes(remaining);
    sorted.push(...remaining);

    return {
      sortedConceptIds: sorted,
      graphIntegrity: 'cycle_detected',
      cycleNodeIds,
    };
  }

  return {
    sortedConceptIds: sorted,
    graphIntegrity: 'valid',
    cycleNodeIds: new Set<string>(),
  };
}

// ==========================================
// CORE CALCULATION ENGINE
// ==========================================

export function calculateGoalTrajectory(
  params: GoalTrajectoryCalculationParams
): GoalTrajectoryPayload {
  const {
    scope,
    targetConceptId,
    targetDomain,
    asOf,
    targetDate,
    concepts,
    edges,
    masteryRecords,
    reviewSchedules,
    activeGaps,
    historicalThroughput,
    maxNewConceptsPerDay = DEFAULT_MAX_NEW_CONCEPTS_PER_DAY,
  } = params;

  // 1. Build lookup dictionaries
  const allConceptsMap = new Map<string, { id: string; name: string; domain: string; created_at: string }>();
  for (const c of concepts) {
    allConceptsMap.set(c.id, c);
  }

  const inboundPrereqEdgesMap = new Map<string, string[]>();
  for (const e of edges) {
    if (e.relationship_type === 'prerequisite_of') {
      if (!inboundPrereqEdgesMap.has(e.to_concept_id)) {
        inboundPrereqEdgesMap.set(e.to_concept_id, []);
      }
      inboundPrereqEdgesMap.get(e.to_concept_id)!.push(e.from_concept_id);
    }
  }

  const masteryMap = new Map<string, { score: number; attempts: number; lastAttemptAt: string | null }>();
  const rawMasteryMap = new Map<string, number>();
  for (const m of masteryRecords) {
    masteryMap.set(m.concept_id, {
      score: m.mastery_score,
      attempts: m.attempts_count,
      lastAttemptAt: m.last_attempt_at,
    });
    rawMasteryMap.set(m.concept_id, m.mastery_score);
  }

  const reviewDueMap = new Map<string, Date>();
  for (const r of reviewSchedules) {
    reviewDueMap.set(r.concept_id, new Date(r.due_at));
  }

  const gapsMap = new Map<string, KnowledgeGap[]>();
  const gapCountMap = new Map<string, number>();
  for (const g of activeGaps) {
    if (!gapsMap.has(g.conceptId)) {
      gapsMap.set(g.conceptId, []);
    }
    gapsMap.get(g.conceptId)!.push(g);
    gapCountMap.set(g.conceptId, (gapCountMap.get(g.conceptId) || 0) + 1);
  }

  // 2. Unroll Subgraph
  let subgraph: SubgraphResult;
  let targetName = '';

  if (scope === 'concept') {
    if (!targetConceptId || !allConceptsMap.has(targetConceptId)) {
      throw new Error(`Target concept ID ${targetConceptId} not found`);
    }
    targetName = allConceptsMap.get(targetConceptId)!.name;
    subgraph = unrollTargetPrerequisiteSubgraph(
      targetConceptId,
      allConceptsMap,
      inboundPrereqEdgesMap,
      MAX_CONCEPT_PREREQ_DEPTH,
      MAX_CONCEPT_PREREQ_NODES
    );
  } else {
    targetName = targetDomain || 'Domain Goal';
    subgraph = unrollDomainSubgraph(
      targetDomain || '',
      allConceptsMap,
      inboundPrereqEdgesMap,
      rawMasteryMap,
      gapCountMap,
      MAX_DOMAIN_CONCEPTS
    );
  }

  // 3. Topological Sort with Cycle Handling
  const nodeIds = Array.from(subgraph.nodes.keys());
  const topoResult = sortTopologically(nodeIds, subgraph.edges, allConceptsMap, rawMasteryMap);

  const isPartiallyResolved = subgraph.partiallyResolved || topoResult.graphIntegrity === 'cycle_detected';

  // 4. Calculate Readiness & Decay
  let totalWeightedRetention = 0;
  let totalWeight = 0;
  let minPrerequisiteRetention = 100.0;
  let hasPrerequisites = false;
  let unmasteredCount = 0;

  const trajectoryNodes: TrajectoryNode[] = [];
  const nodeMasteryScores = new Map<string, number>();

  for (const cid of topoResult.sortedConceptIds) {
    const nodeMeta = subgraph.nodes.get(cid)!;
    const concept = allConceptsMap.get(cid)!;
    const masteryData = masteryMap.get(cid) || { score: 0, attempts: 0, lastAttemptAt: null };

    const projectedRetention = calculateConceptRetentionDecay(
      masteryData.score,
      masteryData.attempts,
      masteryData.lastAttemptAt,
      concept.created_at,
      targetDate,
      asOf,
      DEFAULT_LAMBDA
    );

    const projectedRetentionPercent = projectedRetention * 100.0;
    const weight = calculateConceptWeight(nodeMeta.distance);

    totalWeightedRetention += weight * projectedRetentionPercent;
    totalWeight += weight;

    nodeMasteryScores.set(cid, masteryData.score);

    if (masteryData.score < 80.0) {
      unmasteredCount++;
    }

    // Evaluate Prereqs(V_goal) for bottleneck floor
    // Definition: all prerequisite nodes that are not the terminal target itself
    const isPrereqNode = nodeMeta.isPrerequisite;
    if (isPrereqNode) {
      hasPrerequisites = true;
      if (projectedRetentionPercent < minPrerequisiteRetention) {
        minPrerequisiteRetention = projectedRetentionPercent;
      }
    }

    // Determine unblocked status:
    // A node is unblocked if all its direct prerequisites in the subgraph have mastery >= 80
    const directPrereqs = (inboundPrereqEdgesMap.get(cid) || []).filter(pid => subgraph.nodes.has(pid));
    const allPrereqsMastered = directPrereqs.every(pid => (rawMasteryMap.get(pid) ?? 0) >= 80.0);

    trajectoryNodes.push({
      conceptId: cid,
      conceptName: concept.name,
      domain: concept.domain,
      distanceFromTarget: nodeMeta.distance,
      isCrossDomain: nodeMeta.isCrossDomain,
      isPrerequisite: nodeMeta.isPrerequisite,
      currentMastery: masteryData.score,
      projectedRetention,
      isUnblocked: allPrereqsMastered,
      inCycle: topoResult.cycleNodeIds.has(cid),
    });
  }

  // Base score calculation
  const baseReadinessScore = totalWeight > 0
    ? totalWeightedRetention / totalWeight
    : 0.0;

  // Prerequisite bottleneck floor calculation
  const prerequisiteFloor = hasPrerequisites ? minPrerequisiteRetention : 100.0;
  const clampedReadiness = hasPrerequisites
    ? Math.min(baseReadinessScore, prerequisiteFloor + PREREQUISITE_ALLOWANCE)
    : baseReadinessScore;

  const goalReadinessScore = Math.max(0, Math.min(100, Math.round(clampedReadiness * 10) / 10));

  // 5. Pacing Evaluation
  // T-C1: targetDate < asOf rejected upstream. Same-day has deltaDays = 0.
  const diffMs = Math.max(0, targetDate.getTime() - asOf.getTime());
  const daysRemaining = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));

  const requiredVelocity = daysRemaining === 0
    ? unmasteredCount
    : Math.round((unmasteredCount / daysRemaining) * 100) / 100;

  const pacingStatus = evaluatePacing(unmasteredCount, requiredVelocity, historicalThroughput);

  // 6. Daily Study Prescription Generation (Deduplicated with Phase 14 Priority)
  // Priority: Due Reviews > Active Gaps > Unblocked Frontier
  const prescribedConcepts: PrescribedConcept[] = [];
  const queuedConceptIds = new Set<string>();

  // A. Due Reviews (due_at <= asOf)
  for (const node of trajectoryNodes) {
    const dueAt = reviewDueMap.get(node.conceptId);
    if (dueAt && dueAt.getTime() <= asOf.getTime()) {
      if (!queuedConceptIds.has(node.conceptId)) {
        prescribedConcepts.push({
          conceptId: node.conceptId,
          conceptName: node.conceptName,
          category: 'due_review',
          domain: node.domain,
          masteryScore: node.currentMastery,
        });
        queuedConceptIds.add(node.conceptId);
      }
    }
  }

  // B. Active Knowledge Gaps
  for (const node of trajectoryNodes) {
    if (gapsMap.has(node.conceptId) && (gapsMap.get(node.conceptId)?.length || 0) > 0) {
      if (!queuedConceptIds.has(node.conceptId)) {
        prescribedConcepts.push({
          conceptId: node.conceptId,
          conceptName: node.conceptName,
          category: 'active_gap',
          domain: node.domain,
          masteryScore: node.currentMastery,
        });
        queuedConceptIds.add(node.conceptId);
      }
    }
  }

  // C. Unblocked Frontier Concepts
  // Candidates are unblocked concepts with mastery < 80
  const frontierQuota = Math.min(
    maxNewConceptsPerDay,
    Math.max(1, Math.ceil(requiredVelocity))
  );

  let frontierAdded = 0;
  for (const node of trajectoryNodes) {
    if (node.isUnblocked && node.currentMastery < 80.0) {
      if (!queuedConceptIds.has(node.conceptId)) {
        prescribedConcepts.push({
          conceptId: node.conceptId,
          conceptName: node.conceptName,
          category: 'unblocked_frontier',
          domain: node.domain,
          masteryScore: node.currentMastery,
        });
        queuedConceptIds.add(node.conceptId);
        frontierAdded++;
        if (frontierAdded >= frontierQuota) break;
      }
    }
  }

  // Truncate prescription to max size (20)
  const finalPrescription = prescribedConcepts.slice(0, MAX_PRESCRIPTION_SIZE);

  return {
    targetName,
    goalScope: scope,
    asOf: asOf.toISOString(),
    targetDate: targetDate.toISOString(),
    daysRemaining,
    goalReadinessScore,
    baseReadinessScore: Math.round(baseReadinessScore * 10) / 10,
    prerequisiteFloor: Math.round(prerequisiteFloor * 10) / 10,
    pacingStatus,
    requiredVelocity,
    historicalVelocity: historicalThroughput,
    unmasteredCount,
    totalConceptsInGoal: trajectoryNodes.length,
    topologicalNodes: trajectoryNodes,
    graphIntegrity: topoResult.graphIntegrity,
    partiallyResolved: isPartiallyResolved,
    boundaryBlockers: Array.from(new Set(subgraph.boundaryBlockers)),
    dailyPrescription: finalPrescription,
  };
}
