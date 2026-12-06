/**
 * MindScape Phase 19 — Credential Lifecycle, Discovery & Trust Layer
 *
 * TypeScript types under Gate X Revision 14 contracts (X-R1–X-R40).
 * All types are strictly derived from Phase 18's PublicVerificationResult;
 * no private scores, session IDs, or internal user UUIDs are exposed (X-R2, X-R5).
 */

// ─── Credential Portfolio ─────────────────────────────────────────────────────

/**
 * Portfolio entry returned to the authenticated owner.
 * Omits private scores and assessment session ID (W-R13, W-R14, X-R21).
 */
export interface PortfolioCredential {
  id: string;
  credentialType: string;
  targetConceptName: string;
  conceptsVerifiedCount: number;
  publicSubjectHandle: string;
  issuedAt: string;
  status: 'active' | 'revoked';
  revokedAt: string | null;
  kid: string;
}

/**
 * Full credential detail for the authenticated owner.
 * Includes revocationReason for owner (X-R18); never exposed to public callers.
 */
export interface OwnerCredentialDetail extends PortfolioCredential {
  revocationReason: string | null;
  schemaVersion: string;
}

// ─── Audit Log ────────────────────────────────────────────────────────────────

export type AuditEventType =
  | 'ISSUED'
  | 'VIEWED'
  | 'EXPORTED_PDF'
  | 'EXPORTED_JSON_LD'
  | 'SHARE_TOKEN_CREATED'
  | 'SHARE_TOKEN_USED'
  | 'REVOKED'
  | 'VERIFIED_OWNER'
  | 'QR_GENERATED';

export type AuditActor = 'OWNER' | 'SYSTEM';

/** Permitted metadata shapes per event type (X-R32). */
export type AuditMetadata =
  | Record<string, never>                                  // ISSUED, VIEWED, QR_GENERATED
  | { valid: boolean }                                     // VERIFIED_OWNER
  | { format: 'pdf' }                                      // EXPORTED_PDF
  | { format: 'json_ld' }                                  // EXPORTED_JSON_LD
  | { ttl_seconds: number; share_token_id: string }        // SHARE_TOKEN_CREATED
  | { share_token_id: string }                             // SHARE_TOKEN_USED
  | { revocation_reason_present: boolean };                // REVOKED

export interface AuditLogEntry {
  id: string;
  credentialId: string;
  credentialType: string;
  eventType: AuditEventType;
  actor: AuditActor;
  metadata: AuditMetadata;
  createdAt: string;
}

// ─── Public Verification Telemetry (X-B13, X-R35, X-R38) ──────────────────────

export type PublicVerificationAttemptResult =
  | 'valid'
  | 'invalid'
  | 'not_found'
  | 'revoked'
  | 'compromised';

export interface PublicVerificationAttemptEntry {
  id: string;
  credentialId: string | null;
  credentialType: string | null;
  result: PublicVerificationAttemptResult;
  ipHash: string | null;
  userAgentHash: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

// ─── Share Tokens ─────────────────────────────────────────────────────────────

export interface ShareToken {
  id: string;
  credentialId: string;
  expiresAt: string;
  isActive: boolean;
  /** Operational counter — not authoritative audit evidence (X-R26) */
  useCount: number;
  /** Operational field — not authoritative audit evidence (X-R26) */
  lastUsedAt: string | null;
  createdAt: string;
}

export interface CreateShareTokenInput {
  credentialId: string;
  /** Optional TTL in seconds. Min 3600 (1h), max 31536000 (365d). Default 30d (X-R29). */
  ttl_seconds?: number;
}

export interface CreateShareTokenResult {
  success: boolean;
  /** Raw token — returned exactly once, never persisted (X-R7). */
  rawToken?: string;
  shareToken?: ShareToken;
  shareUrl?: string;
  error?: string;
  code?: string;
}

export interface ResolveShareTokenResult {
  valid: boolean;
  credentialId?: string;
  error?: string;
}

// ─── JSON-LD Presentation Export (X-R31, X-B10) ───────────────────────────────

export interface MindscapeProof {
  algorithm: 'Ed25519';
  kid: string;
  signatureValue: string;
  verificationMethod: string;
  note: string;
}

export interface JsonLdPresentation {
  '@context': string[];
  type: string[];
  issuer: string;
  issuanceDate: string;
  credentialSubject: {
    id: string;
    achievement: string;
    conceptsVerified: number;
  };
  mindscapeProof: MindscapeProof;
  disclaimer: string;
}

// ─── Issuer Metadata & JWKS (X-R17, X-R23, X-R25) ─────────────────────────────

export interface IssuerMetadata {
  issuer: string;
  issuerUrl: string;
  credentialTypes: string[];
  schemaVersions: Record<string, string[]>;
  verificationEndpoint: string;
  activeKeyIds: string[];
  algorithm: string;
  canonicalization: string;
  contact: string;
  disclaimer: string;
}

export interface JwkKey {
  kty: 'OKP';
  crv: 'Ed25519';
  x: string;
  kid: string;
  use: 'sig';
  alg: 'EdDSA';
  status: 'active' | 'retired';
}

export interface JwksResponse {
  keys: JwkKey[];
}
