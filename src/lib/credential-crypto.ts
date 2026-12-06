/**
 * MindScape Phase 18 — Synoptic Credential Cryptographic Engine
 * 
 * Cryptographic implementation under Gate W Revision 3 locked architecture:
 * - RFC 8785 JSON Canonicalization Scheme (JCS)
 * - Ed25519 Digital Signatures
 * - Multi-Key Public Key Registry supporting rotation and historical credentials (W-R24, W-R28)
 * - Cryptographic Tamper Detection (W-R10)
 * - Privacy-Preserving Subject Handles (W-R14)
 * - Fail-closed production key validation (W-R25)
 */

import crypto from 'crypto';

/**
 * Immutable claims payload passed to RFC 8785 JCS and signed with Ed25519.
 * Strictly contains NO mutable status or revocation fields (W-R26).
 */
export interface SignedCredentialClaims {
  credentialId: string;           // Server UUIDv4
  credentialType: 'synoptic_verification_badge';
  issuer: 'MindScape Autonomous Learning Engine';
  kid: string;                     // Key ID from Key Registry
  assessmentSessionId: string;     // Provenance: Phase 17 session
  targetConceptId: string;         // Historical provenance identifier
  targetConceptName: string;       // Human-readable historical claim
  verificationStatus: 'verified';  // Phase 18 eligibility assertion
  totalQuestions: number;          // Total synoptic questions answered
  conceptsVerifiedCount: number;   // Topological prerequisite count
  evidenceAsOf: string;            // Server ISO timestamp of final evidence
  issuedAt: string;                // Server ISO timestamp of issuance
  publicSubjectHandle: string;     // Pseudonymous HMAC handle (MS-LEARNER-XXXX)
}

/**
 * Mutable operational lifecycle state stored in PostgreSQL.
 */
export interface CredentialLifecycleState {
  status: 'active' | 'revoked';
  revokedAt: string | null;
  revocationReason: string | null;
}

/**
 * Publicly disclosed verification artifact returned to anonymous callers.
 * Hidden internal claims and numerical scores are omitted (W-R13, W-R14, W-R27).
 */
export interface PublicVerificationResult {
  valid: boolean;
  status: 'active' | 'revoked';
  credentialId: string;
  credentialType: string;
  targetConceptName: string;
  conceptsVerifiedCount: number;
  publicSubjectHandle: string;
  issuedAt: string;
  issuer: string;
  proof: {
    algorithm: 'Ed25519';
    kid: string;
  };
  revokedAt?: string | null;
  revocationReason?: string | null;
  error?: string;
}

export interface KeyRegistryEntry {
  kid: string;
  algorithm: 'Ed25519';
  publicKeyPem: string;
  status: 'active' | 'retired' | 'compromised';
  validFrom: string;
  validUntil?: string;
  description: string;
}

// Development/testing fallback keypair generated deterministically if environment variables are not provided
let defaultDevKeyPair: { publicKeyPem: string; privateKeyPem: string } | null = null;

function getDefaultDevKeyPair(): { publicKeyPem: string; privateKeyPem: string } {
  if (!defaultDevKeyPair) {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    defaultDevKeyPair = { publicKeyPem: publicKey, privateKeyPem: privateKey };
  }
  return defaultDevKeyPair;
}

export const ACTIVE_SIGNING_KID = 'mindscape-ed25519-2026-v1';

/**
 * Authoritative multi-key registry mapping kid to public key metadata.
 * Historical credentials remain verifiable under retired keys (W-R28).
 */
export const CREDENTIAL_PUBLIC_KEY_REGISTRY: Record<string, KeyRegistryEntry> = {
  'mindscape-ed25519-2026-v1': {
    kid: 'mindscape-ed25519-2026-v1',
    algorithm: 'Ed25519',
    publicKeyPem:
      process.env.MINDSCAPE_CREDENTIAL_PUBLIC_KEY_V1 ||
      (process.env.NODE_ENV !== 'production' ? getDefaultDevKeyPair().publicKeyPem : ''),
    status: 'active',
    validFrom: '2026-09-01T00:00:00Z',
    description: 'MindScape Initial Credential Production Key (2026)',
  },
};

/**
 * Registers or updates a key in the registry (useful for testing rotation and lifecycle states).
 */
export function registerKeyForTesting(entry: KeyRegistryEntry): void {
  CREDENTIAL_PUBLIC_KEY_REGISTRY[entry.kid] = entry;
}

