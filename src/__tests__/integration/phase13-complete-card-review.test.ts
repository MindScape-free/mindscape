/**
 * @jest-environment node
 *
 * Phase 13 — Complete Card Review (Contract C16)
 *
 * 7-Case Real PostgreSQL/Supabase Security & Concurrency Integration Matrix
 *
 * These tests execute the complete_card_review RPC against the actual Supabase
 * PostgreSQL instance to verify the R6 specification at the database boundary:
 * 1. Own due concept: RPC records event, projects mastery & schedule
 * 2. Cross-user concept: DB rejects unauthorized ownership or caller impersonation
 * 3. Anonymous caller: DB rejects anonymous invocation at database boundary
 * 4. Fabricated concept UUID: DB rejects non-existent concept
 * 5. Owned but not-due concept: DB rejects ineligible review
 * 6. Concurrent same concept: PostgreSQL two-key advisory lock serializes, exactly 1 event created
 * 7. Post-lock eligibility: schedule advancement prevents second event creation
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { isDisposableSupabaseUrl } from '../helpers/disposable-supabase-url';
import { completeCardReview } from '@/lib/review-engine';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

const hasDbCreds = Boolean(serviceKey && anonKey && isDisposableSupabaseUrl(url));
const describeRealDb = hasDbCreds ? describe : describe.skip;

describeRealDb('Phase 13 — Complete Card Review — Real PostgreSQL 7-Case Integration Matrix', () => {
  let admin: SupabaseClient;
  let anonClient: SupabaseClient;

  let userAId: string;
  let userBId: string;
  let userAClient: SupabaseClient;
  let userBClient: SupabaseClient;

  let userADueConceptId: string;
  let userANotDueConceptId: string;
  let userANoScheduleConceptId: string;
  let userAConcurrentConceptId: string;
  let userBConceptId: string;

  const testEmailA = `e2e-matrix-user-a-${Date.now()}@example.com`;
  const testEmailB = `e2e-matrix-user-b-${Date.now()}@example.com`;
  const testPassword = 'Password123!Secure';

  beforeAll(async () => {
    admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    anonClient = createClient(url, anonKey, {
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

    // 4. Create real concepts in public.concepts
    const { data: concepts, error: conceptsErr } = await admin.from('concepts').insert([
      {
        user_id: userAId,
        name: 'User A Due Concept',
        canonical_key: `e2e_due_${Date.now()}`,
        domain: 'Mathematics',
        status: 'active',
      },
      {
        user_id: userAId,
        name: 'User A Not Due Concept',
        canonical_key: `e2e_not_due_${Date.now()}`,
        domain: 'Mathematics',
        status: 'active',
      },
      {
        user_id: userAId,
        name: 'User A No Schedule Concept',
        canonical_key: `e2e_no_sched_${Date.now()}`,
        domain: 'Mathematics',
        status: 'active',
      },
      {
        user_id: userAId,
        name: 'User A Concurrent Concept',
        canonical_key: `e2e_concurrent_${Date.now()}`,
        domain: 'Mathematics',
        status: 'active',
      },
      {
        user_id: userBId,
        name: 'User B Concept',
        canonical_key: `e2e_user_b_${Date.now()}`,
        domain: 'Science',
        status: 'active',
      },
    ]).select('id, canonical_key');

    if (conceptsErr || !concepts) {
      throw new Error(`Failed to insert test concepts: ${conceptsErr?.message}`);
    }

    userADueConceptId = concepts.find(c => c.canonical_key.startsWith('e2e_due_'))!.id;
    userANotDueConceptId = concepts.find(c => c.canonical_key.startsWith('e2e_not_due_'))!.id;
    userANoScheduleConceptId = concepts.find(c => c.canonical_key.startsWith('e2e_no_sched_'))!.id;
    userAConcurrentConceptId = concepts.find(c => c.canonical_key.startsWith('e2e_concurrent_'))!.id;
    userBConceptId = concepts.find(c => c.canonical_key.startsWith('e2e_user_b_'))!.id;

    // 5. Set up schedules
    // Concept 1: Due now (due_at in the past)
    await admin.from('review_schedules').insert({
      user_id: userAId,
      concept_id: userADueConceptId,
      box_level: 1,
      interval_days: 1.0,
      due_at: new Date(Date.now() - 3600000).toISOString(), // 1 hour ago
      last_reviewed_at: new Date(Date.now() - 86400000).toISOString(), // 1 day ago
      algorithm_version: 1,
      scheduled_at: new Date(Date.now() - 86400000).toISOString(),
    });

    // Concept 2: Not due (due_at in the future)
    await admin.from('review_schedules').insert({
      user_id: userAId,
      concept_id: userANotDueConceptId,
      box_level: 2,
      interval_days: 3.0,
      due_at: new Date(Date.now() + 86400000 * 3).toISOString(), // 3 days in future
      last_reviewed_at: new Date(Date.now() - 3600000).toISOString(),
      algorithm_version: 1,
      scheduled_at: new Date(Date.now() - 3600000).toISOString(),
    });

    // Concept 4: Concurrent test concept (due now)
    await admin.from('review_schedules').insert({
      user_id: userAId,
      concept_id: userAConcurrentConceptId,
      box_level: 1,
      interval_days: 1.0,
      due_at: new Date(Date.now() - 3600000).toISOString(), // 1 hour ago
      last_reviewed_at: new Date(Date.now() - 86400000).toISOString(),
      algorithm_version: 1,
      scheduled_at: new Date(Date.now() - 86400000).toISOString(),
    });

    // Concept 5 (User B): Due now
    await admin.from('review_schedules').insert({
      user_id: userBId,
      concept_id: userBConceptId,
      box_level: 1,
      interval_days: 1.0,
      due_at: new Date(Date.now() - 3600000).toISOString(),
      last_reviewed_at: new Date(Date.now() - 86400000).toISOString(),
      algorithm_version: 1,
      scheduled_at: new Date(Date.now() - 86400000).toISOString(),
    });
  }, 45000);

  afterAll(async () => {
    // Teardown: delete events, schedules, mastery, concepts, auth users
    if (admin && userAId && userBId) {
      const userIds = [userAId, userBId];
      for (const uId of userIds) {
        await admin.from('learning_events').delete().eq('user_id', uId);
        await admin.from('review_schedules').delete().eq('user_id', uId);
        await admin.from('user_mastery').delete().eq('user_id', uId);
        await admin.from('concepts').delete().eq('user_id', uId);
        await admin.auth.admin.deleteUser(uId);
      }
    }
  }, 30000);

  // ── Case 1: Own due concept — RPC actually records event ───────────────
  it('Case 1: allows authenticated User A to review their own due concept', async () => {
    const result = await completeCardReview(
      userAClient,
      userAId,
      userADueConceptId,
      4
    );

    expect(result.alreadyApplied).toBe(false);
    expect(result.eventId).toBeDefined();
    expect(result.eventId).not.toBeNull();
    expect(result.resultingMasteryScore).toBeGreaterThan(0);
    expect(result.newBoxLevel).toBeGreaterThanOrEqual(1);

    // Verify row actually exists in learning_events table in Postgres
    const { data: events, error } = await admin
      .from('learning_events')
      .select('*')
      .eq('id', result.eventId!)
      .single();

    expect(error).toBeNull();
    expect(events).not.toBeNull();
    expect(events.user_id).toBe(userAId);
    expect(events.concept_id).toBe(userADueConceptId);
    expect(events.event_type).toBe('card_review');
    expect(events.rating).toBe(4);
  });

  // ── Case 2: Cross-user concept — DB rejects it ─────────────────────────
  it('Case 2: DB rejects reviewing another user\'s concept or impersonating another user', async () => {
    // Subcase 2a: User A attempts to review concept without having an active review schedule
    await expect(
      completeCardReview(userAClient, userAId, userBConceptId, 4)
    ).rejects.toThrow(/ineligible: no review schedule exists for this concept/i);

    // Subcase 2b: User A attempts to review User B's concept passing User B's userId (caller impersonation)
    await expect(
      completeCardReview(userAClient, userBId, userBConceptId, 4)
    ).rejects.toThrow(/unauthorized: caller does not own/i);

    // Verify 0 learning_events created for User B's concept by User A
    const { data: events } = await admin
      .from('learning_events')
      .select('id')
      .eq('concept_id', userBConceptId);

    expect(events).toHaveLength(0);
  });

  // ── Case 3: Anonymous — DB rejects it ──────────────────────────────────
  it('Case 3: DB rejects anonymous unauthenticated RPC calls', async () => {
    await expect(
      completeCardReview(anonClient, userAId, userADueConceptId, 3)
    ).rejects.toThrow(/unauthorized: caller does not own/i);
  });

  // ── Case 4: Fabricated concept — DB rejects it ─────────────────────────
  it('Case 4: DB rejects a review for a non-existent / fabricated concept UUID', async () => {
    const fabricatedConceptId = '00000000-0000-4000-a000-999999999999';

    await expect(
      completeCardReview(userAClient, userAId, fabricatedConceptId, 4)
    ).rejects.toThrow(/unauthorized: concept not found or deleted/i);
  });

  // ── Case 5: Owned but not-due concept — DB rejects it ──────────────────
  it('Case 5: DB rejects review for an owned concept that is not yet due or has no schedule', async () => {
    // 5a: Concept has future due_at
    await expect(
      completeCardReview(userAClient, userAId, userANotDueConceptId, 4)
    ).rejects.toThrow(/ineligible: review is not yet due/i);

    // 5b: Concept has no review schedule
    await expect(
      completeCardReview(userAClient, userAId, userANoScheduleConceptId, 4)
    ).rejects.toThrow(/ineligible: no review schedule exists/i);
  });

  // ── Case 6: Concurrent same concept — exactly 1 event created ─────────
  it('Case 6: concurrent completions for the same concept produce exactly one learning_event row', async () => {
    // Execute two concurrent requests against PostgreSQL
    const results = await Promise.allSettled([
      completeCardReview(userAClient, userAId, userAConcurrentConceptId, 4),
      completeCardReview(userAClient, userAId, userAConcurrentConceptId, 4),
    ]);

    const fulfilled = results.filter(
      (r): r is PromiseFulfilledResult<any> => r.status === 'fulfilled'
    );
    const rejected = results.filter(
      (r): r is PromiseRejectedResult => r.status === 'rejected'
    );

    // Exactly one call must have recorded the review
    const recorded = fulfilled.filter(r => !r.value.alreadyApplied);
    expect(recorded).toHaveLength(1);
    expect(recorded[0].value.eventId).not.toBeNull();

    // The second call is either absorbed under lock (alreadyApplied = true)
    // or rejected as not yet due if it reached DB after the first committed
    if (fulfilled.length === 2) {
      const absorbed = fulfilled.filter(r => r.value.alreadyApplied);
      expect(absorbed).toHaveLength(1);
      expect(absorbed[0].value.eventId).toBeNull();
    } else {
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason.message).toMatch(/ineligible: review is (not yet|no longer) due/i);
    }

    // Crucial: Verify database state — exactly ONE learning_events row in Postgres
    const { data: events, error } = await admin
      .from('learning_events')
      .select('id, event_type')
      .eq('user_id', userAId)
      .eq('concept_id', userAConcurrentConceptId)
      .eq('event_type', 'card_review');

    expect(error).toBeNull();
    expect(events).toHaveLength(1);
  });

  // ── Case 7: Post-lock eligibility — schedule advancement blocks second event ─
  it('Case 7: second transaction cannot create another event after schedule advances', async () => {
    // 1. First review on userADueConceptId already completed in Case 1.
    // That advanced its review_schedules row (due_at is now in the future).
    // 2. To test post-lock eligibility outside the 60-second retry absorption window,
    // we backdate or remove the recent learning event so it's not absorbed as a retry.
    await admin
      .from('learning_events')
      .update({ created_at: new Date(Date.now() - 120000).toISOString() }) // 2 minutes ago
      .eq('user_id', userAId)
      .eq('concept_id', userADueConceptId)
      .eq('event_type', 'card_review');

    // 3. Attempting another review must now fail because due_at is in the future
    await expect(
      completeCardReview(userAClient, userAId, userADueConceptId, 4)
    ).rejects.toThrow(/ineligible: review is (not yet|no longer) due/i);

    // 4. Verify no new event was inserted in Postgres
    const { data: events } = await admin
      .from('learning_events')
      .select('id')
      .eq('user_id', userAId)
      .eq('concept_id', userADueConceptId)
      .eq('event_type', 'card_review');

    expect(events).toHaveLength(1);
  });
});
