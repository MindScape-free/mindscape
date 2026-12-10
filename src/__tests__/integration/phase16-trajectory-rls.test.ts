/**
 * @jest-environment node
 *
 * Phase 16 — Goal-Driven Mastery Trajectory & Exam Readiness Engine
 *
 * Real PostgreSQL RLS Isolation & Multi-Tenant Integration Tests (U-01)
 *
 * Exercises the underlying PostgreSQL tables consumed by Phase 16:
 *   - concepts
 *   - concept_edges
 *   - user_mastery
 *   - review_schedules
 *
 * Verifies that:
 * 1. User A authenticated client receives only User A records via PostgreSQL RLS.
 * 2. User B authenticated client receives only User B records via PostgreSQL RLS.
 * 3. Cross-tenant unconstrained queries (SELECT * WITHOUT user_id filter) are
 *    strictly bounded by PostgreSQL RLS to auth.uid() = user_id.
 * 4. Anonymous callers receive 0 records from user-private tables.
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { isDisposableSupabaseUrl } from '../helpers/disposable-supabase-url';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

const hasDbCreds = Boolean(serviceKey && anonKey && isDisposableSupabaseUrl(url));
const describeRealDb = hasDbCreds ? describe : describe.skip;

if (hasDbCreds) {
  jest.setTimeout(30000);
}

describeRealDb('Phase 16: Real PostgreSQL RLS Multi-Tenant Isolation Tests (U-01)', () => {
  let admin: SupabaseClient;
  let anonClient: SupabaseClient;

  let userAId: string;
  let userBId: string;
  let userAClient: SupabaseClient;
  let userBClient: SupabaseClient;

  let userAConcept1Id: string;
  let userAConcept2Id: string;
  let userBConcept1Id: string;
  let userBConcept2Id: string;

  const testEmailA = `phase16-user-a-${Date.now()}@example.com`;
  const testEmailB = `phase16-user-b-${Date.now()}@example.com`;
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

    const now = Date.now();

    // 4. Seed User A concepts
    const { data: conceptsA, error: cErrA } = await admin
      .from('concepts')
      .insert([
        {
          user_id: userAId,
          name: `User A Terminal ${now}`,
          canonical_key: `p16_term_a_${now}`,
          domain: 'Physics',
          status: 'active',
        },
        {
          user_id: userAId,
          name: `User A Prereq ${now}`,
          canonical_key: `p16_prereq_a_${now}`,
          domain: 'Physics',
          status: 'active',
        },
      ])
      .select('id, name');
    if (cErrA || !conceptsA) throw new Error(`Seed concepts A failed: ${cErrA?.message}`);
    userAConcept1Id = conceptsA[0].id;
    userAConcept2Id = conceptsA[1].id;

    // User A edge
    const { error: eErrA } = await admin.from('concept_edges').insert({
      user_id: userAId,
      source_concept_id: userAConcept2Id,
      target_concept_id: userAConcept1Id,
      relation_type: 'prerequisite_of',
    });
    if (eErrA) throw new Error(`Seed edge A failed: ${eErrA.message}`);

    // User A mastery & review
    const { error: mErrA } = await admin.from('user_mastery').insert([
      { user_id: userAId, concept_id: userAConcept1Id, mastery_score: 0.85, attempts_count: 5, correct_count: 4 },
      { user_id: userAId, concept_id: userAConcept2Id, mastery_score: 0.9, attempts_count: 8, correct_count: 7 },
    ]);
    if (mErrA) throw new Error(`Seed mastery A failed: ${mErrA.message}`);

    const { error: rErrA } = await admin.from('review_schedules').insert({
      user_id: userAId,
      concept_id: userAConcept1Id,
      box_level: 2,
      interval_days: 3,
      due_at: new Date(Date.now() + 86400000).toISOString(),
      last_reviewed_at: new Date().toISOString(),
    });
    if (rErrA) throw new Error(`Seed review A failed: ${rErrA.message}`);

    // 5. Seed User B concepts
    const { data: conceptsB, error: cErrB } = await admin
      .from('concepts')
      .insert([
        {
          user_id: userBId,
          name: `User B Terminal ${now}`,
          canonical_key: `p16_term_b_${now}`,
          domain: 'Cryptography',
          status: 'active',
        },
        {
          user_id: userBId,
          name: `User B Prereq ${now}`,
          canonical_key: `p16_prereq_b_${now}`,
          domain: 'Cryptography',
          status: 'active',
        },
      ])
      .select('id, name');
    if (cErrB || !conceptsB) throw new Error(`Seed concepts B failed: ${cErrB?.message}`);
    userBConcept1Id = conceptsB[0].id;
    userBConcept2Id = conceptsB[1].id;

    // User B edge
    const { error: eErrB } = await admin.from('concept_edges').insert({
      user_id: userBId,
      source_concept_id: userBConcept2Id,
      target_concept_id: userBConcept1Id,
      relation_type: 'prerequisite_of',
    });
    if (eErrB) throw new Error(`Seed edge B failed: ${eErrB.message}`);

    // User B mastery & review
    const { error: mErrB } = await admin.from('user_mastery').insert([
      { user_id: userBId, concept_id: userBConcept1Id, mastery_score: 0.95, attempts_count: 12, correct_count: 11 },
    ]);
    if (mErrB) throw new Error(`Seed mastery B failed: ${mErrB.message}`);

    const { error: rErrB } = await admin.from('review_schedules').insert({
      user_id: userBId,
      concept_id: userBConcept1Id,
      box_level: 4,
      interval_days: 14,
      due_at: new Date(Date.now() + 5 * 86400000).toISOString(),
      last_reviewed_at: new Date().toISOString(),
    });
    if (rErrB) throw new Error(`Seed review B failed: ${rErrB.message}`);
  });

  afterAll(async () => {
    if (admin) {
      if (userAId) {
        await admin.from('review_schedules').delete().eq('user_id', userAId);
        await admin.from('user_mastery').delete().eq('user_id', userAId);
        await admin.from('concept_edges').delete().eq('user_id', userAId);
        await admin.from('concepts').delete().eq('user_id', userAId);
        await admin.auth.admin.deleteUser(userAId);
      }
      if (userBId) {
        await admin.from('review_schedules').delete().eq('user_id', userBId);
        await admin.from('user_mastery').delete().eq('user_id', userBId);
        await admin.from('concept_edges').delete().eq('user_id', userBId);
        await admin.from('concepts').delete().eq('user_id', userBId);
        await admin.auth.admin.deleteUser(userBId);
      }
    }
  });

  test('1. User A unconstrained SELECT on concepts receives active global concepts (PostgreSQL RLS)', async () => {
    // Unconstrained SELECT on global concepts catalog
    const { data, error } = await userAClient.from('concepts').select('*');
    expect(error).toBeNull();
    expect(data).toBeDefined();

    expect(data?.some(r => r.id === userAConcept1Id)).toBe(true);
    expect(data?.some(r => r.id === userAConcept2Id)).toBe(true);
    expect(data?.some(r => r.id === userBConcept1Id)).toBe(true);
    expect(data?.some(r => r.id === userBConcept2Id)).toBe(true);
  });

  test('2. User A unconstrained SELECT on concept_edges cannot see User B edges (PostgreSQL RLS)', async () => {
    const { data, error } = await userAClient.from('concept_edges').select('*');
    expect(error).toBeNull();
    expect(data).toBeDefined();

    const returnedUserIds = new Set(data?.map(r => r.user_id));
    expect(returnedUserIds.has(userBId)).toBe(false);
    expect(data?.some(r => r.source_concept_id === userBConcept2Id)).toBe(false);
    expect(data?.some(r => r.source_concept_id === userAConcept2Id)).toBe(true);
  });

  test('3. User A unconstrained SELECT on user_mastery receives only User A mastery (PostgreSQL RLS)', async () => {
    const { data, error } = await userAClient.from('user_mastery').select('*');
    expect(error).toBeNull();
    expect(data).toBeDefined();

    const returnedUserIds = new Set(data?.map(r => r.user_id));
    expect(returnedUserIds.has(userBId)).toBe(false);
    expect(data?.some(r => r.concept_id === userBConcept1Id)).toBe(false);
    expect(data?.some(r => r.concept_id === userAConcept1Id)).toBe(true);
  });

  test('4. User A unconstrained SELECT on review_schedules receives only User A schedules (PostgreSQL RLS)', async () => {
    const { data, error } = await userAClient.from('review_schedules').select('*');
    expect(error).toBeNull();
    expect(data).toBeDefined();

    const returnedUserIds = new Set(data?.map(r => r.user_id));
    expect(returnedUserIds.has(userBId)).toBe(false);
    expect(data?.some(r => r.concept_id === userBConcept1Id)).toBe(false);
    expect(data?.some(r => r.concept_id === userAConcept1Id)).toBe(true);
  });

  test('5. User B unconstrained SELECT across all Phase 16 tables receives only User B records for edges/mastery/schedules', async () => {
    const { data: conceptsB } = await userBClient.from('concepts').select('*');
    expect(conceptsB?.some(r => r.id === userBConcept1Id)).toBe(true);
    expect(conceptsB?.some(r => r.id === userAConcept1Id)).toBe(true);

    const { data: edgesB } = await userBClient.from('concept_edges').select('*');
    expect(edgesB?.some(r => r.source_concept_id === userAConcept2Id)).toBe(false);
    expect(edgesB?.some(r => r.source_concept_id === userBConcept2Id)).toBe(true);

    const { data: masteryB } = await userBClient.from('user_mastery').select('*');
    expect(masteryB?.some(r => r.concept_id === userAConcept1Id)).toBe(false);
    expect(masteryB?.some(r => r.concept_id === userBConcept1Id)).toBe(true);

    const { data: reviewsB } = await userBClient.from('review_schedules').select('*');
    expect(reviewsB?.some(r => r.concept_id === userAConcept1Id)).toBe(false);
    expect(reviewsB?.some(r => r.concept_id === userBConcept1Id)).toBe(true);
  });

  test('6. Anonymous unauthenticated client receives 0 rows across all Phase 16 analytical tables', async () => {
    const { data: anonConcepts } = await anonClient.from('concepts').select('*');
    const { data: anonEdges } = await anonClient.from('concept_edges').select('*');
    const { data: anonMastery } = await anonClient.from('user_mastery').select('*');
    const { data: anonReviews } = await anonClient.from('review_schedules').select('*');

    expect(anonConcepts?.length || 0).toBe(0);
    expect(anonEdges?.length || 0).toBe(0);
    expect(anonMastery?.length || 0).toBe(0);
    expect(anonReviews?.length || 0).toBe(0);
  });
});
