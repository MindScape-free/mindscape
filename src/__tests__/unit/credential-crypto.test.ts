/**
 * Unit Tests for Phase 18 Credential Cryptographic Engine
 * Contracts: W-R8, W-R9, W-R10, W-R14, W-R24, W-R25, W-R28
 */

import crypto from 'crypto';
import {
  canonicalizeJson,
  derivePublicSubjectHandle,
  signCredentialClaims,
  verifyCredentialSignature,
  registerKeyForTesting,
  SignedCredentialClaims,
  ACTIVE_SIGNING_KID,
  CREDENTIAL_PUBLIC_KEY_REGISTRY,
} from '@/lib/credential-crypto';

describe('Phase 18 Credential Cryptographic Engine', () => {
  const sampleClaims: SignedCredentialClaims = {
    credentialId: '11111111-2222-3333-4444-555555555555',
    credentialType: 'synoptic_verification_badge',
    issuer: 'MindScape Autonomous Learning Engine',
    kid: ACTIVE_SIGNING_KID,
    assessmentSessionId: '66666666-7777-8888-9999-000000000000',
    targetConceptId: 'aaaaaaa1-bbbb-cccc-dddd-eeeeeeeeeeee',
    targetConceptName: 'Distributed Consensus Systems',
    verificationStatus: 'verified',
    totalQuestions: 6,
    conceptsVerifiedCount: 4,
    evidenceAsOf: '2026-09-19T12:00:00.000Z',
    issuedAt: '2026-09-19T12:05:00.000Z',
    publicSubjectHandle: 'MS-LEARNER-A1B2C3D4',
  };

  describe('RFC 8785 JSON Canonicalization Scheme (JCS) (W-R9)', () => {
    it('sorts keys lexicographically by UTF-16 code units', () => {
      const unordered = { z: 1, a: 2, m: 3, b: 4 };
      expect(canonicalizeJson(unordered)).toBe('{"a":2,"b":4,"m":3,"z":1}');
    });

    it('removes insignificant whitespace completely', () => {
      const complex = {
        title: 'Test',
        list: [1, 2, 3],
        nested: { b: 'hello', a: 'world' },
      };
      const canonical = canonicalizeJson(complex);
      expect(canonical).not.toContain(' ');
      expect(canonical).toBe('{"list":[1,2,3],"nested":{"a":"world","b":"hello"},"title":"Test"}');
    });

    it('ignores undefined object properties', () => {
      const withUndefined = { a: 1, b: undefined, c: 3 };
      expect(canonicalizeJson(withUndefined)).toBe('{"a":1,"c":3}');
    });
  });

  describe('Public Subject Handle Generation (W-R14)', () => {
    it('generates consistent, privacy-preserving pseudonyms in MS-LEARNER-XXXXXXXX format', () => {
      const handle1 = derivePublicSubjectHandle('user-uuid-12345');
      const handle2 = derivePublicSubjectHandle('user-uuid-12345');
      expect(handle1).toBe(handle2);
      expect(handle1).toMatch(/^MS-LEARNER-[0-9A-F]{8}$/);
    });

    it('generates distinct handles for distinct users without leaking user ID', () => {
      const handleA = derivePublicSubjectHandle('user-alpha');
      const handleB = derivePublicSubjectHandle('user-beta');
      expect(handleA).not.toBe(handleB);
      expect(handleA).not.toContain('alpha');
      expect(handleB).not.toContain('beta');
    });
  });

  describe('Ed25519 Signing & Verification (W-R8, W-R10)', () => {
    it('successfully signs and verifies canonical credential claims', () => {
      const signature = signCredentialClaims(sampleClaims);
      expect(typeof signature).toBe('string');
      expect(signature.length).toBeGreaterThan(30);

      const result = verifyCredentialSignature(sampleClaims, signature);
      expect(result.valid).toBe(true);
      expect(result.reason).toBeUndefined();
    });

    it('fails verification if any claim is tampered with (W-R10)', () => {
      const signature = signCredentialClaims(sampleClaims);

      // Tamper with conceptsVerifiedCount
      const tamperedCount: SignedCredentialClaims = {
        ...sampleClaims,
        conceptsVerifiedCount: 99,
      };
      expect(verifyCredentialSignature(tamperedCount, signature).valid).toBe(false);

      // Tamper with targetConceptName
      const tamperedName: SignedCredentialClaims = {
        ...sampleClaims,
        targetConceptName: 'Forged Concept Title',
      };
      expect(verifyCredentialSignature(tamperedName, signature).valid).toBe(false);

      // Tamper with verificationStatus — deliberately cast to test runtime tamper detection
      const tamperedStatus = {
        ...sampleClaims,
        verificationStatus: 'unverified',
      } as unknown as SignedCredentialClaims;
      expect(verifyCredentialSignature(tamperedStatus, signature).valid).toBe(false);
    });

    it('fails verification if signature string is corrupted', () => {
      const signature = signCredentialClaims(sampleClaims);
      const corruptedSig = Buffer.from('corrupted-invalid-signature-bytes').toString('base64');
      const result = verifyCredentialSignature(sampleClaims, corruptedSig);
      expect(result.valid).toBe(false);
    });
  });

  describe('Multi-Key Registry & Key Rotation (W-R24, W-R28)', () => {
    it('rejects verification for an unknown kid', () => {
      const unknownClaims: SignedCredentialClaims = {
        ...sampleClaims,
        kid: 'mindscape-ed25519-unknown-v999',
      };
      const result = verifyCredentialSignature(unknownClaims, 'some-signature');
      expect(result.valid).toBe(false);
      expect(result.reason).toBe('UNKNOWN_KEY');
    });

    it('rejects verification immediately if key is compromised', () => {
      const compromisedKid = 'mindscape-ed25519-2025-compromised';
      registerKeyForTesting({
        kid: compromisedKid,
        algorithm: 'Ed25519',
        publicKeyPem: CREDENTIAL_PUBLIC_KEY_REGISTRY[ACTIVE_SIGNING_KID].publicKeyPem,
        status: 'compromised',
        validFrom: '2025-01-01T00:00:00Z',
        validUntil: '2025-12-31T23:59:59Z',
        description: 'Compromised key test',
      });

      const compromisedClaims: SignedCredentialClaims = {
        ...sampleClaims,
        kid: compromisedKid,
      };
      const signature = signCredentialClaims(sampleClaims);
      const result = verifyCredentialSignature(compromisedClaims, signature);
      expect(result.valid).toBe(false);
      expect(result.reason).toBe('KEY_COMPROMISED');
    });

    it('successfully verifies historical credentials under a retired key (W-R28)', () => {
      const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      });

      const retiredKid = 'mindscape-ed25519-2024-v0';
      registerKeyForTesting({
        kid: retiredKid,
        algorithm: 'Ed25519',
        publicKeyPem: publicKey,
        status: 'retired',
        validFrom: '2024-01-01T00:00:00Z',
        validUntil: '2027-12-31T23:59:59Z',
        description: 'Retired key historical test',
      });

      const historicalClaims: SignedCredentialClaims = {
        ...sampleClaims,
        kid: retiredKid,
        issuedAt: '2024-06-15T10:00:00.000Z',
      };

      const historicalSignature = signCredentialClaims(historicalClaims, privateKey);
      const result = verifyCredentialSignature(historicalClaims, historicalSignature);
      expect(result.valid).toBe(true);
    });

    it('rejects verification if issuedAt is outside key validity window (Gate W constraint)', () => {
      const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      });

      const windowKid = 'mindscape-ed25519-window-test';
      registerKeyForTesting({
        kid: windowKid,
        algorithm: 'Ed25519',
        publicKeyPem: publicKey,
        status: 'retired',
        validFrom: '2025-01-01T00:00:00Z',
        validUntil: '2025-12-31T23:59:59Z',
        description: 'Windowed key test',
      });

      // Claim issued after validUntil
      const expiredClaims: SignedCredentialClaims = {
        ...sampleClaims,
        kid: windowKid,
        issuedAt: '2026-01-01T00:00:00.000Z',
      };
      const sig1 = signCredentialClaims(expiredClaims, privateKey);
      expect(verifyCredentialSignature(expiredClaims, sig1)).toEqual({
        valid: false,
        reason: 'KEY_EXPIRED',
      });

      // Claim issued before validFrom
      const prematureClaims: SignedCredentialClaims = {
        ...sampleClaims,
        kid: windowKid,
        issuedAt: '2024-12-31T23:59:59.000Z',
      };
      const sig2 = signCredentialClaims(prematureClaims, privateKey);
      expect(verifyCredentialSignature(prematureClaims, sig2)).toEqual({
        valid: false,
        reason: 'KEY_NOT_YET_VALID',
      });
    });
  });
});
