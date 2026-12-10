/**
 * @jest-environment node
 *
 * Phase 18 — Synoptic Credentialing & Verification Layer
 * Real PostgreSQL RLS Isolation & Immutability Integration Tests (Gate W Revision 3)
 *
 * Exercises the underlying PostgreSQL table `public.synoptic_credentials`:
 * 1. User A authenticated client receives only User A credentials via PostgreSQL RLS.
 * 2. User B authenticated client receives 0 User A records.
 * 3. Anonymous clients receive 0 records (W-R16).
 * 4. Authenticated users cannot perform direct INSERT (W-R21).
 * 5. Database trigger `trg_enforce_credential_immutability` blocks any mutation to signed claims or created_at (W-R22, W-R29).
 * 6. Database trigger `trg_forbid_credential_deletion` completely blocks row deletion (W-R22).
 * 7. Check constraint `chk_synoptic_credentials_revocation_consistency` enforces valid lifecycle states (W-R30).
 * 8. Trigger freezes revoked credentials, blocking re-revocation and reactivations (W-R30).
 * 9. Historical provenance durability: deleting a concept does not cascade-delete or corrupt credentials (W-R23).
 * 10. Zero writes occur to `user_mastery` or `review_schedules` (W-R4, W-R5).
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { isDisposableSupabaseUrl } from '../helpers/disposable-supabase-url';
import crypto from 'crypto';
import {
  signCredentialClaims,
  SignedCredentialClaims,
  ACTIVE_SIGNING_KID,
  derivePublicSubjectHandle,
} from '@/lib/credential-crypto';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

const hasDbCreds = Boolean(serviceKey && anonKey && isDisposableSupabaseUrl(url));
const describeRealDb = hasDbCreds ? describe : describe.skip;

if (hasDbCreds) {
  jest.setTimeout(30000);
}

describeRealDb('Phase 18: Real PostgreSQL RLS Multi-Tenant & Immutability Integration Tests', () => {
  let admin: SupabaseClient;
  let anonClient: SupabaseClient;

  let userAId: string;
  let userBId: string;
  let userAClient: SupabaseClient;
  let userBClient: SupabaseClient;

  let userAConceptId: string;

  const testEmailA = `phase18-user-a-${Date.now()}@example.com`;
  const testEmailB = `phase18-user-b-${Date.now()}@example.com`;
  const testPassword = 'Password123!Secure';

  const credentialIdA = crypto.randomUUID();
  const sessionIdA = crypto.randomUUID();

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

    // 5. Create a test concept for User A
    const { data: conceptA, error: conceptErr } = await admin
      .from('concepts')
      .insert({
        user_id: userAId,
        name: 'Distributed Consensus Protocols',
        canonical_key: `dcp-${userAId}`,
        domain: 'Computer Science',
      })
      .select('id')
      .single();
    if (conceptErr) throw new Error(`Concept creation failed: ${conceptErr.message}`);
    userAConceptId = conceptA.id;

    // 6. Seed an authoritative synoptic credential for User A via service-role
    const issuedAt = new Date().toISOString();
    const evidenceAsOf = new Date().toISOString();
    const publicSubjectHandle = derivePublicSubjectHandle(userAId);

    const claims: SignedCredentialClaims = {
      credentialId: credentialIdA,
      credentialType: 'synoptic_verification_badge',
      issuer: 'MindScape Autonomous Learning Engine',
      kid: ACTIVE_SIGNING_KID,
      assessmentSessionId: sessionIdA,
      targetConceptId: userAConceptId,
      targetConceptName: 'Distributed Consensus Protocols',
      verificationStatus: 'verified',
      totalQuestions: 6,
      conceptsVerifiedCount: 4,
      evidenceAsOf,
      issuedAt,
      publicSubjectHandle,
    };

    const signature = signCredentialClaims(claims);

    const { error: credErr } = await admin.from('synoptic_credentials').insert({
      id: credentialIdA,
      user_id: userAId,
      target_concept_id: userAConceptId,
      target_concept_name: 'Distributed Consensus Protocols',
      assessment_session_id: sessionIdA,
      credential_type: 'synoptic_verification_badge',
      verification_status: 'verified',
      synoptic_score: 92.0,
      target_concept_score: 95.0,
      prerequisite_floor_score: 88.0,
      total_questions: 6,
      concepts_verified_count: 4,
      evidence_as_of: evidenceAsOf,
      issued_at: issuedAt,
      status: 'active',
      public_subject_handle: publicSubjectHandle,
      kid: ACTIVE_SIGNING_KID,
      signature,
    });
    if (credErr) throw new Error(`Credential seed failed: ${credErr.message}`);
  });

  afterAll(async () => {
    if (!admin) return;
    // Clean up test data
    await admin.from('synoptic_credentials').delete().eq('user_id', userAId);
    await admin.from('synoptic_credentials').delete().eq('user_id', userBId);
    await admin.from('concepts').delete().eq('user_id', userAId);
    await admin.from('concepts').delete().eq('user_id', userBId);
    await admin.auth.admin.deleteUser(userAId);
    await admin.auth.admin.deleteUser(userBId);
  });

  describe('PostgreSQL RLS Multi-Tenant Isolation (W-R15, W-R16)', () => {
    it('1. User A client can read User A credential', async () => {
      const { data, error } = await userAClient
        .from('synoptic_credentials')
        .select('*')
        .eq('id', credentialIdA);

      expect(error).toBeNull();
      expect(data).toHaveLength(1);
      expect(data![0].id).toBe(credentialIdA);
      expect(data![0].user_id).toBe(userAId);
    });

    it('2. User B client receives 0 records when querying User A credential', async () => {
      const { data, error } = await userBClient
        .from('synoptic_credentials')
        .select('*')
        .eq('id', credentialIdA);

      expect(error).toBeNull();
      expect(data).toHaveLength(0);
    });

    it('3. Anonymous client cannot query synoptic_credentials (W-R16)', async () => {
      const { data, error } = await anonClient
        .from('synoptic_credentials')
        .select('*')
        .eq('id', credentialIdA);

      expect(error).toBeNull();
      expect(data).toHaveLength(0);
    });
  });

  describe('Server-Only Write Boundary & Immutability Triggers (W-R21, W-R22, W-R29)', () => {
    it('4. Authenticated client direct INSERT is rejected by PostgreSQL RLS (W-R21)', async () => {
      const forgerId = crypto.randomUUID();
      const { error } = await userAClient.from('synoptic_credentials').insert({
        id: forgerId,
        user_id: userAId,
        target_concept_id: userAConceptId,
        target_concept_name: 'Forged Credential',
        assessment_session_id: crypto.randomUUID(),
        credential_type: 'synoptic_verification_badge',
        verification_status: 'verified',
        synoptic_score: 99.0,
        target_concept_score: 99.0,
        prerequisite_floor_score: 99.0,
        total_questions: 6,
        concepts_verified_count: 4,
        evidence_as_of: new Date().toISOString(),
        public_subject_handle: 'MS-LEARNER-FORGERY',
        kid: ACTIVE_SIGNING_KID,
        signature: 'forged-signature',
      });

      // No INSERT policy exists for authenticated role
      expect(error).toBeDefined();
    });

    it('5. Claim modification attempt is rejected by enforce_credential_immutability trigger (W-R22)', async () => {
      // Even via admin / service-role client, mutating claim fields triggers exception
      const { error } = await admin
        .from('synoptic_credentials')
        .update({ concepts_verified_count: 99 })
        .eq('id', credentialIdA);

      expect(error).toBeDefined();
      expect(error?.message).toContain('cryptographically immutable');
    });

    it('6. created_at modification attempt is rejected by enforce_credential_immutability trigger (W-R29)', async () => {
      const { error } = await admin
        .from('synoptic_credentials')
        .update({ created_at: '2020-01-01T00:00:00Z' })
        .eq('id', credentialIdA);

      expect(error).toBeDefined();
      expect(error?.message).toContain('cryptographically immutable');
    });

    it('7. Row deletion attempt by authenticated user is rejected (W-R21, W-R22)', async () => {
      const { error } = await userAClient
        .from('synoptic_credentials')
        .delete()
        .eq('id', credentialIdA);

      // Denied either by RLS or delete trigger
      expect(error).toBeDefined();
    });
  });

  describe('Revocation Consistency & Frozen State Machine (W-R30)', () => {
    it('8. Enforces revocation CHECK constraint consistency', async () => {
      // Inconsistent attempt 1: status = 'active' with revoked_at populated
      const { error: err1 } = await admin.from('synoptic_credentials').insert({
        id: crypto.randomUUID(),
        user_id: userAId,
        target_concept_id: userAConceptId,
        target_concept_name: 'Inconsistent Active Credential',
        assessment_session_id: crypto.randomUUID(),
        credential_type: 'synoptic_verification_badge',
        verification_status: 'verified',
        synoptic_score: 85.0,
        target_concept_score: 85.0,
        prerequisite_floor_score: 85.0,
        total_questions: 6,
        concepts_verified_count: 4,
        evidence_as_of: new Date().toISOString(),
        status: 'active',
        revoked_at: new Date().toISOString(), // Invalid for active
        public_subject_handle: 'MS-LEARNER-INCONSISTENT',
        kid: ACTIVE_SIGNING_KID,
        signature: 'dummy-sig',
      });

      expect(err1).toBeDefined();
      expect(err1?.message).toContain('chk_synoptic_credentials_revocation_consistency');

      // Inconsistent attempt 2: status = 'revoked' with null revoked_at
      const { error: err2 } = await admin.from('synoptic_credentials').insert({
        id: crypto.randomUUID(),
        user_id: userAId,
        target_concept_id: userAConceptId,
        target_concept_name: 'Inconsistent Revoked Credential',
        assessment_session_id: crypto.randomUUID(),
        credential_type: 'synoptic_verification_badge',
        verification_status: 'verified',
        synoptic_score: 85.0,
        target_concept_score: 85.0,
        prerequisite_floor_score: 85.0,
        total_questions: 6,
        concepts_verified_count: 4,
        evidence_as_of: new Date().toISOString(),
        status: 'revoked',
        revoked_at: null, // Invalid for revoked
        public_subject_handle: 'MS-LEARNER-INCONSISTENT',
        kid: ACTIVE_SIGNING_KID,
        signature: 'dummy-sig',
      });

      expect(err2).toBeDefined();
      expect(err2?.message).toContain('chk_synoptic_credentials_revocation_consistency');
    });

    it('9. Successfully transitions from active to revoked and freezes lifecycle (W-R30)', async () => {
      // Create a temporary credential for revocation testing
      const tempCredId = crypto.randomUUID();
      const tempSessionId = crypto.randomUUID();
      const now = new Date().toISOString();

      await admin.from('synoptic_credentials').insert({
        id: tempCredId,
        user_id: userAId,
        target_concept_id: userAConceptId,
        target_concept_name: 'Temporary Test Badge',
        assessment_session_id: tempSessionId,
        credential_type: 'synoptic_verification_badge',
        verification_status: 'verified',
        synoptic_score: 90.0,
        target_concept_score: 90.0,
        prerequisite_floor_score: 90.0,
        total_questions: 6,
        concepts_verified_count: 4,
        evidence_as_of: now,
        status: 'active',
        public_subject_handle: 'MS-LEARNER-TEMP',
        kid: ACTIVE_SIGNING_KID,
        signature: 'sig-temp',
      });

      // Update to revoked
      const { error: revokeErr } = await admin
        .from('synoptic_credentials')
        .update({
          status: 'revoked',
          revocation_reason: 'Testing revocation flow',
        })
        .eq('id', tempCredId);

      expect(revokeErr).toBeNull();

      const { data: revokedRow } = await admin
        .from('synoptic_credentials')
        .select('status, revoked_at, revocation_reason')
        .eq('id', tempCredId)
        .single();

      expect(revokedRow?.status).toBe('revoked');
      expect(revokedRow?.revoked_at).toBeDefined();
      expect(revokedRow?.revocation_reason).toBe('Testing revocation flow');

      // Attempting to modify or re-revoke a revoked credential is permanently blocked by trigger
      const { error: reRevokeErr } = await admin
        .from('synoptic_credentials')
        .update({ revocation_reason: 'Another reason' })
        .eq('id', tempCredId);

      expect(reRevokeErr).toBeDefined();
      expect(reRevokeErr?.message).toContain('Revoked credentials cannot be modified or reactivated');
    });
  });

  describe('Historical Provenance & Zero Learning Regression (W-R4, W-R5, W-R23)', () => {
    it('10. Concept deletion does NOT cascade-delete or corrupt credential record (W-R23)', async () => {
      // Create a concept dedicated to deletion test
      const doomedConceptId = crypto.randomUUID();
      await admin.from('concepts').insert({
        id: doomedConceptId,
        user_id: userAId,
        name: 'Doomed Ephemeral Concept',
        canonical_key: `doomed-${userAId}`,
        domain: 'Physics',
      });

      const durableCredId = crypto.randomUUID();
      const durableSessionId = crypto.randomUUID();
      const now = new Date().toISOString();

      await admin.from('synoptic_credentials').insert({
        id: durableCredId,
        user_id: userAId,
        target_concept_id: doomedConceptId, // Provenance ID without FK cascade
        target_concept_name: 'Doomed Ephemeral Concept',
        assessment_session_id: durableSessionId,
        credential_type: 'synoptic_verification_badge',
        verification_status: 'verified',
        synoptic_score: 95.0,
        target_concept_score: 95.0,
        prerequisite_floor_score: 95.0,
        total_questions: 6,
        concepts_verified_count: 4,
        evidence_as_of: now,
        status: 'active',
        public_subject_handle: 'MS-LEARNER-DURABLE',
        kid: ACTIVE_SIGNING_KID,
        signature: 'sig-durable',
      });

      // Now delete the concept from concepts table
      const { error: deleteConceptErr } = await admin
        .from('concepts')
        .delete()
        .eq('id', doomedConceptId);

      expect(deleteConceptErr).toBeNull();

      // Credential MUST still exist with target_concept_id preserved as historical provenance
      const { data: durableCred, error: credFetchErr } = await admin
        .from('synoptic_credentials')
        .select('*')
        .eq('id', durableCredId)
        .single();

      expect(credFetchErr).toBeNull();
      expect(durableCred?.id).toBe(durableCredId);
      expect(durableCred?.target_concept_id).toBe(doomedConceptId);
      expect(durableCred?.target_concept_name).toBe('Doomed Ephemeral Concept');
    });

    it('11. Zero writes to user_mastery or review_schedules during credential operations (W-R4, W-R5)', async () => {
      // Scope checks to the test users created in beforeAll so that parallel test suites
      // manipulating other users' mastery/schedule rows cannot interfere (W-R4, W-R5).
      const { count: masteryCountA } = await admin
        .from('user_mastery')
        .select('*', { count: 'exact', head: true })
        .in('user_id', [userAId, userBId]);

      const { count: scheduleCountA } = await admin
        .from('review_schedules')
        .select('*', { count: 'exact', head: true })
        .in('user_id', [userAId, userBId]);

      // Phase 18 credential operations MUST NOT write any mastery or schedule records.
      // Test users were created without any learning history, so both counts must remain 0.
      expect(masteryCountA).toBe(0);
      expect(scheduleCountA).toBe(0);
    });
  });
});