/**
 * Retrieves the private key PEM for the active signing kid.
 * Fails closed in production if key is missing (W-R25).
 */
export function getActiveSigningPrivateKey(customKeyPem?: string): string {
  if (customKeyPem) {
    return customKeyPem;
  }
  const envKey = process.env.MINDSCAPE_CREDENTIAL_PRIVATE_KEY_V1;
  if (envKey) {
    return envKey;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('[credential-crypto] Fatal: MINDSCAPE_CREDENTIAL_PRIVATE_KEY_V1 is required in production.');
  }
  return getDefaultDevKeyPair().privateKeyPem;
}

/**
 * Strict RFC 8785 JSON Canonicalization Scheme (JCS).
 * Deterministically formats objects:
 * - Keys sorted by UTF-16 code units
 * - No insignificant whitespace
 * - Standard ECMAScript 6 primitive formatting
 */
export function canonicalizeJson(data: unknown): string {
  if (data === null || typeof data !== 'object') {
    return JSON.stringify(data);
  }

  if (Array.isArray(data)) {
    return '[' + data.map((item) => canonicalizeJson(item)).join(',') + ']';
  }

  const obj = data as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const serializedPairs = keys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalizeJson(obj[k])}`);

  return '{' + serializedPairs.join(',') + '}';
}

/**
 * Generates an irreversible, privacy-preserving public subject handle (W-R14).
 * Format: MS-LEARNER-<8 uppercase hex chars>
 */
export function derivePublicSubjectHandle(userId: string, salt = 'mindscape-subject-handle-salt'): string {
  const hmac = crypto.createHmac('sha256', salt);
  hmac.update(userId);
  const digest = hmac.digest('hex').slice(0, 8).toUpperCase();
  return `MS-LEARNER-${digest}`;
}

/**
 * Digitally signs canonicalized credential claims with Ed25519 (W-R8, W-R9).
 * Returns base64-encoded signature.
 */
export function signCredentialClaims(claims: SignedCredentialClaims, privateKeyPem?: string): string {
  const privateKey = getActiveSigningPrivateKey(privateKeyPem);
  const canonicalData = canonicalizeJson(claims);
  const signatureBuffer = crypto.sign(null, Buffer.from(canonicalData, 'utf8'), privateKey);
  return signatureBuffer.toString('base64');
}

/**
 * Verifies an Ed25519 signature against claims resolving the public key from claims.kid (W-R24, W-R27, W-R28).
 * Evaluates key status and validity window per Gate W constraints.
 */
export function verifyCredentialSignature(
  claims: SignedCredentialClaims,
  signatureBase64: string
): { valid: boolean; reason?: string } {
  const keyEntry = CREDENTIAL_PUBLIC_KEY_REGISTRY[claims.kid];
  if (!keyEntry) {
    return { valid: false, reason: 'UNKNOWN_KEY' };
  }

  if (keyEntry.status === 'compromised') {
    return { valid: false, reason: 'KEY_COMPROMISED' };
  }

  if (!keyEntry.publicKeyPem) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(`[credential-crypto] Fatal: Missing public key for active kid: ${claims.kid}`);
    }
    keyEntry.publicKeyPem = getDefaultDevKeyPair().publicKeyPem;
  }

  // Validity window check per Gate W implementation constraint
  const issuedDate = new Date(claims.issuedAt);
  if (isNaN(issuedDate.getTime())) {
    return { valid: false, reason: 'INVALID_ISSUED_AT' };
  }

  if (keyEntry.validFrom && issuedDate < new Date(keyEntry.validFrom)) {
    return { valid: false, reason: 'KEY_NOT_YET_VALID' };
  }

  if (keyEntry.validUntil && issuedDate > new Date(keyEntry.validUntil)) {
    return { valid: false, reason: 'KEY_EXPIRED' };
  }

  try {
    const canonicalData = canonicalizeJson(claims);
    const isValid = crypto.verify(
      null,
      Buffer.from(canonicalData, 'utf8'),
      keyEntry.publicKeyPem,
      Buffer.from(signatureBase64, 'base64')
    );

    return isValid ? { valid: true } : { valid: false, reason: 'INVALID_SIGNATURE' };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return { valid: false, reason: `VERIFICATION_ERROR: ${message}` };
  }
}
