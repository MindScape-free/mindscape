import {
  generateLearningRecommendations,
  GenerateRecommendationsInput,
} from '@/lib/recommendation-engine';
import { UserMasteryRecord } from '@/lib/mastery-engine';
import { ReviewScheduleRecord } from '@/lib/review-engine';

describe('Phase 5 — Personalized Learning Recommendations', () => {
  const baseDate = new Date('2026-10-02T12:00:00.000Z');
  const userId = 'user-test-111';

  const conceptA = '11111111-1111-4111-8111-111111111111';
  const conceptB = '22222222-2222-4222-8222-222222222222';
  const conceptC = '33333333-3333-4333-8333-333333333333';
  const conceptD = '44444444-4444-4444-8444-444444444444';

  const defaultMeta = {
    [conceptA]: { name: 'Quantum Qubits', domain: 'physics' },
    [conceptB]: { name: 'Quantum Entanglement', domain: 'physics' },
    [conceptC]: { name: 'Superposition', domain: 'physics' },
    [conceptD]: { name: 'Wave Function Collapse', domain: 'physics' },
  };

  it('handles a new learner with only unpracticed concepts (Priority 6: Discovery)', () => {
    const input: GenerateRecommendationsInput = {
      userId,
      conceptMetadata: defaultMeta,
      asOf: baseDate,
    };

    const recs = generateLearningRecommendations(input);

    expect(recs).toHaveLength(4);
    expect(recs.every((r) => r.reason === 'unpracticed_discovery')).toBe(true);
    expect(recs.every((r) => r.recommendedActivity === 'concept_exploration')).toBe(true);
    expect(recs.every((r) => r.priority === 6)).toBe(true);
  });

  it('prioritizes overdue reviews at Priority 1 with High urgency', () => {
    const overdueSchedule: ReviewScheduleRecord = {
      id: 'sch-1',
      userId,
      conceptId: conceptA,
      boxLevel: 1,
      intervalDays: 1,
      dueAt: new Date(baseDate.getTime() - 2 * 86400000).toISOString(), // 2 days overdue
      consecutiveSuccesses: 1,
      lastReviewedAt: new Date(baseDate.getTime() - 3 * 86400000).toISOString(),
      scheduledAt: baseDate.toISOString(),
      stability: null,
      difficulty: null,
      algorithmVersion: 1,
      createdAt: baseDate.toISOString(),
      updatedAt: baseDate.toISOString(),
    };

    const input: GenerateRecommendationsInput = {
      userId,
      reviewSchedules: [overdueSchedule],
      conceptMetadata: defaultMeta,
      asOf: baseDate,
    };

    const recs = generateLearningRecommendations(input);

    expect(recs[0].conceptId).toBe(conceptA);
    expect(recs[0].priority).toBe(1);
    expect(recs[0].reason).toBe('due_for_review');
    expect(recs[0].urgency).toBe('high');
    expect(recs[0].recommendedActivity).toBe('spaced_review');
  });

  it('prioritizes recently failed concepts over weak concepts (Priority 2 > Priority 3)', () => {
    const masteryFailed: UserMasteryRecord = {
      id: 'm-1',
      userId,
      conceptId: conceptB,
      masteryScore: 0.25,
      attemptsCount: 3,
      correctCount: 1,
      lastAttemptAt: baseDate.toISOString(),
      lastRating: 2, // FAILED
      algorithmVersion: 1,
      createdAt: baseDate.toISOString(),
      updatedAt: baseDate.toISOString(),
    };

    const masteryWeak: UserMasteryRecord = {
      id: 'm-2',
      userId,
      conceptId: conceptC,
      masteryScore: 0.35,
      attemptsCount: 4,
      correctCount: 2,
      lastAttemptAt: new Date(baseDate.getTime() - 86400000).toISOString(),
      lastRating: 3, // Passed last time, but still weak
      algorithmVersion: 1,
      createdAt: baseDate.toISOString(),
      updatedAt: baseDate.toISOString(),
    };

    const input: GenerateRecommendationsInput = {
      userId,
      masteryRecords: [masteryFailed, masteryWeak],
      conceptMetadata: defaultMeta,
      asOf: baseDate,
    };

    const recs = generateLearningRecommendations(input);

    expect(recs[0].conceptId).toBe(conceptB);
    expect(recs[0].priority).toBe(2);
    expect(recs[0].reason).toBe('recently_failed');

    expect(recs[1].conceptId).toBe(conceptC);
    expect(recs[1].priority).toBe(3);
    expect(recs[1].reason).toBe('weak_foundation');
  });

  it('promotes weak concept urgency to high when it blocks other concepts (prerequisite)', () => {
    const masteryWeak: UserMasteryRecord = {
      id: 'm-1',
      userId,
      conceptId: conceptA,
      masteryScore: 0.30,
      attemptsCount: 2,
      correctCount: 1,
      lastAttemptAt: baseDate.toISOString(),
      lastRating: 3,
      algorithmVersion: 1,
      createdAt: baseDate.toISOString(),
      updatedAt: baseDate.toISOString(),
    };

    const input: GenerateRecommendationsInput = {
      userId,
      masteryRecords: [masteryWeak],
      conceptEdges: [
        {
          sourceConceptId: conceptA,
          targetConceptId: conceptB,
          relationType: 'prerequisite_of',
        },
      ],
      conceptMetadata: defaultMeta,
      asOf: baseDate,
    };

    const recs = generateLearningRecommendations(input);
    const recA = recs.find((r) => r.conceptId === conceptA);

    expect(recA).toBeDefined();
    expect(recA!.urgency).toBe('high');
    expect(recA!.title).toContain('Core Blocker');
    expect(recA!.explanation).toContain('blocking 1 advanced concept(s)');
  });

  it('detects memory decay when concept has not been practiced in >= 14 days', () => {
    const twentyDaysAgo = new Date(baseDate.getTime() - 20 * 86400000).toISOString();
    const decayingMastery: UserMasteryRecord = {
      id: 'm-1',
      userId,
      conceptId: conceptD,
      masteryScore: 0.75, // previously proficient
      attemptsCount: 8,
      correctCount: 7,
      lastAttemptAt: twentyDaysAgo,
      lastRating: 4,
      algorithmVersion: 1,
      createdAt: baseDate.toISOString(),
      updatedAt: baseDate.toISOString(),
    };

    const input: GenerateRecommendationsInput = {
      userId,
      masteryRecords: [decayingMastery],
      conceptMetadata: defaultMeta,
      asOf: baseDate,
    };

    const recs = generateLearningRecommendations(input);
    const recD = recs.find((r) => r.conceptId === conceptD);

    expect(recD).toBeDefined();
    expect(recD!.priority).toBe(4);
    expect(recD!.reason).toBe('memory_decay');
    expect(recD!.explanation).toContain('Last practiced 20 days ago');
  });

  it('enforces deduplication: single recommendation per concept even with multiple signals', () => {
    const dueAndFailed: ReviewScheduleRecord = {
      id: 'sch-1',
      userId,
      conceptId: conceptA,
      boxLevel: 1,
      intervalDays: 1,
      dueAt: new Date(baseDate.getTime() - 86400000).toISOString(),
      consecutiveSuccesses: 0,
      lastReviewedAt: new Date(baseDate.getTime() - 2 * 86400000).toISOString(),
      scheduledAt: baseDate.toISOString(),
      stability: null,
      difficulty: null,
      algorithmVersion: 1,
      createdAt: baseDate.toISOString(),
      updatedAt: baseDate.toISOString(),
    };

    const masteryFailed: UserMasteryRecord = {
      id: 'm-1',
      userId,
      conceptId: conceptA,
      masteryScore: 0.2,
      attemptsCount: 2,
      correctCount: 0,
      lastAttemptAt: baseDate.toISOString(),
      lastRating: 1,
      algorithmVersion: 1,
      createdAt: baseDate.toISOString(),
      updatedAt: baseDate.toISOString(),
    };

    const input: GenerateRecommendationsInput = {
      userId,
      reviewSchedules: [dueAndFailed],
      masteryRecords: [masteryFailed],
      conceptMetadata: defaultMeta,
      asOf: baseDate,
    };

    const recs = generateLearningRecommendations(input);
    const recsForA = recs.filter((r) => r.conceptId === conceptA);

    expect(recsForA).toHaveLength(1);
    expect(recsForA[0].priority).toBe(1); // Higher priority (due_for_review) won over recently_failed
  });
});
