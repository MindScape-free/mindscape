/**
 * MindScape Phase 14: Study Session Orchestrator Unit Tests
 *
 * Verifies pure mathematical queue assembly, priority hierarchy, deterministic
 * tie-breaking, budget edge cases, deduplication, and ceilings.
 */

import {
  assembleStudySession,
  AssembleSessionInput,
  ACTIVITY_DURATION_MINUTES,
  DEFAULT_BUDGET_MINUTES,
  MAX_SESSION_ACTIVITIES,
} from '@/lib/study-session-orchestrator';
import { ReviewQueueItem } from '@/lib/review-engine';
import { KnowledgeGap } from '@/lib/learning-paths';
import { ConceptGraphNode } from '@/lib/concept-graph';

describe('Phase 14 — Study Session Orchestrator — assembleStudySession()', () => {
  const fixedAsOf = new Date('2026-09-19T12:00:00.000Z');

  // Sample test fixtures
  const createReview = (id: string, dueOffsetHours: number): ReviewQueueItem => ({
    conceptId: id,
    conceptName: `Concept ${id}`,
    canonicalKey: `key_${id}`,
    domain: 'Computer Science',
    boxLevel: 1,
    intervalDays: 1.0,
    dueAt: new Date(fixedAsOf.getTime() + dueOffsetHours * 3600000).toISOString(),
    lastReviewedAt: new Date(fixedAsOf.getTime() - 86400000).toISOString(),
    masteryScore: 0.5,
    isOverdue: dueOffsetHours < 0,
  });

  const createGap = (id: string, type: 'fragile_knowledge' | 'critical_bottleneck' | 'memory_decay' | 'unconnected_island'): KnowledgeGap => ({
    id: `gap-${id}`,
    type,
    conceptId: id,
    conceptName: `Gap Concept ${id}`,
    domain: 'Computer Science',
    masteryScore: 0.3,
    severity: 'high',
    description: `Gap description for ${id}`,
    suggestedAction: 'Review foundational concepts',
  });

  const createExploration = (id: string, mastery = 0.4): ConceptGraphNode => ({
    id,
    name: `Explore Concept ${id}`,
    canonicalKey: `explore_${id}`,
    domain: 'Computer Science',
    description: `Description of concept ${id}`,
    depth: 1,
    masteryScore: mastery,
  });

  // ── 1. Priority Order: Spaced Review > Gap > Exploration ───────────────────
  it('strictly prioritizes spaced reviews over gaps, and gaps over exploration', () => {
    const input: AssembleSessionInput = {
      asOf: fixedAsOf,
      timeBudgetMinutes: 25,
      dueReviews: [createReview('c-rev-1', -2)],
      knowledgeGaps: [createGap('c-gap-1', 'fragile_knowledge')],
      recommendedConcepts: [createExploration('c-exp-1')],
    };

    const plan = assembleStudySession(input);
    expect(plan.activities).toHaveLength(3);
    expect(plan.activities[0].type).toBe('spaced_review');
    expect(plan.activities[0].conceptId).toBe('c-rev-1');
    expect(plan.activities[1].type).toBe('gap_remediation');
    expect(plan.activities[1].conceptId).toBe('c-gap-1');
    expect(plan.activities[2].type).toBe('concept_exploration');
    expect(plan.activities[2].conceptId).toBe('c-exp-1');
  });

  // ── 2. Deduplication Invariant (C9) ─────────────────────────────────────────
  it('deduplicates a conceptId appearing across all 3 sources into exactly 1 spaced_review', () => {
    const sharedConceptId = 'shared-concept-uuid';
    const input: AssembleSessionInput = {
      asOf: fixedAsOf,
      timeBudgetMinutes: 25,
      dueReviews: [createReview(sharedConceptId, -1)],
      knowledgeGaps: [createGap(sharedConceptId, 'fragile_knowledge')],
      recommendedConcepts: [createExploration(sharedConceptId)],
    };

    const plan = assembleStudySession(input);
    expect(plan.activities).toHaveLength(1);
    expect(plan.activities[0].conceptId).toBe(sharedConceptId);
    expect(plan.activities[0].type).toBe('spaced_review');
  });

  it('deduplicates a conceptId appearing in both gaps and exploration into gap_remediation', () => {
    const sharedConceptId = 'gap-and-exp-uuid';
    const input: AssembleSessionInput = {
      asOf: fixedAsOf,
      timeBudgetMinutes: 25,
      dueReviews: [],
      knowledgeGaps: [createGap(sharedConceptId, 'critical_bottleneck')],
      recommendedConcepts: [createExploration(sharedConceptId)],
    };

    const plan = assembleStudySession(input);
    expect(plan.activities).toHaveLength(1);
    expect(plan.activities[0].conceptId).toBe(sharedConceptId);
    expect(plan.activities[0].type).toBe('gap_remediation');
  });

  // ── 3. Deterministic Tie-Breaking ───────────────────────────────────────────
  it('breaks review ties (identical due_at) deterministically by conceptId ASC', () => {
    const identicalDueAt = -5; // 5 hours ago
    const input: AssembleSessionInput = {
      asOf: fixedAsOf,
      timeBudgetMinutes: 25,
      dueReviews: [
        createReview('z-concept', identicalDueAt),
        createReview('a-concept', identicalDueAt),
        createReview('m-concept', identicalDueAt),
      ],
      knowledgeGaps: [],
      recommendedConcepts: [],
    };

    const plan = assembleStudySession(input);
    expect(plan.activities.map(a => a.conceptId)).toEqual(['a-concept', 'm-concept', 'z-concept']);
  });

  it('breaks gap ties (identical severity) deterministically by conceptId ASC', () => {
    const input: AssembleSessionInput = {
      asOf: fixedAsOf,
      timeBudgetMinutes: 25,
      dueReviews: [],
      knowledgeGaps: [
        createGap('delta', 'fragile_knowledge'),
        createGap('alpha', 'fragile_knowledge'),
        createGap('charlie', 'fragile_knowledge'),
      ],
      recommendedConcepts: [],
    };

    const plan = assembleStudySession(input);
    expect(plan.activities.map(a => a.conceptId)).toEqual(['alpha', 'charlie', 'delta']);
  });

  it('breaks exploration ties deterministically by conceptId ASC', () => {
    const input: AssembleSessionInput = {
      asOf: fixedAsOf,
      timeBudgetMinutes: 25,
      dueReviews: [],
      knowledgeGaps: [],
      recommendedConcepts: [
        createExploration('node-3'),
        createExploration('node-1'),
        createExploration('node-2'),
      ],
    };

    const plan = assembleStudySession(input);
    expect(plan.activities.map(a => a.conceptId)).toEqual(['node-1', 'node-2', 'node-3']);
  });

  // ── 4. Budget Semantics & Greedy Admission ──────────────────────────────────
  it('truncates queue to fit within budget and admits smaller subsequent candidates', () => {
    // Budget: 7 minutes
    // Review 1 (2 min) -> admitted (total: 2)
    // Gap 1 (5 min)    -> admitted (total: 7)
    // Gap 2 (5 min)    -> skipped (2+5+5 > 7)
    // Review 2 (2 min) -> skipped (7+2 > 7)
    const input: AssembleSessionInput = {
      asOf: fixedAsOf,
      timeBudgetMinutes: 7,
      dueReviews: [createReview('rev-1', -1), createReview('rev-2', -1)],
      knowledgeGaps: [createGap('gap-1', 'fragile_knowledge'), createGap('gap-2', 'critical_bottleneck')],
      recommendedConcepts: [],
    };

    const plan = assembleStudySession(input);
    expect(plan.totalEstimatedMinutes).toBe(4); // rev-1 (2 min) + rev-2 (2 min) = 4 min; gap-1 (5 min) doesn't fit (4+5=9 > 7)
    expect(plan.activities).toHaveLength(2);
    expect(plan.activities.map(a => a.conceptId)).toEqual(['rev-1', 'rev-2']);
  });

  it('admits a smaller subsequent candidate when an earlier larger candidate exceeds remaining budget', () => {
    // Budget: 4 minutes
    // Review 1: 2 min -> admitted (rem: 2)
    // Gap 1: 5 min -> skipped (2 + 5 = 7 > 4)
    // Review 2: 2 min -> admitted (2 + 2 = 4 <= 4)
    const input: AssembleSessionInput = {
      asOf: fixedAsOf,
      timeBudgetMinutes: 4,
      dueReviews: [createReview('rev-1', -1), createReview('rev-2', -1)],
      knowledgeGaps: [createGap('gap-1', 'fragile_knowledge')],
      recommendedConcepts: [],
    };

    const plan = assembleStudySession(input);
    expect(plan.totalEstimatedMinutes).toBe(4);
    expect(plan.activities).toHaveLength(2);
    expect(plan.activities[0].conceptId).toBe('rev-1');
    expect(plan.activities[1].conceptId).toBe('rev-2');
  });

  // ── 5. Budget Edge Cases ───────────────────────────────────────────────────
  it('returns empty activities when budget is less than the cheapest activity (2 min)', () => {
    const input: AssembleSessionInput = {
      asOf: fixedAsOf,
      timeBudgetMinutes: 1,
      dueReviews: [createReview('c-1', -1)],
      knowledgeGaps: [createGap('g-1', 'fragile_knowledge')],
      recommendedConcepts: [createExploration('e-1')],
    };

    const plan = assembleStudySession(input);
    expect(plan.activities).toEqual([]);
    expect(plan.totalEstimatedMinutes).toBe(0);
  });

  it('returns empty activities on negative, zero, or non-finite budget', () => {
    const reviews = [createReview('c-1', -1)];

    expect(assembleStudySession({ asOf: fixedAsOf, timeBudgetMinutes: 0, dueReviews: reviews, knowledgeGaps: [], recommendedConcepts: [] }).activities).toEqual([]);
    expect(assembleStudySession({ asOf: fixedAsOf, timeBudgetMinutes: -10, dueReviews: reviews, knowledgeGaps: [], recommendedConcepts: [] }).activities).toEqual([]);
    expect(assembleStudySession({ asOf: fixedAsOf, timeBudgetMinutes: NaN, dueReviews: reviews, knowledgeGaps: [], recommendedConcepts: [] }).activities).toEqual([]);
    expect(assembleStudySession({ asOf: fixedAsOf, timeBudgetMinutes: Infinity, dueReviews: reviews, knowledgeGaps: [], recommendedConcepts: [] }).activities).toEqual([]);
  });

  it('defaults to 25 minutes if timeBudgetMinutes is undefined', () => {
    const input: AssembleSessionInput = {
      asOf: fixedAsOf,
      dueReviews: [createReview('c-1', -1)],
      knowledgeGaps: [],
      recommendedConcepts: [],
    };

    const plan = assembleStudySession(input);
    expect(plan.budgetMinutes).toBe(DEFAULT_BUDGET_MINUTES);
    expect(plan.activities).toHaveLength(1);
  });

  // ── 6. 20-Activity Hard Ceiling ────────────────────────────────────────────
  it('never admits more than 20 activities regardless of available budget and queue size', () => {
    // 30 due reviews under 100-minute budget
    const manyReviews: ReviewQueueItem[] = Array.from({ length: 30 }, (_, i) =>
      createReview(`c-${String(i).padStart(2, '0')}`, -1)
    );

    const input: AssembleSessionInput = {
      asOf: fixedAsOf,
      timeBudgetMinutes: 120,
      dueReviews: manyReviews,
      knowledgeGaps: [],
      recommendedConcepts: [],
    };

    const plan = assembleStudySession(input);
    expect(plan.activities).toHaveLength(MAX_SESSION_ACTIVITIES);
    expect(plan.activities.length).toBe(20);
  });

  // ── 7. Exploration Admitted When Due Reviews & Gaps Are Empty ──────────────
  it('correctly admits exploration activities up to ceiling when no reviews or gaps exist', () => {
    const explorations = Array.from({ length: 10 }, (_, i) =>
      createExploration(`exp-${i}`, 0.4)
    );

    const input: AssembleSessionInput = {
      asOf: fixedAsOf,
      timeBudgetMinutes: 25,
      dueReviews: [],
      knowledgeGaps: [],
      recommendedConcepts: explorations,
    };

    const plan = assembleStudySession(input);
    // 25 min / 3 min = 8 exploration items (24 min total)
    expect(plan.activities).toHaveLength(8);
    expect(plan.totalEstimatedMinutes).toBe(24);
    expect(plan.activities.every(a => a.type === 'concept_exploration')).toBe(true);
  });

  it('excludes concepts from exploration if mastery is >= 0.80', () => {
    const input: AssembleSessionInput = {
      asOf: fixedAsOf,
      timeBudgetMinutes: 25,
      dueReviews: [],
      knowledgeGaps: [],
      recommendedConcepts: [
        createExploration('mastered-node', 0.9),
        createExploration('unmastered-node', 0.5),
      ],
    };

    const plan = assembleStudySession(input);
    expect(plan.activities).toHaveLength(1);
    expect(plan.activities[0].conceptId).toBe('unmastered-node');
  });

  // ── 8. Byte-for-Byte Determinism ───────────────────────────────────────────
  it('produces identical output given identical inputs and asOf', () => {
    const input: AssembleSessionInput = {
      asOf: fixedAsOf,
      timeBudgetMinutes: 20,
      dueReviews: [createReview('c-2', -2), createReview('c-1', -3)],
      knowledgeGaps: [createGap('g-1', 'memory_decay')],
      recommendedConcepts: [createExploration('e-1')],
    };

    const plan1 = assembleStudySession(input);
    const plan2 = assembleStudySession(input);

    expect(JSON.stringify(plan1)).toBe(JSON.stringify(plan2));
  });

  // ── 9. Architectural Invariants & Boundary Enforcement ─────────────────────
  it('strictly contains zero database calls or external side effects', () => {
    const fs = require('fs');
    const path = require('path');
    const code = fs.readFileSync(
      path.resolve(__dirname, '../../lib/study-session-orchestrator.ts'),
      'utf-8'
    );

    expect(code).not.toMatch(/supabase\.from/i);
    expect(code).not.toMatch(/supabase\.rpc/i);
    expect(code).not.toMatch(/localStorage/i);
    expect(code).not.toMatch(/sessionStorage/i);
    expect(code).not.toMatch(/fetch\(/i);
  });
});
