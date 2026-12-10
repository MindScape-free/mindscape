/**
 * @jest-environment node
 *
 * Phase 21 — Global Concept Multi-Tenant Sharing & Learning Isolation Integration Test
 *
 * Proves against real live PostgreSQL:
 * 1. User A resolves concept "gradient-descent" -> Concept C1.
 * 2. User B resolves concept "gradient-descent" -> receives the exact SAME Concept C1.
 * 3. User A and User B record independent learning events for Concept C1.
 * 4. User A mastery C1 != User B mastery C1.
 * 5. User A review schedule C1 != User B review schedule C1.
 * 6. User A cannot read User B's learning state (RLS).
 * 7. User B cannot read User A's learning state (RLS).
 * 8. User A completes a card review; User B's mastery, schedule, and events remain completely unchanged.
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { isDisposableSupabaseUrl } from '../helpers/disposable-supabase-url';
import { resolveOrCreateConcept } from '@/lib/concept-engine';
import { completeCardReview } from '@/lib/review-engine';
import { generateLearningRecommendations } from '@/lib/recommendation-engine';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

const hasDbCreds = Boolean(serviceKey && anonKey && isDisposableSupabaseUrl(url));
const describeRealDb = hasDbCreds ? describe : describe.skip;

if (hasDbCreds) {
  jest.setTimeout(30000);
}

describeRealDb('Phase 21: Real PostgreSQL Global Concept Multi-Tenant Integration Matrix', () => {
  let admin: SupabaseClient;
  let userAClient: SupabaseClient;
  let userBClient: SupabaseClient;

  let userAId: string;
  let userBId: string;
  let sharedConceptId: string;

  const testEmailA = `phase21-user-a-${Date.now()}@example.com`;
  const testEmailB = `phase21-user-b-${Date.now()}@example.com`;
  const testPassword = 'Password123!Secure';
  const testConceptName = `Gradient Descent ${Date.now()}`;

  beforeAll(async () => {
    admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // 1. Create real User A in Supabase Auth
    const { data: authA, error: errA } = await admin.auth.admin.createUser({
      email: testEmailA,
      password: testPassword,
      email_confirm: true,
    });
    if (errA || !authA.user) {
      throw new Error(`Failed to create User A: ${errA?.message}`);
    }
    userAId = authA.user.id;

    // 2. Create real User B in Supabase Auth
    const { data: authB, error: errB } = await admin.auth.admin.createUser({
      email: testEmailB,
      password: testPassword,
      email_confirm: true,
    });
    if (errB || !authB.user) {
      throw new Error(`Failed to create User B: ${errB?.message}`);
    }
    userBId = authB.user.id;

    // 3. Create authenticated clients for User A and User B
    userAClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: signInErrA } = await userAClient.auth.signInWithPassword({
      email: testEmailA,
      password: testPassword,
    });
    if (signInErrA) {
      throw new Error(`Failed to sign in User A: ${signInErrA.message}`);
    }

    userBClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: signInErrB } = await userBClient.auth.signInWithPassword({
      email: testEmailB,
      password: testPassword,
    });
    if (signInErrB) {
      throw new Error(`Failed to sign in User B: ${signInErrB.message}`);
    }
  }, 30000);

  afterAll(async () => {
    if (admin) {
      if (sharedConceptId) {
        await admin.from('learning_events').delete().eq('concept_id', sharedConceptId);
        await admin.from('user_mastery').delete().eq('concept_id', sharedConceptId);
        await admin.from('review_schedules').delete().eq('concept_id', sharedConceptId);
        await admin.from('concepts').delete().eq('id', sharedConceptId);
      }
      if (userAId) {
        await admin.auth.admin.deleteUser(userAId);
      }
      if (userBId) {
        await admin.auth.admin.deleteUser(userBId);
      }
    }
  }, 30000);

  test('1. User A and User B resolving identical concept receive the SAME canonical concept ID', async () => {
    // User A resolves concept
    const conceptA = await resolveOrCreateConcept(userAClient, userAId, {
      name: testConceptName,
      domain: 'machine-learning',
      description: 'Optimization algorithm for machine learning',
    });

    expect(conceptA).toBeDefined();
    expect(conceptA.id).toBeDefined();
    sharedConceptId = conceptA.id;

    // User B resolves the exact same concept name
    const conceptB = await resolveOrCreateConcept(userBClient, userBId, {
      name: testConceptName,
      domain: 'artificial-intelligence',
      description: 'Gradient descent optimization technique',
    });

    expect(conceptB).toBeDefined();
    // Must receive the EXACT same concept row
    expect(conceptB.id).toBe(sharedConceptId);
    expect(conceptB.canonicalKey).toBe(conceptA.canonicalKey);

    // Verify exactly ONE concept exists in the database with this canonical key
    const { data: dbConcepts, error: countErr } = await admin
      .from('concepts')
      .select('id, canonical_key')
      .eq('canonical_key', conceptA.canonicalKey);

    expect(countErr).toBeNull();
    expect(dbConcepts).toHaveLength(1);
    expect(dbConcepts![0].id).toBe(sharedConceptId);
  });

  test('2. User A and User B record independent learning events for the shared concept', async () => {
    // User A records 3 successful quiz attempts (ratings 5, 5, 5)
    for (let i = 0; i < 3; i++) {
      const { error: errA } = await userAClient.from('learning_events').insert({
        user_id: userAId,
        concept_id: sharedConceptId,
        event_type: 'quiz_attempt',
        rating: 5,
        cognitive_tier: 'apply',
        metadata: { question_index: i },
      });
      expect(errA).toBeNull();
    }

    // User B records 1 low rating attempt (rating 1)
    const { error: errB } = await userBClient.from('learning_events').insert({
      user_id: userBId,
      concept_id: sharedConceptId,
      event_type: 'quiz_attempt',
      rating: 1,
      cognitive_tier: 'remember',
      metadata: { question_index: 0 },
    });
    expect(errB).toBeNull();

    // Verify User A SELECT only sees User A events (RLS)
    const { data: eventsA, error: fetchErrA } = await userAClient
      .from('learning_events')
      .select('id, user_id, rating')
      .eq('concept_id', sharedConceptId);

    expect(fetchErrA).toBeNull();
    expect(eventsA).toHaveLength(3);
    expect(eventsA?.every(e => e.user_id === userAId)).toBe(true);

    // Verify User B SELECT only sees User B events (RLS)
    const { data: eventsB, error: fetchErrB } = await userBClient
      .from('learning_events')
      .select('id, user_id, rating')
      .eq('concept_id', sharedConceptId);

    expect(fetchErrB).toBeNull();
    expect(eventsB).toHaveLength(1);
    expect(eventsB![0].user_id).toBe(userBId);
    expect(eventsB![0].rating).toBe(1);
  });

  test('3. Synchronous projections produce independent mastery and review schedules for the same concept', async () => {
    // Project mastery for User A and User B
    const { error: projErrA } = await userAClient.rpc('project_concept_mastery', {
      p_user_id: userAId,
      p_concept_id: sharedConceptId,
    });
    expect(projErrA).toBeNull();

    const { error: projErrB } = await userBClient.rpc('project_concept_mastery', {
      p_user_id: userBId,
      p_concept_id: sharedConceptId,
    });
    expect(projErrB).toBeNull();

    // Project review schedule for User A and User B
    const { error: schedErrA } = await userAClient.rpc('project_review_schedule', {
      p_user_id: userAId,
      p_concept_id: sharedConceptId,
    });
    expect(schedErrA).toBeNull();

    const { error: schedErrB } = await userBClient.rpc('project_review_schedule', {
      p_user_id: userBId,
      p_concept_id: sharedConceptId,
    });
    expect(schedErrB).toBeNull();

    // Verify User A mastery > 0.8 and Box Level > 1
    const { data: masteryA } = await userAClient
      .from('user_mastery')
      .select('mastery_score, attempts_count, correct_count')
      .eq('concept_id', sharedConceptId)
      .single();

    expect(masteryA).toBeDefined();
    expect(masteryA!.attempts_count).toBe(3);
    expect(masteryA!.correct_count).toBe(3);
    expect(masteryA!.mastery_score).toBeGreaterThan(0.8);

    // Verify User B mastery = 0.0 (1 failed attempt) and Box Level = 1
    const { data: masteryB } = await userBClient
      .from('user_mastery')
      .select('mastery_score, attempts_count, correct_count')
      .eq('concept_id', sharedConceptId)
      .single();

    expect(masteryB).toBeDefined();
    expect(masteryB!.attempts_count).toBe(1);
    expect(masteryB!.correct_count).toBe(0);
    expect(masteryB!.mastery_score).toBe(0.0);

    // Mastery states must be strictly different
    expect(masteryA!.mastery_score).not.toEqual(masteryB!.mastery_score);

    // Verify review schedules are distinct
    const { data: schedA } = await userAClient
      .from('review_schedules')
      .select('box_level, consecutive_successes')
      .eq('concept_id', sharedConceptId)
      .single();

    const { data: schedB } = await userBClient
      .from('review_schedules')
      .select('box_level, consecutive_successes')
      .eq('concept_id', sharedConceptId)
      .single();

    expect(schedA!.box_level).toBe(4); // 3 consecutive successes -> box 4
    expect(schedB!.box_level).toBe(1); // 0 successes -> box 1
  });

  test('4. Cross-tenant RLS isolation: User A cannot read User B learning state and vice-versa', async () => {
    // User A queries user_mastery without user_id filter; must only receive User A records
    const { data: allMasteryA } = await userAClient.from('user_mastery').select('*');
    expect(allMasteryA?.every(m => m.user_id === userAId)).toBe(true);
    expect(allMasteryA?.some(m => m.user_id === userBId)).toBe(false);

    // User B queries user_mastery without user_id filter; must only receive User B records
    const { data: allMasteryB } = await userBClient.from('user_mastery').select('*');
    expect(allMasteryB?.every(m => m.user_id === userBId)).toBe(true);
    expect(allMasteryB?.some(m => m.user_id === userAId)).toBe(false);

    // User A queries review_schedules; must only receive User A schedules
    const { data: allSchedA } = await userAClient.from('review_schedules').select('*');
    expect(allSchedA?.every(s => s.user_id === userAId)).toBe(true);
    expect(allSchedA?.some(s => s.user_id === userBId)).toBe(false);
  });

  test('5. User A completes card review; User B state for the same concept remains completely unaffected', async () => {
    // Make User A's schedule due immediately in DB
    await admin
      .from('review_schedules')
      .update({ due_at: new Date(Date.now() - 3600000).toISOString() })
      .eq('user_id', userAId)
      .eq('concept_id', sharedConceptId);

    // Read User B state before User A's review
    const { data: preMasteryB } = await admin
      .from('user_mastery')
      .select('*')
      .eq('user_id', userBId)
      .eq('concept_id', sharedConceptId)
      .single();

    const { data: preSchedB } = await admin
      .from('review_schedules')
      .select('*')
      .eq('user_id', userBId)
      .eq('concept_id', sharedConceptId)
      .single();

    const { count: preEventsCountB } = await admin
      .from('learning_events')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userBId)
      .eq('concept_id', sharedConceptId);

    // User A executes complete_card_review RPC
    const reviewResult = await completeCardReview(userAClient, userAId, sharedConceptId, 5);
    expect(reviewResult).toBeDefined();
    expect(reviewResult.newBoxLevel).toBe(4);

    // Read User B state after User A's review
    const { data: postMasteryB } = await admin
      .from('user_mastery')
      .select('*')
      .eq('user_id', userBId)
      .eq('concept_id', sharedConceptId)
      .single();

    const { data: postSchedB } = await admin
      .from('review_schedules')
      .select('*')
      .eq('user_id', userBId)
      .eq('concept_id', sharedConceptId)
      .single();

    const { count: postEventsCountB } = await admin
      .from('learning_events')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userBId)
      .eq('concept_id', sharedConceptId);

    // User B's mastery must remain identical
    expect(postMasteryB!.mastery_score).toBe(preMasteryB!.mastery_score);
    expect(postMasteryB!.attempts_count).toBe(preMasteryB!.attempts_count);

    // User B's schedule must remain identical
    expect(postSchedB!.box_level).toBe(preSchedB!.box_level);
    expect(postSchedB!.due_at).toBe(preSchedB!.due_at);

    // User B's event count must remain identical
    expect(postEventsCountB).toBe(preEventsCountB);
  });

  it('6. Recommendation Engine Isolation: User A and User B generate completely independent recommendations for the shared concept', async () => {
    // Generate recommendations for User A
    const recsA = generateLearningRecommendations({
      userId: userAId,
      masteryRecords: [{
        id: 'mast-a',
        userId: userAId,
        conceptId: sharedConceptId,
        masteryScore: 0.95,
        attemptsCount: 3,
        correctCount: 3,
        lastAttemptAt: new Date().toISOString(),
        lastRating: 5,
        algorithmVersion: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }],
      reviewSchedules: [{
        id: 'sched-a',
        userId: userAId,
        conceptId: sharedConceptId,
        boxLevel: 4,
        intervalDays: 21,
        dueAt: new Date(Date.now() + 21 * 86400000).toISOString(),
        consecutiveSuccesses: 3,
        lastReviewedAt: new Date().toISOString(),
        scheduledAt: new Date().toISOString(),
        stability: null,
        difficulty: null,
        algorithmVersion: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }],
      performanceRecords: [],
      conceptMetadata: {
        [sharedConceptId]: { name: testConceptName, domain: 'Machine Learning', canonicalKey: 'gradient-descent' },
      },
      conceptEdges: [],
      asOf: new Date(),
    });

    // Generate recommendations for User B
    const recsB = generateLearningRecommendations({
      userId: userBId,
      masteryRecords: [{
        id: 'mast-b',
        userId: userBId,
        conceptId: sharedConceptId,
        masteryScore: 0.20,
        attemptsCount: 1,
        correctCount: 0,
        lastAttemptAt: new Date().toISOString(),
        lastRating: 1,
        algorithmVersion: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }],
      reviewSchedules: [{
        id: 'sched-b',
        userId: userBId,
        conceptId: sharedConceptId,
        boxLevel: 1,
        intervalDays: 1,
        dueAt: new Date(Date.now() - 3600000).toISOString(), // overdue
        consecutiveSuccesses: 0,
        lastReviewedAt: new Date().toISOString(),
        scheduledAt: new Date().toISOString(),
        stability: null,
        difficulty: null,
        algorithmVersion: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }],
      performanceRecords: [],
      conceptMetadata: {
        [sharedConceptId]: { name: testConceptName, domain: 'Machine Learning', canonicalKey: 'gradient-descent' },
      },
      conceptEdges: [],
      asOf: new Date(),
    });

    // User B gets due_for_review for the concept
    const recB = recsB.find((r) => r.conceptId === sharedConceptId);
    expect(recB).toBeDefined();
    expect(recB!.reason).toBe('due_for_review');

    // User A does NOT get due_for_review because User A is mastered and not due
    const recA = recsA.find((r) => r.conceptId === sharedConceptId);
    expect(recA?.reason).not.toBe('due_for_review');
  });
});
