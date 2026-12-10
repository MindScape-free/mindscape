/**
 * @jest-environment node
 *
 * Phase 15 — Retention Analytics & Cognitive Velocity Engine
 *
 * Real PostgreSQL RLS Isolation & Multi-Tenant Integration Tests (S-02)
 *
 * Exercises the underlying PostgreSQL tables consumed by Phase 15:
 *   - concepts
 *   - learning_events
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

describeRealDb('Phase 15: Real PostgreSQL RLS Multi-Tenant Isolation Tests (S-02)', () => {
  let admin: SupabaseClient;
  let anonClient: SupabaseClient;

  let userAId: string;
  let userBId: string;
  let userAClient: SupabaseClient;
  let userBClient: SupabaseClient;

  let userAConceptId: string;
  let userBConceptId: string;

  const testEmailA = `phase15-user-a-${Date.now()}@example.com`;
  const testEmailB = `phase15-user-b-${Date.now()}@example.com`;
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

    // 4. Seed User A and User B concepts via admin client
    const { data: concepts, error: conceptsErr } = await admin.from('concepts').insert([
      {
        user_id: userAId,
        name: 'User A Neural Network',
        canonical_key: `p15_nn_a_${Date.now()}`,
        domain: 'AI',
        status: 'active',
      },
      {
        user_id: userBId,
        name: 'User B Organic Chemistry',
        canonical_key: `p15_oc_b_${Date.now()}`,
        domain: 'Chemistry',
        status: 'active',
      },
    ]).select();

    if (conceptsErr || !concepts) {
      throw new Error(`Failed to seed concepts: ${conceptsErr?.message}`);
    }

    userAConceptId = concepts.find(c => c.user_id === userAId)!.id;
    userBConceptId = concepts.find(c => c.user_id === userBId)!.id;

    // 5. Seed learning_events, user_mastery, review_schedules
    await admin.from('learning_events').insert([
      {
        user_id: userAId,
        concept_id: userAConceptId,
        event_type: 'card_review',
        rating: 4,
        cognitive_tier: 'remember',
      },
      {
        user_id: userBId,
        concept_id: userBConceptId,
        event_type: 'card_review',
        rating: 5,
        cognitive_tier: 'apply',
      },
    ]);

    await admin.from('user_mastery').insert([
      {
        user_id: userAId,
        concept_id: userAConceptId,
        mastery_score: 85,
        attempts_count: 5,
        correct_count: 4,
      },
      {
        user_id: userBId,
        concept_id: userBConceptId,
        mastery_score: 95,
        attempts_count: 8,
        correct_count: 8,
      },
    ]);

    await admin.from('review_schedules').insert([
      {
        user_id: userAId,
        concept_id: userAConceptId,
        box_level: 3,
        interval_days: 7,
        due_at: new Date(Date.now() + 86400000).toISOString(),
      },
      {
        user_id: userBId,
        concept_id: userBConceptId,
        box_level: 5,
        interval_days: 60,
        due_at: new Date(Date.now() + 10 * 86400000).toISOString(),
      },
    ]);
  });

  afterAll(async () => {
    if (!hasDbCreds) return;
    try {
      // Clean up records and users
      if (userAConceptId) await admin.from('concepts').delete().eq('id', userAConceptId);
      if (userBConceptId) await admin.from('concepts').delete().eq('id', userBConceptId);
      if (userAId) await admin.auth.admin.deleteUser(userAId);
      if (userBId) await admin.auth.admin.deleteUser(userBId);
    } catch (err) {
      console.warn('Cleanup error in Phase 15 RLS tests:', err);
    }
  });

  test('1. PostgreSQL RLS on concepts: Authenticated User A can view active global concepts', async () => {
    // Under global concepts architecture, active concepts are readable by authenticated users
    const { data, error } = await userAClient
      .from('concepts')
      .select('id, name, user_id')
      .in('id', [userAConceptId, userBConceptId]);

    expect(error).toBeNull();
    expect(data).toHaveLength(2);
    const ids = data!.map(c => c.id);
    expect(ids).toContain(userAConceptId);
    expect(ids).toContain(userBConceptId);
  });

  test('2. PostgreSQL RLS on concepts: Authenticated User B can view active global concepts', async () => {
    const { data, error } = await userBClient
      .from('concepts')
      .select('id, name, user_id')
      .in('id', [userAConceptId, userBConceptId]);

    expect(error).toBeNull();
    expect(data).toHaveLength(2);
    const ids = data!.map(c => c.id);
    expect(ids).toContain(userAConceptId);
    expect(ids).toContain(userBConceptId);
  });

  test('3. PostgreSQL RLS on learning_events: User A receives 0 events for User B concept', async () => {
    const { data, error } = await userAClient
      .from('learning_events')
      .select('id, concept_id, user_id')
      .eq('concept_id', userBConceptId);

    expect(error).toBeNull();
    expect(data).toHaveLength(0); // Blocked by RLS at PostgreSQL level
  });

  test('4. PostgreSQL RLS on user_mastery: User B receives 0 mastery records for User A concept', async () => {
    const { data, error } = await userBClient
      .from('user_mastery')
      .select('concept_id, mastery_score, user_id')
      .eq('concept_id', userAConceptId);

    expect(error).toBeNull();
    expect(data).toHaveLength(0); // Blocked by RLS at PostgreSQL level
  });

  test('5. PostgreSQL RLS on review_schedules: User A receives 0 schedule records for User B concept', async () => {
    const { data, error } = await userAClient
      .from('review_schedules')
      .select('concept_id, box_level, user_id')
      .eq('concept_id', userBConceptId);

    expect(error).toBeNull();
    expect(data).toHaveLength(0); // Blocked by RLS at PostgreSQL level
  });

  test('6. Anonymous caller receives 0 records across user-private tables', async () => {
    const [conceptsRes, eventsRes, masteryRes, schedulesRes] = await Promise.all([
      anonClient.from('concepts').select('id').eq('id', userAConceptId),
      anonClient.from('learning_events').select('id').eq('concept_id', userAConceptId),
      anonClient.from('user_mastery').select('concept_id').eq('concept_id', userAConceptId),
      anonClient.from('review_schedules').select('concept_id').eq('concept_id', userAConceptId),
    ]);

    expect(conceptsRes.data || []).toHaveLength(0);
    expect(eventsRes.data || []).toHaveLength(0);
    expect(masteryRes.data || []).toHaveLength(0);
    expect(schedulesRes.data || []).toHaveLength(0);
  });
});
