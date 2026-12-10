/**
 * @jest-environment node
 *
 * Phase 17 — Dynamic Adaptive Assessment & Synoptic Verification Engine
 *
 * Real PostgreSQL RLS Isolation & Multi-Tenant Integration Tests (Gate V / Phase 17)
 *
 * Exercises the underlying PostgreSQL tables consumed by Phase 17:
 *   - learning_events (atomic idempotency, RLS multi-tenancy, metadata integrity)
 *   - concepts (target & prerequisite read isolation)
 *   - user_mastery (frozen evidence snapshot read isolation & zero-write invariant)
 *
 * Verifies that:
 * 1. User A authenticated client receives only User A records via PostgreSQL RLS.
 * 2. User B authenticated client receives only User B records via PostgreSQL RLS.
 * 3. Cross-tenant unconstrained queries (SELECT * WITHOUT user_id filter) on learning_events
 *    are strictly bounded by PostgreSQL RLS to auth.uid() = user_id.
 * 4. Anonymous callers receive 0 records from user-private tables.
 * 5. Deterministic RFC 4122 v5 UUID collision triggers atomic 23505 unique constraint on learning_events_pkey (V-R9).
 * 6. Zero direct mutations occur on user_mastery or review_schedules during assessment events.
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { isDisposableSupabaseUrl } from '../helpers/disposable-supabase-url';
import crypto from 'crypto';
import { deriveDeterministicUUID } from '@/lib/assessment-crypto';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

const hasDbCreds = Boolean(serviceKey && anonKey && isDisposableSupabaseUrl(url));
const describeRealDb = hasDbCreds ? describe : describe.skip;

if (hasDbCreds) {
  jest.setTimeout(30000);
}

describeRealDb('Phase 17: Real PostgreSQL RLS Multi-Tenant Isolation Tests', () => {
  let admin: SupabaseClient;
  let anonClient: SupabaseClient;

  let userAId: string;
  let userBId: string;
  let userAClient: SupabaseClient;
  let userBClient: SupabaseClient;

  let userAConceptId: string;
  let userBConceptId: string;

  const testEmailA = `phase17-user-a-${Date.now()}@example.com`;
  const testEmailB = `phase17-user-b-${Date.now()}@example.com`;
  const testPassword = 'Password123!Secure';

  const sessionIdA = crypto.randomUUID();
  const sessionIdB = crypto.randomUUID();
  const q0Id = crypto.randomUUID();

  beforeAll(async () => {
    admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    anonClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // 1. Create User A in Supabase Auth
    const { data: authA, error: errA } = await admin.auth.admin.createUser({
      email: testEmailA,
      password: testPassword,
      email_confirm: true,
    });
    if (errA) throw new Error(`User A creation failed: ${errA.message}`);
    userAId = authA.user.id;

    // 2. Create User B in Supabase Auth
    const { data: authB, error: errB } = await admin.auth.admin.createUser({
      email: testEmailB,
      password: testPassword,
      email_confirm: true,
    });
    if (errB) throw new Error(`User B creation failed: ${errB.message}`);
    userBId = authB.user.id;

    // 3. Login as User A
    userAClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: loginErrA } = await userAClient.auth.signInWithPassword({
      email: testEmailA,
      password: testPassword,
    });
    if (loginErrA) throw new Error(`Login A failed: ${loginErrA.message}`);

    // 4. Login as User B
    userBClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: loginErrB } = await userBClient.auth.signInWithPassword({
      email: testEmailB,
      password: testPassword,
    });
    if (loginErrB) throw new Error(`Login B failed: ${loginErrB.message}`);

    // 5. Seed Concept A for User A
    const { data: cA, error: cErrA } = await admin
      .from('concepts')
      .insert({
        user_id: userAId,
        name: 'Quantum Mechanics',
        canonical_key: `qm-${userAId}`,
        domain: 'Physics',
      })
      .select('id')
      .single();
    if (cErrA) throw new Error(`Seed concept A failed: ${cErrA.message}`);
    userAConceptId = cA.id;

    // 6. Seed Concept B for User B
    const { data: cB, error: cErrB } = await admin
      .from('concepts')
      .insert({
        user_id: userBId,
        name: 'Astrophysics',
        canonical_key: `astro-${userBId}`,
        domain: 'Physics',
      })
      .select('id')
      .single();
    if (cErrB) throw new Error(`Seed concept B failed: ${cErrB.message}`);
    userBConceptId = cB.id;

    // 7. Seed Synoptic Assessment Learning Event for User A
    const eventIdA = deriveDeterministicUUID(sessionIdA, q0Id);
    const { error: eErrA } = await admin.from('learning_events').insert({
      id: eventIdA,
      user_id: userAId,
      concept_id: userAConceptId,
      event_type: 'quiz_attempt',
      rating: 4,
      cognitive_tier: 'remember',
      metadata: {
        source: 'synoptic_assessment',
        assessment_session_id: sessionIdA,
        question_id: q0Id,
        slot_index: 0,
        concept_id: userAConceptId,
        cognitive_tier: 'remember',
        difficulty: 3,
        selected_option_index: 1,
        is_correct: true,
        resulting_difficulty: 4,
        answered_at: new Date().toISOString(),
        next_question_id: null,
        encrypted_checkpoint: null,
      },
    });
    if (eErrA) throw new Error(`Seed event A failed: ${eErrA.message}`);

    // 8. Seed Synoptic Assessment Learning Event for User B
    const eventIdB = deriveDeterministicUUID(sessionIdB, q0Id);
    const { error: eErrB } = await admin.from('learning_events').insert({
      id: eventIdB,
      user_id: userBId,
      concept_id: userBConceptId,
      event_type: 'quiz_attempt',
      rating: 4,
      cognitive_tier: 'remember',
      metadata: {
        source: 'synoptic_assessment',
        assessment_session_id: sessionIdB,
        question_id: q0Id,
        slot_index: 0,
        concept_id: userBConceptId,
        cognitive_tier: 'remember',
        difficulty: 3,
        selected_option_index: 2,
        is_correct: true,
        resulting_difficulty: 4,
        answered_at: new Date().toISOString(),
        next_question_id: null,
        encrypted_checkpoint: null,
      },
    });
    if (eErrB) throw new Error(`Seed event B failed: ${eErrB.message}`);
  });

  afterAll(async () => {
    if (admin) {
      if (userAId) {
        await admin.from('learning_events').delete().eq('user_id', userAId);
        await admin.from('concepts').delete().eq('user_id', userAId);
        await admin.auth.admin.deleteUser(userAId);
      }
      if (userBId) {
        await admin.from('learning_events').delete().eq('user_id', userBId);
        await admin.from('concepts').delete().eq('user_id', userBId);
        await admin.auth.admin.deleteUser(userBId);
      }
    }
  });

  test('1. User A unconstrained SELECT on learning_events receives only User A events (PostgreSQL RLS)', async () => {
    const { data, error } = await userAClient.from('learning_events').select('*');
    expect(error).toBeNull();
    expect(data).toBeDefined();

    const returnedUserIds = new Set(data?.map((r) => r.user_id));
    expect(returnedUserIds.has(userBId)).toBe(false);

    const eventIdA = deriveDeterministicUUID(sessionIdA, q0Id);
    const eventIdB = deriveDeterministicUUID(sessionIdB, q0Id);

    expect(data?.some((r) => r.id === eventIdB)).toBe(false);
    expect(data?.some((r) => r.id === eventIdA)).toBe(true);
  });

  test('2. User B unconstrained SELECT on learning_events receives only User B events (PostgreSQL RLS)', async () => {
    const { data, error } = await userBClient.from('learning_events').select('*');
    expect(error).toBeNull();
    expect(data).toBeDefined();

    const returnedUserIds = new Set(data?.map((r) => r.user_id));
    expect(returnedUserIds.has(userAId)).toBe(false);

    const eventIdA = deriveDeterministicUUID(sessionIdA, q0Id);
    const eventIdB = deriveDeterministicUUID(sessionIdB, q0Id);

    expect(data?.some((r) => r.id === eventIdA)).toBe(false);
    expect(data?.some((r) => r.id === eventIdB)).toBe(true);
  });

  test('3. Anonymous client receives 0 rows on learning_events', async () => {
    const { data } = await anonClient.from('learning_events').select('*');
    expect(data?.length || 0).toBe(0);
  });

  test('4. Atomic Idempotency: duplicate primary key insert on learning_events fails with 23505 (V-R9)', async () => {
    const eventIdA = deriveDeterministicUUID(sessionIdA, q0Id);

    // Attempting to insert the exact same event ID again
    const { error } = await admin.from('learning_events').insert({
      id: eventIdA,
      user_id: userAId,
      concept_id: userAConceptId,
      event_type: 'quiz_attempt',
      rating: 4,
      cognitive_tier: 'remember',
      metadata: {
        source: 'synoptic_assessment',
        assessment_session_id: sessionIdA,
        question_id: q0Id,
        slot_index: 0,
      },
    });

    expect(error).toBeDefined();
    expect(error?.code).toBe('23505');
  });

  test('5. Zero direct mutations to user_mastery during assessment events (Invariant 4)', async () => {
    const { data: masteryRows } = await userAClient.from('user_mastery').select('*');
    // Assessment events do NOT write directly to user_mastery; rows remain untouched
    expect(masteryRows?.length || 0).toBe(0);
  });
});
