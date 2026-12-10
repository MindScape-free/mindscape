# Phase 20 — External Credential Consumption, Presentation & Attestation Layer

## Current checkout status

This is a **proposed design**, not a feature, API contract, or deployment runbook. No matching Phase 20 migration or external verification route was found in the current checkout. [Phase 18 credential SQL](../supabase/migrations/20260920000001_p18_synoptic_credentials.sql) and [Phase 19 trust SQL](../supabase/migrations/20260920000002_p19_credential_trust.sql) are separate repository artifacts; their presence does not prove they are deployed. Preserve the specification below as historical design material.


## Gate Y Revision 4

| Field            | Value                                              |
| ---------------- | -------------------------------------------------- |
| **Status**       | Design Specification (Not yet implemented in `supabase/migrations/` or `src/`) — Rev4 (Resolves Y-B20 through Y-B37) |
| **Date**         | 2026-09-20                                         |
| **Gate**         | Gate Y                                             |
| **Planned Migration** | 41 (`20260921000001_p20_external_verification.sql` — planned, not yet created) |
| **Upstream**     | Phase 18 (Gate W, Migration 39) — Implemented      |
|                  | Phase 19 (Gate X, Migration 40) — Implemented      |
| **Downstream**   | None                                               |
| **Invariants**   | Phase 20 is downstream-only. Zero ALTER TABLE or DROP on Migration 39 or 40 objects. |

---

## Table of Contents

1. [Authority Separation](#1-authority-separation)
2. [Migration 41 Schema — 9 Tables](#2-migration-41-schema--9-tables)
3. [Holder Binding Model (Y-B20 Resolution)](#3-holder-binding-model-y-b20-resolution)
4. [Presentation Challenge Protocol](#4-presentation-challenge-protocol)
5. [Proof-of-Possession Verification Algorithm](#5-proof-of-possession-verification-algorithm)
6. [Challenge Expiry Enforcement (Y-B21 Resolution)](#6-challenge-expiry-enforcement-y-b21-resolution)
7. [Challenge Consumption Ordering (Y-B22 Resolution)](#7-challenge-consumption-ordering-y-b22-resolution)
8. [Challenge Verifier Binding (Y-B23 Resolution)](#8-challenge-verifier-binding-y-b23-resolution)
9. [Webhook Outbox Sequence Allocation (Y-B24 Resolution)](#9-webhook-outbox-sequence-allocation-y-b24-resolution)
10. [Webhook Encryption Envelope (Y-B26 Resolution)](#10-webhook-encryption-envelope-y-b26-resolution)
11. [API-Key Verification Procedure (Y-B27 Resolution)](#11-api-key-verification-procedure-y-b27-resolution)
12. [Verification Receipt Disclosure Boundary (Y-B28 Resolution)](#12-verification-receipt-disclosure-boundary-y-b28-resolution)
13. [Offline Verification Semantics (Y-B29 Resolution)](#13-offline-verification-semantics-y-b29-resolution)
14. [Webhook Event Stream Taxonomy (Y-B30 Resolution)](#14-webhook-event-stream-taxonomy-y-b30-resolution)
15. [Holder Binding Authorization Functions (Y-B31 Resolution)](#15-holder-binding-authorization-functions-y-b31-resolution)
16. [Challenge Nonce Entropy (Y-B32 Resolution)](#16-challenge-nonce-entropy-y-b32-resolution)
17. [Webhook Sequence Fan-Out Correction (Y-B33 Resolution)](#17-webhook-sequence-fan-out-correction-y-b33-resolution)
18. [Webhook Ordering Contract (Y-B34 Resolution)](#18-webhook-ordering-contract-y-b34-resolution)
19. [Holder Binding FK Cascade Boundary (Y-B35 Resolution)](#19-holder-binding-fk-cascade-boundary-y-b35-resolution)
20. [Receipt Signing-Key Lifecycle (Y-B36 Resolution)](#20-receipt-signing-key-lifecycle-y-b36-resolution)
21. [Adversarial Test Matrix](#21-adversarial-test-matrix)
22. [Gate Y Rev4 Blocker Resolution Summary](#22-gate-y-rev4-blocker-resolution-summary)

---

## 1. Authority Separation

```
Phase 18 (Gate W)  →  Credential issuance, Ed25519 signing, immutable claims
Phase 19 (Gate X)  →  Credential lifecycle, discovery, trust, schema registry
Phase 20 (Gate Y)  →  External consumption, presentation, attestation, delivery
```

Each phase owns a distinct authority. Phase 20 MUST NOT modify Phase 18 or Phase 19 tables, triggers, or functions. All Phase 20 objects are created in Migration 41 and exist in the `public` schema.

---

## 2. Migration 41 Schema — 9 Tables

Migration 41 creates **9 isolated tables**:

| # | Table                          | Purpose                                    |
|---|--------------------------------|--------------------------------------------|
| 1 | `verifier_organizations`       | Registered external verifier organizations |
| 2 | `verifier_api_keys`            | API key credentials for verifier auth      |
| 3 | `verifier_webhook_endpoints`   | Registered webhook delivery endpoints      |
| 4 | `verifier_webhook_secrets`     | HMAC signing secrets for webhook payloads  |
| 5 | `presentation_challenges`      | Ephemeral nonce challenges for PoP         |
| 6 | `credential_webhook_events`    | Logical event record for sequence allocation |
| 7 | `verifier_webhook_outbox`      | Transactional outbox for webhook delivery  |
| 8 | `verifier_event_cursor`        | Per-endpoint delivery cursor tracking      |
| 9 | `receipt_signing_keys`         | Key registry for verification receipts     |

### 2.1 Additional Supporting Objects

| Object                                    | Type     | Purpose                              |
|-------------------------------------------|----------|---------------------------------------|
| `credential_holder_bindings`              | Table    | Holder key → credential binding       |
| `credential_webhook_sequences`            | Table    | Per-credential sequence allocator     |
| `system_event_sequences`                  | Table    | System event sequence allocator       |
| `consume_presentation_challenge()`        | Function | Atomic challenge consumption          |
| `allocate_webhook_sequence()`             | Function | Transactional sequence allocation     |
| `bind_holder_key()`                       | Function | Authoritative holder binding creation |
| `revoke_holder_binding()`                 | Function | Authoritative holder binding revoker  |
| `ingest_credential_event()`               | Function | Webhook sequence fan-out allocator    |

---

## 3. Holder Binding Model (Y-B20 Resolution)

### 3.1 Problem Statement

Rev2's PoP verified that the presenter possesses *some* Ed25519 private key, but nothing bound that key to the credential. An attacker with a copy of a valid credential could generate an arbitrary keypair, sign a presentation, and pass verification.

### 3.2 Design Decision: Registered Holder Binding (Option B)

Phase 18 is locked. The `synoptic_credentials` table and `SignedCredentialClaims` interface cannot be modified. Therefore, Phase 20 defines a **separate authoritative binding table** that maps credentials to their holder public keys.

### 3.3 `credential_holder_bindings` Table

```sql
CREATE TABLE IF NOT EXISTS public.credential_holder_bindings (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    credential_id     UUID NOT NULL
                      REFERENCES public.synoptic_credentials(id),
    holder_key_thumbprint TEXT NOT NULL,  -- RFC 7638 JWK Thumbprint (SHA-256, base64url)
    holder_public_key_jwk JSONB NOT NULL, -- Ed25519 JWK { kty: 'OKP', crv: 'Ed25519', x: '...' }
    bound_by          UUID NOT NULL REFERENCES auth.users(id),
    bound_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    status            TEXT NOT NULL DEFAULT 'active'
                      CHECK (status IN ('active', 'revoked')),
    revoked_at        TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT chk_holder_binding_revocation CHECK (
        (status = 'active' AND revoked_at IS NULL) OR
        (status = 'revoked' AND revoked_at IS NOT NULL)
    )
);

-- Partial unique index: exactly one active binding per credential.
-- Revoked bindings are preserved for audit trail (rebinding support).
CREATE UNIQUE INDEX uq_holder_bindings_active_credential
    ON public.credential_holder_bindings(credential_id)
    WHERE status = 'active';

CREATE INDEX idx_holder_bindings_credential ON public.credential_holder_bindings(credential_id);
CREATE INDEX idx_holder_bindings_thumbprint ON public.credential_holder_bindings(holder_key_thumbprint);
```

### 3.4 Binding Authority

| Operation        | Authority                                                    |
|------------------|--------------------------------------------------------------|
| **Create**       | Authenticated credential owner via `bind_holder_key()` only |
| **Revoke**       | Credential owner only via `revoke_holder_binding()` only    |
| **Rebind**       | Owner revokes existing binding, then creates a new one       |
| **Query**        | Service role only (verifiers never see the binding table)    |
| **Direct DML**   | **PROHIBITED** — no authenticated INSERT/UPDATE/DELETE       |

> Full `SECURITY DEFINER` function definitions and RLS policies are specified in [Section 15](#15-holder-binding-authorization-functions-y-b31-resolution).

### 3.5 Binding Lifecycle

```
credential issued (Phase 18)
        ↓
owner generates Ed25519 holder keypair (client-side)
        ↓
owner submits holder public key JWK to bind_holder_key()
        ↓
server validates:
  - credential exists and is owned by caller
  - credential status is 'active'
  - no active binding already exists for this credential
  - JWK is valid Ed25519 with kty='OKP', crv='Ed25519'
        ↓
server computes RFC 7638 JWK Thumbprint (SHA-256, base64url)
        ↓
INSERT into credential_holder_bindings
        ↓
binding is now active
```

### 3.6 Rebinding Protocol

```
owner calls revoke_holder_binding(credentialId)
        ↓
UPDATE credential_holder_bindings SET status = 'revoked', revoked_at = now()
WHERE credential_id = $1 AND bound_by = auth.uid() AND status = 'active'
        ↓
owner calls bind_holder_key(credentialId, newJwk)
        ↓
new binding created (previous revoked binding preserved for audit)
```

### 3.7 What PoP Now Proves

With holder binding in place, the verification proves:

> "The presenter possesses the private key corresponding to the public key that the credential owner explicitly bound to this credential."

This is a meaningful proof of authority, not merely proof of holding an arbitrary key.

---

## 4. Presentation Challenge Protocol

### 4.1 Challenge Request

Verifiers request a challenge by calling:

```
POST /api/v1/presentations/challenges
Authorization: Bearer <api_key>
Content-Type: application/json

{
  "audience": "https://employer.example.com",
  "credentialId": "<target_credential_id>"
}
```

### 4.2 Challenge Structure

The server generates and stores:

```sql
INSERT INTO presentation_challenges (
    nonce,
    verifier_id,
    verifier_org_id,
    audience,
    credential_id,
    issued_at,
    expires_at
) VALUES (
    gen_random_uuid()::text,       -- cryptographic nonce
    $api_key_verifier_id,          -- from authenticated API key
    $api_key_org_id,               -- organization identity
    $audience,                     -- verifier-declared audience
    $credential_id,                -- target credential
    now(),                         -- server-authoritative issuance
    now() + interval '5 minutes'   -- server-authoritative expiry
);
```

### 4.3 Challenge Response

```json
{
  "nonce": "b3f8a1c2-...",
  "audience": "https://employer.example.com",
  "credentialId": "c7d9e4f1-...",
  "issuedAt": "2026-09-20T10:00:00.000Z",
  "expiresAt": "2026-09-20T10:05:00.000Z"
}
```

### 4.4 `presentation_challenges` Table

```sql
CREATE TABLE IF NOT EXISTS public.presentation_challenges (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nonce           TEXT NOT NULL UNIQUE,  -- 256-bit CSPRNG, base64 encoded
    verifier_id     UUID NOT NULL REFERENCES public.verifier_api_keys(id),
    verifier_org_id UUID NOT NULL REFERENCES public.verifier_organizations(id),
    audience        TEXT NOT NULL,
    credential_id   UUID NOT NULL REFERENCES public.synoptic_credentials(id),
    issued_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at      TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '5 minutes'),
    consumed_at     TIMESTAMPTZ,          -- NULL until atomically consumed
    status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'consumed', 'expired')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT chk_challenge_expiry_window CHECK (
        expires_at > issued_at AND
        expires_at <= issued_at + interval '5 minutes'
    )
);

CREATE INDEX idx_challenges_nonce ON public.presentation_challenges(nonce);
CREATE INDEX idx_challenges_expires ON public.presentation_challenges(expires_at)
    WHERE status = 'pending';
```

---

## 5. Proof-of-Possession Verification Algorithm

### 5.1 Presentation Envelope

```typescript
interface VerifiablePresentation {
  credential: SignedCredentialClaims;
  credentialSignature: string;          // base64 Ed25519 signature from Phase 18
  holderProof: {
    holderKeyThumbprint: string;        // RFC 7638 JWK Thumbprint (SHA-256, base64url)
    challenge: {
      nonce: string;
      audience: string;
      credentialId: string;
      issuedAt: string;                 // ISO 8601
      expiresAt: string;               // ISO 8601
    };
    signatureValue: string;             // base64 Ed25519 signature over canonical proof payload
  };
}
```

### 5.2 Holder Proof Payload Construction

The holder signs a canonical JSON payload using RFC 8785 JCS:

```typescript
const proofPayload = canonicalizeJson({
  holderKeyThumbprint: binding.holder_key_thumbprint,
  nonce: challenge.nonce,
  audience: challenge.audience,
  credentialId: credential.credentialId,
  issuedAt: challenge.issuedAt,
  expiresAt: challenge.expiresAt,
});

const holderSignature = Ed25519.sign(proofPayload, holderPrivateKey);
```

### 5.3 Normative Verification Sequence (Y-B22 Resolution)

```
1. Parse + validate envelope structure
        ↓
2. Validate challenge fields:
   a. issuedAt <= now < expiresAt                    (Y-B21)
   b. expiresAt <= issuedAt + 300 seconds            (Y-B21)
   c. expiresAt == storedChallenge.expires_at         (Y-B21)
   d. audience == storedChallenge.audience             (Y-B23)
   e. credentialId == storedChallenge.credential_id
   f. storedChallenge.status == 'pending'
        ↓
3. Resolve holder binding:
   a. SELECT * FROM credential_holder_bindings
      WHERE credential_id = $credentialId
        AND holder_key_thumbprint = $holderKeyThumbprint
        AND status = 'active'
   b. REJECT if no active binding found
        ↓
4. Verify holder proof signature:
   a. Reconstruct canonical proof payload
   b. Verify Ed25519 signature against binding.holder_public_key_jwk
   c. REJECT if signature invalid
        ↓
5. Verify Phase 18 credential signature:
   a. verifyCredentialSignature(claims, credentialSignature)
   b. REJECT if signature invalid or key compromised
        ↓
6. ATOMically consume challenge:
   a. consume_presentation_challenge(nonce, verifier_id, verifier_org_id, audience)
   b. REJECT if challenge already consumed (concurrent duplicate)
        ↓
7. Check credential lifecycle status (realtime if available)
        ↓
8. Return verification receipt
```

**Critical ordering rationale (Y-B22):** Challenge consumption occurs AFTER all cryptographic verification. This prevents an attacker from burning a legitimate challenge by submitting a forged presentation with a valid nonce.

---

## 6. Challenge Expiry Enforcement (Y-B21 Resolution)

### 6.1 Problem Statement

Rev2 checked `issuedAt` freshness but did not explicitly verify that the submitted `expiresAt` matches the server-stored expiry or that the current time is before expiration.

### 6.2 Normative Requirements

The verifier MUST enforce all of:

```
R1: issuedAt <= now
R2: now < expiresAt
R3: expiresAt <= issuedAt + 300 seconds
R4: presentation.challenge.expiresAt == storedChallenge.expires_at
R5: presentation.challenge.issuedAt == storedChallenge.issued_at
```

### 6.3 Implementation

```typescript
function validateChallengeExpiry(
  presentation: VerifiablePresentation,
  storedChallenge: StoredChallenge
): { valid: boolean; reason?: string } {
  const now = Date.now();
  const issuedAt = Date.parse(presentation.holderProof.challenge.issuedAt);
  const expiresAt = Date.parse(presentation.holderProof.challenge.expiresAt);
  const storedExpiresAt = Date.parse(storedChallenge.expires_at);
  const storedIssuedAt = Date.parse(storedChallenge.issued_at);

  if (issuedAt > now) {
    return { valid: false, reason: 'CHALLENGE_NOT_YET_VALID' };
  }
  if (now >= expiresAt) {
    return { valid: false, reason: 'CHALLENGE_EXPIRED' };
  }
  if (expiresAt - issuedAt > 300_000) {
    return { valid: false, reason: 'CHALLENGE_WINDOW_EXCEEDS_MAX' };
  }
  if (expiresAt !== storedExpiresAt) {
    return { valid: false, reason: 'CHALLENGE_EXPIRY_MISMATCH' };
  }
  if (issuedAt !== storedIssuedAt) {
    return { valid: false, reason: 'CHALLENGE_ISSUED_AT_MISMATCH' };
  }

  return { valid: true };
}
```

---

## 7. Challenge Consumption Ordering (Y-B22 Resolution)

### 7.1 Problem Statement

Rev2 consumed the challenge before verifying the holder signature and credential, allowing a DoS vector where attackers burn legitimate challenges with forged presentations.

### 7.2 Normative Protocol

Challenge consumption MUST be the **last mutation** in the verification sequence, occurring only after all of:

- Envelope parsing
- Challenge field validation (including expiry)
- Holder binding resolution
- Holder proof signature verification
- Phase 18 credential signature verification

### 7.3 Atomic Consumption Function

```sql
CREATE OR REPLACE FUNCTION public.consume_presentation_challenge(
    p_nonce        TEXT,
    p_verifier_id  UUID,
    p_org_id       UUID,
    p_audience     TEXT
)
RETURNS TABLE (
    challenge_id     UUID,
    credential_id    UUID,
    consumed         BOOLEAN,
    failure_reason   TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_challenge RECORD;
BEGIN
    -- Atomic SELECT FOR UPDATE SKIP LOCKED prevents concurrent consumption
    SELECT pc.id, pc.credential_id, pc.status, pc.expires_at,
           pc.verifier_id, pc.verifier_org_id, pc.audience
    INTO v_challenge
    FROM public.presentation_challenges pc
    WHERE pc.nonce = p_nonce
    FOR UPDATE SKIP LOCKED;

    IF v_challenge IS NULL THEN
        RETURN QUERY SELECT NULL::UUID, NULL::UUID, false, 'CHALLENGE_NOT_FOUND'::TEXT;
        RETURN;
    END IF;

    IF v_challenge.status != 'pending' THEN
        RETURN QUERY SELECT v_challenge.id, v_challenge.credential_id,
                     false, 'CHALLENGE_ALREADY_CONSUMED'::TEXT;
        RETURN;
    END IF;

    IF v_challenge.expires_at <= now() THEN
        UPDATE public.presentation_challenges
        SET status = 'expired'
        WHERE id = v_challenge.id;

        RETURN QUERY SELECT v_challenge.id, v_challenge.credential_id,
                     false, 'CHALLENGE_EXPIRED'::TEXT;
        RETURN;
    END IF;

    -- Y-B23: Verify all three binding fields
    IF v_challenge.verifier_id != p_verifier_id THEN
        RETURN QUERY SELECT v_challenge.id, v_challenge.credential_id,
                     false, 'VERIFIER_ID_MISMATCH'::TEXT;
        RETURN;
    END IF;

    IF v_challenge.verifier_org_id != p_org_id THEN
        RETURN QUERY SELECT v_challenge.id, v_challenge.credential_id,
                     false, 'VERIFIER_ORG_MISMATCH'::TEXT;
        RETURN;
    END IF;

    IF v_challenge.audience != p_audience THEN
        RETURN QUERY SELECT v_challenge.id, v_challenge.credential_id,
                     false, 'AUDIENCE_MISMATCH'::TEXT;
        RETURN;
    END IF;

    -- Atomically consume
    UPDATE public.presentation_challenges
    SET status = 'consumed',
        consumed_at = now()
    WHERE id = v_challenge.id
      AND status = 'pending';

    IF NOT FOUND THEN
        RETURN QUERY SELECT v_challenge.id, v_challenge.credential_id,
                     false, 'CONCURRENT_CONSUMPTION'::TEXT;
        RETURN;
    END IF;

    RETURN QUERY SELECT v_challenge.id, v_challenge.credential_id,
                 true, NULL::TEXT;
END;
$$;
```

---

## 8. Challenge Verifier Binding (Y-B23 Resolution)

### 8.1 Problem Statement

Rev2's `consume_presentation_challenge()` accepted only `p_nonce` and `p_audience`, omitting `verifier_id` from the authoritative consumption condition.

### 8.2 Resolution

The consumption function (Section 7.3) now requires **all three binding fields**:

```
consume_presentation_challenge(
    p_nonce       TEXT,
    p_verifier_id UUID,
    p_org_id      UUID,
    p_audience    TEXT
)
```

The database enforces:

```
stored.nonce       == p_nonce
stored.verifier_id == p_verifier_id
stored.verifier_org_id == p_org_id
stored.audience    == p_audience
```

All four conditions must match for consumption to succeed. This makes the database itself the enforcement boundary for verifier identity, not merely the application layer.

---

## 9. Webhook Outbox Sequence Allocation (Y-B24 Resolution)

### 9.1 Problem Statement

Rev2 required `sequence_number BIGINT NOT NULL` in the outbox but defined no mechanism for allocating that number. With multiple workers, "increment monotonically" cannot be a convention.

### 9.2 `credential_webhook_sequences` Table

```sql
CREATE TABLE IF NOT EXISTS public.credential_webhook_sequences (
    credential_id UUID PRIMARY KEY
                  REFERENCES public.synoptic_credentials(id),
    next_sequence BIGINT NOT NULL DEFAULT 1,
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

### 9.3 Authoritative Sequence Allocator

```sql
CREATE OR REPLACE FUNCTION public.allocate_webhook_sequence(
    p_credential_id UUID
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_seq BIGINT;
BEGIN
    -- Upsert with row-level lock to guarantee monotonicity
    INSERT INTO public.credential_webhook_sequences (credential_id, next_sequence, updated_at)
    VALUES (p_credential_id, 2, now())
    ON CONFLICT (credential_id)
    DO UPDATE SET
        next_sequence = credential_webhook_sequences.next_sequence + 1,
        updated_at = now()
    RETURNING next_sequence - 1 INTO v_seq;

    RETURN v_seq;
END;
$$;

ALTER FUNCTION public.allocate_webhook_sequence(UUID) OWNER TO postgres;
REVOKE EXECUTE ON FUNCTION public.allocate_webhook_sequence(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.allocate_webhook_sequence(UUID) TO service_role;
```

### 9.4 Sequence Scope

Sequence numbers are **per credential globally** — not per credential + endpoint. All webhook endpoints receiving events for the same credential observe the same monotonic sequence, enabling cross-endpoint consistency checks.

### 9.5 Outbox Insert Pattern

```sql
INSERT INTO verifier_webhook_outbox (
    credential_id,
    event_type,
    sequence_number,
    payload,
    ...
) VALUES (
    $credential_id,
    $event_type,
    allocate_webhook_sequence($credential_id),
    $payload,
    ...
);
```

This MUST execute within the same transaction as the credential lifecycle event that triggers it.

---

## 10. Webhook Encryption Envelope (Y-B26 Resolution)

### 10.1 Problem Statement

Rev2 specified AES-256-GCM encryption with `MINDSCAPE_WEBHOOK_ENCRYPTION_KEY` but defined no envelope format, IV requirements, key rotation, or failure behavior.

### 10.2 Encryption Envelope Format

```
v1:<keyId>:<base64url(iv)>:<base64url(authTag)>:<base64url(ciphertext)>
```

| Component    | Specification                              |
|--------------|--------------------------------------------|
| `v1`         | Envelope version prefix                    |
| `keyId`      | 8-character hex identifier for the encryption key |
| `iv`         | 12 bytes, cryptographically random (NIST GCM requirement) |
| `authTag`    | 16 bytes (128-bit GCM authentication tag)  |
| `ciphertext` | AES-256-GCM encrypted secret               |

### 10.3 Encryption Key Specification

| Parameter           | Value                                       |
|---------------------|---------------------------------------------|
| Algorithm           | AES-256-GCM                                 |
| Key length          | 256 bits (32 bytes)                         |
| Key encoding        | Base64 in environment variable              |
| Environment         | `MINDSCAPE_WEBHOOK_ENCRYPTION_KEY`          |
| Key ID derivation   | First 8 hex chars of SHA-256(raw key bytes) |
| IV                  | 12 bytes, `crypto.randomBytes(12)`          |
| AAD                 | `mindscape:webhook_secret:v1:<secret_id>`   |
| Auth tag length     | 128 bits                                    |

### 10.4 Key Rotation Protocol

```
1. Generate new AES-256 key
2. Set MINDSCAPE_WEBHOOK_ENCRYPTION_KEY_V2 with new key
3. Update MINDSCAPE_WEBHOOK_ENCRYPTION_KEY_ACTIVE to 'v2'
4. New secrets encrypted with v2 key
5. Existing secrets remain decryptable via v1 key
6. Key ID in envelope determines which key decrypts
7. After rotation grace period, remove v1 key
```

Multiple keys may coexist. The `keyId` field in the envelope routes to the correct decryption key.

### 10.5 Decryption Key Registry

```typescript
interface EncryptionKeyEntry {
  keyId: string;         // 8-char hex
  rawKey: Buffer;        // 32 bytes
  status: 'active' | 'retiring' | 'retired';
}

const ENCRYPTION_KEY_REGISTRY: Map<string, EncryptionKeyEntry> = new Map();
```

### 10.6 Fail-Closed Behavior

| Condition                         | Behavior                                     |
|-----------------------------------|----------------------------------------------|
| `MINDSCAPE_WEBHOOK_ENCRYPTION_KEY` missing in production | Fatal startup error |
| Key length != 32 bytes            | Fatal startup error                          |
| Unknown `keyId` during decryption | Return error, log alert, do not deliver webhook |
| GCM auth tag verification failure | Return error, log alert (potential tampering) |
| Missing `iv` or malformed envelope | Return error, do not attempt decryption       |

---

## 11. API-Key Verification Procedure (Y-B27 Resolution)

### 11.1 Key Structure

```
msk_<prefix>_<secret>

msk_    → MindScape Key fixed prefix (4 chars)
prefix  → 8-character alphanumeric routing metadata (NON-SECRET)
secret  → 32-character cryptographic random (SECRET)
```

Total key length: 45 characters (`msk_` + 8-char prefix + `_` + 32-char secret). The complete key is returned exactly once at creation and never stored, logged, or returned afterward.

### 11.2 Storage

```sql
-- verifier_api_keys stores:
key_prefix   TEXT NOT NULL,               -- 8-char routing prefix (non-secret)
key_hash     TEXT NOT NULL,               -- SHA-256(full_key) hex-encoded
```

### 11.3 Verification Procedure

```
1. Extract prefix from submitted key:
   prefix = key.slice(4, 12)   -- skip 'msk_', take 8 chars

2. Query active key by prefix:
   SELECT * FROM verifier_api_keys
   WHERE key_prefix = $prefix
     AND status = 'active'
     AND (expires_at IS NULL OR expires_at > now())
   LIMIT 2  -- detect duplicates

3. If 0 results → REJECT (UNKNOWN_KEY)
   If 2 results → REJECT (AMBIGUOUS_PREFIX), alert operations
   If 1 result:

4. Compute SHA-256 hash of submitted full key:
   computed_hash = SHA256(submitted_key).hex()

5. Constant-time comparison:
   crypto.timingSafeEqual(computed_hash, stored.key_hash)

6. If match → authenticated as stored.verifier_id
   If mismatch → REJECT (INVALID_KEY)
```

### 11.4 Edge Case Behavior

| Condition              | Behavior                                     |
|------------------------|----------------------------------------------|
| Expired key            | Rejected at step 2 query (filtered by `expires_at`) |
| Revoked key            | Rejected at step 2 query (filtered by `status = 'active'`) |
| Suspended organization | Rejected after key auth: check `verifier_organizations.status` |
| Malformed key          | Rejected before query: regex validation `^msk_[a-zA-Z0-9]{8}_[a-zA-Z0-9]{32}$` |
| Duplicate prefix       | Rejected with operations alert; never assign duplicate prefixes |
| Multiple active keys   | Each key has a unique prefix. One org may have multiple active keys with different prefixes. |

### 11.5 Normative Security Constraints

- The prefix is **non-secret routing metadata**. It appears in logs and monitoring.
- The full key (including secret portion) is **never logged, stored in plaintext, returned after creation, or included in error messages**.
- Key creation returns the full key exactly once. The client must store it securely.
- Revoked/expired keys are retained in the database for audit but excluded from authentication queries.

---

## 12. Verification Receipt Disclosure Boundary (Y-B28 Resolution)

### 12.1 Receipt Classification

Verification receipts are classified as **verifier-private** documents.

### 12.2 Intended Audience

A receipt is intended for and readable by:

- The authenticated verifier organization that submitted the presentation
- MindScape operational systems (audit, monitoring)

A receipt is NOT:

- Transferable to third parties
- Publicly verifiable
- Publishable without the credential holder's consent

### 12.3 Receipt Structure

```typescript
interface VerificationReceipt {
  receiptId: string;                     // UUID, unique per verification
  verifiedAt: string;                    // ISO 8601 server timestamp
  credentialType: string;                // e.g., 'synoptic_verification_badge'
  targetCredentialId: string;            // UUID of the verified credential
  holderKeyThumbprint: string;           // RFC 7638 thumbprint (pseudonymous)
  verificationResult: {
    cryptographicallyAuthentic: boolean; // Phase 18 signature valid
    holderProofValid: boolean;           // PoP holder signature valid
    realtimeRevocationChecked: boolean;  // Whether live status was checked
    credentialStatus: 'active' | 'revoked' | 'unknown';
  };
  challengeNonce: string;               // The consumed challenge nonce
  audience: string;                      // The verifier's declared audience
  receiptSignature: string;             // Ed25519 signature by MindScape
}
```

### 12.4 Identifier Opacity

- `targetCredentialId` is a UUID opaque to external systems. It reveals no internal structure.
- `verifierOrgId` is **excluded** from the receipt. The verifier already knows their own identity. Including it would create a correlation vector if the receipt is leaked.
- `holderKeyThumbprint` is a cryptographic hash, not a user identifier. It enables the verifier to confirm consistency across presentations but does not reveal the holder's identity.

---

## 13. Offline Verification Semantics (Y-B29 Resolution)

### 13.1 Problem Statement

Rev2 returned `valid: true` for a revoked credential verified offline. While technically defensible, consumers could misinterpret `valid` as "currently valid."

### 13.2 Normative Terminology

Phase 20 verification results use **unambiguous field names**:

```typescript
interface VerificationOutcome {
  /** True if Phase 18 Ed25519 signature is cryptographically valid */
  cryptographicallyAuthentic: boolean;

  /** True if holder PoP signature is cryptographically valid */
  holderProofValid: boolean;

  /** True if a realtime credential status check was performed */
  realtimeRevocationChecked: boolean;

  /** Current credential lifecycle status.
   *  'unknown' when realtimeRevocationChecked is false. */
  credentialStatus: 'active' | 'revoked' | 'unknown';
}
```

### 13.3 Normative Definitions

| Field                        | Meaning                                         |
|------------------------------|--------------------------------------------------|
| `cryptographicallyAuthentic` | The credential's Ed25519 signature verifies against Phase 18 public key registry. This proves the claims were signed by MindScape and have not been tampered with. It does NOT assert current validity. |
| `holderProofValid`           | The holder's Ed25519 signature over the challenge payload verifies against the bound holder key. |
| `realtimeRevocationChecked`  | Whether the verification included a live query of the credential's current lifecycle status. |
| `credentialStatus`           | The credential's lifecycle status. Returns `'unknown'` when `realtimeRevocationChecked` is `false`. |

### 13.4 Offline Scenario

A revoked credential verified offline returns:

```json
{
  "cryptographicallyAuthentic": true,
  "holderProofValid": true,
  "realtimeRevocationChecked": false,
  "credentialStatus": "unknown"
}
```

This is semantically unambiguous. The consumer knows the signature is valid but the credential's current status was not checked.

### 13.5 Normative Requirement

The field name `valid` MUST NOT be used as a top-level verification result field in Phase 20. All verification results use the four-field structure above.

---

## 14. Webhook Event Stream Taxonomy (Y-B30 Resolution)

### 14.1 Problem Statement

Rev2 defined credential events and system lifecycle events (e.g., `KEY_ROTATION_ANNOUNCED`, `SCHEMA_VERSION_DEPRECATED`) as participating in the same sequence, but the sequence contract is "monotonic per credential." System events are not credential events.

### 14.2 Stream Taxonomy

Phase 20 defines three distinct event streams with independent sequencing:

| Stream                  | Sequence Scope                | Event Types                                  |
|-------------------------|-------------------------------|----------------------------------------------|
| `credential:<id>`       | Per credential ID             | `CREDENTIAL_PRESENTED`, `CREDENTIAL_VERIFIED`, `CREDENTIAL_REVOKED`, `CREDENTIAL_STATUS_CHANGED` |
| `system:key`            | Global, monotonic             | `KEY_ROTATION_ANNOUNCED`, `KEY_ROTATION_COMPLETED`, `KEY_COMPROMISED` |
| `system:schema`         | Per credential type           | `SCHEMA_VERSION_PUBLISHED`, `SCHEMA_VERSION_DEPRECATED` |

### 14.3 Outbox Structure

```sql
CREATE TABLE IF NOT EXISTS public.verifier_webhook_outbox (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    endpoint_id     UUID NOT NULL REFERENCES public.verifier_webhook_endpoints(id),
    stream_type     TEXT NOT NULL CHECK (stream_type IN ('credential', 'system_key', 'system_schema')),
    stream_key      TEXT NOT NULL,       -- credential:<uuid> or 'global' or <credential_type>
    event_type      TEXT NOT NULL,
    sequence_number BIGINT NOT NULL,
    payload         JSONB NOT NULL,
    status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'delivering', 'delivered', 'failed', 'dead_letter')),
    attempts        SMALLINT NOT NULL DEFAULT 0,
    max_attempts    SMALLINT NOT NULL DEFAULT 5,
    next_retry_at   TIMESTAMPTZ,
    locked_until    TIMESTAMPTZ,         -- pessimistic delivery lock
    delivered_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT uq_outbox_stream_sequence UNIQUE (endpoint_id, stream_type, stream_key, sequence_number)
);

CREATE INDEX idx_outbox_delivery ON public.verifier_webhook_outbox (status, next_retry_at)
    WHERE status IN ('pending', 'failed');
CREATE INDEX idx_outbox_endpoint ON public.verifier_webhook_outbox (endpoint_id, stream_type, stream_key, sequence_number);
```

### 14.4 Sequence Allocation Per Stream

Credential stream sequences use `allocate_webhook_sequence()` (Section 9.3).

System streams use separate counters:

```sql
CREATE TABLE IF NOT EXISTS public.system_event_sequences (
    stream_type TEXT NOT NULL,
    stream_key  TEXT NOT NULL,
    next_sequence BIGINT NOT NULL DEFAULT 1,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (stream_type, stream_key)
);
```

### 14.5 Webhook Delivery Contract

- Within a single `(stream_type, stream_key)`, events are delivered **in sequence order**.
- Across different streams, no ordering is guaranteed.
- The consumer MUST use `stream_type` + `stream_key` + `sequence_number` for idempotency.
- The `verifier_event_cursor` tracks the last-delivered sequence per `(endpoint_id, stream_type, stream_key)`.

### 14.6 Delivery Lock and Retry

```
pending → locked (locked_until = now() + 30s)
        → delivering (HTTP POST in progress)
        → delivered (2xx response) | failed (non-2xx or timeout)

failed + attempts < max_attempts → pending (next_retry_at = exponential backoff)
failed + attempts >= max_attempts → dead_letter
```

Exponential backoff: `next_retry_at = now() + (30s * 2^(attempts - 1))`, capped at 1 hour.

---

## 15. Holder Binding Authorization Functions (Y-B31 Resolution)

### 15.1 Problem Statement

Rev3 defined the holder-binding lifecycle (create, revoke, rebind) and the table schema, but did not specify the authoritative server-side enforcement boundary. The functions `bind_holder_key()` and `revoke_holder_binding()` were described as owner-callable without defining their authorization logic, `SECURITY DEFINER` status, `search_path`, credential ownership checks, or RLS policies. An authenticated user could potentially bypass the intended lifecycle if table privileges or RLS are implemented incorrectly.

### 15.2 Table Privileges

```sql
-- No direct DML on credential_holder_bindings from authenticated role
REVOKE ALL ON public.credential_holder_bindings FROM authenticated;
REVOKE ALL ON public.credential_holder_bindings FROM anon;

-- Service role retains full access for verification lookups
GRANT SELECT ON public.credential_holder_bindings TO service_role;
```

### 15.3 Row-Level Security

```sql
ALTER TABLE public.credential_holder_bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credential_holder_bindings FORCE ROW LEVEL SECURITY;

-- Authenticated users can only READ their own bindings (via bound_by)
CREATE POLICY holder_bindings_select_own ON public.credential_holder_bindings
    FOR SELECT TO authenticated
    USING (bound_by = auth.uid());

-- No INSERT/UPDATE/DELETE policies for authenticated role.
-- All mutations go through SECURITY DEFINER functions below.

-- Service role bypasses RLS (Supabase default)
```

### 15.4 `bind_holder_key()` — Authoritative Binding Function

```sql
CREATE OR REPLACE FUNCTION public.bind_holder_key(
    p_credential_id       UUID,
    p_holder_public_key_jwk JSONB
)
RETURNS TABLE (
    binding_id            UUID,
    holder_key_thumbprint TEXT,
    success               BOOLEAN,
    failure_reason        TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_caller_id    UUID;
    v_cred_owner   UUID;
    v_cred_status  TEXT;
    v_jwk_kty      TEXT;
    v_jwk_crv      TEXT;
    v_jwk_x        TEXT;
    v_thumbprint   TEXT;
    v_binding_id   UUID;
BEGIN
    -- 1. Resolve caller identity server-side
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        RETURN QUERY SELECT NULL::UUID, NULL::TEXT, false, 'UNAUTHENTICATED'::TEXT;
        RETURN;
    END IF;

    -- 2. Verify credential exists, is owned by caller, and is active
    SELECT sc.user_id, sc.status
    INTO v_cred_owner, v_cred_status
    FROM public.synoptic_credentials sc
    WHERE sc.id = p_credential_id;

    IF v_cred_owner IS NULL THEN
        RETURN QUERY SELECT NULL::UUID, NULL::TEXT, false, 'CREDENTIAL_NOT_FOUND'::TEXT;
        RETURN;
    END IF;

    IF v_cred_owner != v_caller_id THEN
        RETURN QUERY SELECT NULL::UUID, NULL::TEXT, false, 'NOT_CREDENTIAL_OWNER'::TEXT;
        RETURN;
    END IF;

    IF v_cred_status != 'active' THEN
        RETURN QUERY SELECT NULL::UUID, NULL::TEXT, false, 'CREDENTIAL_NOT_ACTIVE'::TEXT;
        RETURN;
    END IF;

    -- 3. Validate JWK structure: must be Ed25519
    v_jwk_kty := p_holder_public_key_jwk ->> 'kty';
    v_jwk_crv := p_holder_public_key_jwk ->> 'crv';
    v_jwk_x   := p_holder_public_key_jwk ->> 'x';

    IF v_jwk_kty IS NULL OR v_jwk_kty != 'OKP' THEN
        RETURN QUERY SELECT NULL::UUID, NULL::TEXT, false, 'INVALID_JWK_KTY'::TEXT;
        RETURN;
    END IF;

    IF v_jwk_crv IS NULL OR v_jwk_crv != 'Ed25519' THEN
        RETURN QUERY SELECT NULL::UUID, NULL::TEXT, false, 'INVALID_JWK_CRV'::TEXT;
        RETURN;
    END IF;

    IF v_jwk_x IS NULL OR length(v_jwk_x) < 32 THEN
        RETURN QUERY SELECT NULL::UUID, NULL::TEXT, false, 'INVALID_JWK_X'::TEXT;
        RETURN;
    END IF;

    -- 4. Reject extraneous JWK fields (only kty, crv, x permitted)
    IF (SELECT count(*) FROM jsonb_object_keys(p_holder_public_key_jwk)) > 3 THEN
        RETURN QUERY SELECT NULL::UUID, NULL::TEXT, false, 'JWK_EXTRANEOUS_FIELDS'::TEXT;
        RETURN;
    END IF;

    -- 5. Compute RFC 7638 JWK Thumbprint server-side
    --    Canonical form for OKP: {"crv":"Ed25519","kty":"OKP","x":"<value>"}
    --    SHA-256 hash, base64url encoded
    v_thumbprint := translate(
        encode(
            digest(
                '{"crv":"Ed25519","kty":"OKP","x":"' || v_jwk_x || '"}',
                'sha256'
            ),
            'base64'
        ),
        '+/=', '-_ '
    );
    -- Trim trailing spaces from base64url padding removal
    v_thumbprint := rtrim(v_thumbprint);

    -- 6. Check no active binding already exists (partial unique index enforces,
    --    but explicit check gives clear error message)
    IF EXISTS (
        SELECT 1 FROM public.credential_holder_bindings
        WHERE credential_id = p_credential_id AND status = 'active'
    ) THEN
        RETURN QUERY SELECT NULL::UUID, NULL::TEXT, false,
                     'ACTIVE_BINDING_ALREADY_EXISTS'::TEXT;
        RETURN;
    END IF;

    -- 7. Insert binding — caller-supplied thumbprint is IGNORED;
    --    server-computed thumbprint is the only value used
    INSERT INTO public.credential_holder_bindings (
        credential_id,
        holder_key_thumbprint,
        holder_public_key_jwk,
        bound_by,
        bound_at,
        status,
        created_at
    ) VALUES (
        p_credential_id,
        v_thumbprint,
        jsonb_build_object('kty', 'OKP', 'crv', 'Ed25519', 'x', v_jwk_x),
        v_caller_id,
        now(),
        'active',
        now()
    )
    RETURNING id INTO v_binding_id;

    RETURN QUERY SELECT v_binding_id, v_thumbprint, true, NULL::TEXT;
END;
$$;

ALTER FUNCTION public.bind_holder_key(UUID, JSONB) OWNER TO postgres;
REVOKE EXECUTE ON FUNCTION public.bind_holder_key(UUID, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bind_holder_key(UUID, JSONB) TO authenticated;
```

### 15.5 `revoke_holder_binding()` — Authoritative Revocation Function

```sql
CREATE OR REPLACE FUNCTION public.revoke_holder_binding(
    p_credential_id UUID
)
RETURNS TABLE (
    binding_id     UUID,
    revoked        BOOLEAN,
    failure_reason TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_caller_id    UUID;
    v_cred_owner   UUID;
    v_binding_id   UUID;
BEGIN
    -- 1. Resolve caller identity server-side
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        RETURN QUERY SELECT NULL::UUID, false, 'UNAUTHENTICATED'::TEXT;
        RETURN;
    END IF;

    -- 2. Verify credential ownership
    SELECT sc.user_id
    INTO v_cred_owner
    FROM public.synoptic_credentials sc
    WHERE sc.id = p_credential_id;

    IF v_cred_owner IS NULL THEN
        RETURN QUERY SELECT NULL::UUID, false, 'CREDENTIAL_NOT_FOUND'::TEXT;
        RETURN;
    END IF;

    IF v_cred_owner != v_caller_id THEN
        RETURN QUERY SELECT NULL::UUID, false, 'NOT_CREDENTIAL_OWNER'::TEXT;
        RETURN;
    END IF;

    -- 3. Atomically revoke the active binding
    UPDATE public.credential_holder_bindings
    SET status = 'revoked',
        revoked_at = now()
    WHERE credential_id = p_credential_id
      AND bound_by = v_caller_id
      AND status = 'active'
    RETURNING id INTO v_binding_id;

    IF v_binding_id IS NULL THEN
        RETURN QUERY SELECT NULL::UUID, false, 'NO_ACTIVE_BINDING'::TEXT;
        RETURN;
    END IF;

    RETURN QUERY SELECT v_binding_id, true, NULL::TEXT;
END;
$$;

ALTER FUNCTION public.revoke_holder_binding(UUID) OWNER TO postgres;
REVOKE EXECUTE ON FUNCTION public.revoke_holder_binding(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revoke_holder_binding(UUID) TO authenticated;
```

### 15.6 Authorization Enforcement Summary

| Enforcement Point | Mechanism | Authority |
|-------------------|-----------|-----------|
| Caller identity | `auth.uid()` resolved inside `SECURITY DEFINER` | Supabase Auth JWT |
| Credential ownership | `synoptic_credentials.user_id = auth.uid()` | Database join |
| Credential status | `sc.status = 'active'` check | Database query |
| JWK validation | `kty`, `crv`, `x` field checks; extraneous field rejection | Function logic |
| Thumbprint computation | Server-side SHA-256 of RFC 7638 canonical form | Function logic |
| Caller-supplied thumbprint | **Ignored** — never used | By design |
| One active binding | Partial unique index + explicit check | Database constraint |
| Direct table mutation | `REVOKE ALL` from `authenticated`/`anon` | Privilege system |
| Function access | `REVOKE FROM PUBLIC`, `GRANT TO authenticated` | Privilege system |
| `search_path` injection | Fixed `SET search_path = public, pg_catalog` | Function definition |
| Function owner | `postgres` (not application role) | `ALTER FUNCTION OWNER TO` |

---

## 16. Challenge Nonce Entropy (Y-B32 Resolution)

### 16.1 Problem Statement

Rev3 specifies the challenge nonce as cryptographically strong and implies 256-bit entropy. However, the challenge insert uses `gen_random_uuid()::text`, which produces a UUIDv4 with approximately 122 random bits — not 256 bits. This is a specification/implementation contradiction.

### 16.2 Corrected Nonce Generation

The nonce MUST be exactly 32 random bytes (256 bits) from a CSPRNG, encoded as base64url:

```sql
INSERT INTO presentation_challenges (
    nonce,
    verifier_id,
    verifier_org_id,
    audience,
    credential_id,
    issued_at,
    expires_at
) VALUES (
    encode(gen_random_bytes(32), 'base64'),  -- 256-bit CSPRNG nonce
    $api_key_verifier_id,
    $api_key_org_id,
    $audience,
    $credential_id,
    now(),
    now() + interval '5 minutes'
);
```

### 16.3 Nonce Contract

| Property | Specification |
|----------|---------------|
| Entropy source | CSPRNG (`gen_random_bytes(32)` or `crypto.randomBytes(32)`) |
| Entropy | Exactly 256 bits (32 bytes) |
| Encoding | base64url (RFC 4648 Section 5), no padding |
| Generation authority | Server-side only — never client-generated |
| Uniqueness | UNIQUE constraint on `presentation_challenges.nonce` |
| Reuse | Never reused — consumed challenges remain in table for audit |
| Format | NOT UUID-shaped; opaque base64url string, ~43 characters |

### 16.4 Application-Side Alternative

When generating nonces in the application layer (TypeScript), use:

```typescript
import { randomBytes } from 'crypto';

function generateChallengeNonce(): string {
  return randomBytes(32)
    .toString('base64url');  // RFC 4648 Section 5, no padding
}
```

The result is a 43-character base64url string representing exactly 256 bits of entropy.

---

## 17. Webhook Sequence Fan-Out Correction (Y-B33 Resolution)

### 17.1 Problem Statement

Rev3's outbox insert pattern calls `allocate_webhook_sequence()` once per outbox row. When a single credential event fans out to multiple subscribed endpoints, each endpoint row receives a different sequence number. This contradicts the stated contract that sequence numbers are per-credential globally.

### 17.2 Correct Fan-Out Architecture

The sequence MUST be allocated **once per logical credential event**, then reused for every endpoint receiving that event:

```
credential lifecycle event
        |
allocate sequence ONCE
        |
credential C1 -> sequence 7
        |
 +--------------+--------------+
 |              |              |
Endpoint A    Endpoint B    Endpoint C
seq=7         seq=7         seq=7
```

### 17.3 Event Ingestion Transaction

```sql
-- Correct pattern: allocate ONCE, fan-out to all endpoints
CREATE OR REPLACE FUNCTION public.ingest_credential_event(
    p_credential_id  UUID,
    p_event_type     TEXT,
    p_payload        JSONB,
    p_idempotency_key UUID DEFAULT NULL
)
RETURNS TABLE (
    sequence_number   BIGINT,
    endpoints_queued  INTEGER,
    success           BOOLEAN,
    failure_reason    TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_seq            BIGINT;
    v_endpoint       RECORD;
    v_count          INTEGER := 0;
    v_event_id       UUID;
BEGIN
    -- 1. Idempotency check: if this logical event was already ingested, return existing sequence
    IF p_idempotency_key IS NOT NULL THEN
        SELECT cwe.sequence_number INTO v_seq
        FROM public.credential_webhook_events cwe
        WHERE cwe.idempotency_key = p_idempotency_key
          AND cwe.credential_id = p_credential_id;

        IF v_seq IS NOT NULL THEN
            SELECT count(*) INTO v_count
            FROM public.verifier_webhook_outbox o
            WHERE o.event_id = (
                SELECT cwe.id FROM public.credential_webhook_events cwe
                WHERE cwe.idempotency_key = p_idempotency_key
                  AND cwe.credential_id = p_credential_id
            );
            RETURN QUERY SELECT v_seq, v_count, true, NULL::TEXT;
            RETURN;
        END IF;
    END IF;

    -- 2. Allocate sequence ONCE for this logical event
    v_seq := allocate_webhook_sequence(p_credential_id);

    -- 3. Record the logical event with its allocated sequence
    INSERT INTO public.credential_webhook_events (
        credential_id,
        event_type,
        sequence_number,
        payload,
        idempotency_key,
        created_at
    ) VALUES (
        p_credential_id,
        p_event_type,
        v_seq,
        p_payload,
        p_idempotency_key,
        now()
    )
    RETURNING id INTO v_event_id;

    -- 4. Fan-out: insert one outbox row per subscribed endpoint, ALL with same sequence
    FOR v_endpoint IN
        SELECT wep.id AS endpoint_id
        FROM public.verifier_webhook_endpoints wep
        WHERE wep.status = 'active'
          -- Endpoint subscription filtering logic here
          -- (e.g., endpoint subscribes to this credential's org or event type)
    LOOP
        INSERT INTO public.verifier_webhook_outbox (
            event_id,
            endpoint_id,
            stream_type,
            stream_key,
            event_type,
            sequence_number,
            payload,
            status,
            attempts,
            created_at
        ) VALUES (
            v_event_id,
            v_endpoint.endpoint_id,
            'credential',
            p_credential_id::TEXT,
            p_event_type,
            v_seq,           -- SAME sequence for every endpoint
            p_payload,
            'pending',
            0,
            now()
        );
        v_count := v_count + 1;
    END LOOP;

    RETURN QUERY SELECT v_seq, v_count, true, NULL::TEXT;
END;
$$;

ALTER FUNCTION public.ingest_credential_event(UUID, TEXT, JSONB, UUID) OWNER TO postgres;
REVOKE EXECUTE ON FUNCTION public.ingest_credential_event(UUID, TEXT, JSONB, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ingest_credential_event(UUID, TEXT, JSONB, UUID) TO service_role;
```

### 17.4 `credential_webhook_events` — Logical Event Record

```sql
CREATE TABLE IF NOT EXISTS public.credential_webhook_events (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    credential_id     UUID NOT NULL REFERENCES public.synoptic_credentials(id),
    event_type        TEXT NOT NULL,
    sequence_number   BIGINT NOT NULL,
    payload           JSONB NOT NULL,
    idempotency_key   UUID,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT uq_event_credential_sequence UNIQUE (credential_id, sequence_number),
    CONSTRAINT uq_event_idempotency UNIQUE (credential_id, idempotency_key)
);

CREATE INDEX idx_events_credential ON public.credential_webhook_events(credential_id);
```

### 17.5 Idempotent Relationship

| Field | Uniqueness Scope | Purpose |
|-------|-----------------|---------|
| `idempotency_key` | Per credential | Prevents duplicate event ingestion for the same logical event |
| `sequence_number` | Per credential | Prevents duplicate sequence allocation |
| Event → Outbox | One-to-many | One logical event produces N outbox rows (one per endpoint) |

A worker retry or duplicate audit event trigger cannot allocate a second sequence for the same logical event. The `idempotency_key` + `credential_id` unique constraint enforces this at the database level.

### 17.6 Updated Outbox Insert Pattern

The Rev3 direct-insert pattern:

```sql
-- DEPRECATED (Rev3) — DO NOT USE
INSERT INTO verifier_webhook_outbox (...) VALUES (
    ..., allocate_webhook_sequence($credential_id), ...
);
```

is replaced by:

```sql
-- Rev4 — use ingest_credential_event() exclusively
SELECT * FROM ingest_credential_event(
    $credential_id, $event_type, $payload, $idempotency_key
);
```

### 17.7 Outbox Schema Update

The `verifier_webhook_outbox` table gains an `event_id` foreign key:

```sql
-- Add to verifier_webhook_outbox definition:
event_id UUID NOT NULL REFERENCES public.credential_webhook_events(id),
```

---

## 18. Webhook Ordering Contract (Y-B34 Resolution)

### 18.1 Problem Statement

Rev3 states that events within a stream are delivered "in sequence order," but the described worker state machine does not enforce this. With multiple concurrent workers, a higher-sequence event could be delivered before a lower-sequence event.

### 18.2 Design Decision: Sequence-Aware At-Least-Once Delivery

Phase 20 provides **sequence-aware at-least-once delivery**. The producer guarantees:

1. Every event receives a monotonically increasing sequence number per stream
2. Every subscribed endpoint receives an outbox row with that sequence number
3. The sequence number is included in every webhook payload

The producer does **not** guarantee that events arrive at the consumer's HTTP endpoint in sequence order over the network.

### 18.3 Normative Contract

```
DELIVERY GUARANTEE: at-least-once, sequence-tagged
ORDERING GUARANTEE: sequence metadata is correct and monotonic
NETWORK ORDER:      NOT guaranteed — consumers MUST handle out-of-order arrival
IDEMPOTENCY:        consumers MUST deduplicate by (stream_type, stream_key, sequence_number)
```

### 18.4 Consumer Responsibilities

| Responsibility | Implementation |
|---------------|----------------|
| Reordering buffer | Consumers buffer events and process in sequence order |
| Gap detection | If sequence N+2 arrives before N+1, consumer holds N+2 |
| Idempotency | Consumer deduplicates by `(stream_type, stream_key, sequence_number)` |
| Replay request | Consumer may request replay from `verifier_event_cursor` |

### 18.5 Worker Claim Algorithm

The outbox worker uses the following claim strategy:

```sql
-- Workers claim ANY pending/failed row (no ordering enforcement on claim)
UPDATE public.verifier_webhook_outbox
SET status = 'delivering',
    locked_until = now() + interval '30 seconds'
WHERE id = (
    SELECT id FROM public.verifier_webhook_outbox
    WHERE status IN ('pending', 'failed')
      AND (locked_until IS NULL OR locked_until < now())
      AND (next_retry_at IS NULL OR next_retry_at <= now())
    ORDER BY created_at ASC
    LIMIT 1
    FOR UPDATE SKIP LOCKED
)
RETURNING *;
```

Workers do not enforce sequence ordering during claim because:

- Strict sequence-ordered claiming would head-of-line block all events behind a failing delivery
- Dead-lettered events would permanently block all subsequent events for that stream
- The sequence metadata provides sufficient information for consumers to reorder

### 18.6 Dead-Letter Behavior

| Condition | Behavior |
|-----------|----------|
| Event at sequence N fails permanently (dead-lettered) | Subsequent sequences N+1, N+2, ... are **NOT blocked** |
| Dead-lettered event | Moved to `dead_letter` status with `dead_lettered_at` timestamp |
| Consumer gap detection | Consumer detects missing sequence N via gap in received sequences |
| Replay | Consumer requests replay via cursor API; dead-lettered events are flagged in replay response |

### 18.7 Webhook Payload Ordering Metadata

Every webhook payload includes ordering metadata for consumer reconstruction:

```typescript
interface WebhookPayload {
  meta: {
    streamType: string;           // 'credential' | 'system_key' | 'system_schema'
    streamKey: string;            // credential UUID or global key
    sequenceNumber: number;       // monotonic per stream
    eventId: string;              // UUID of the logical event
    eventType: string;            // e.g., 'CREDENTIAL_REVOKED'
    timestamp: string;            // ISO 8601 server timestamp
  };
  data: Record<string, unknown>;  // event-specific payload
}
```

### 18.8 Removed Claim: In-Order Delivery

The Rev3 statement:

> "Within a single `(stream_type, stream_key)`, events are delivered in sequence order."

is **removed** from Rev4. The normative contract is now:

> "Within a single `(stream_type, stream_key)`, events are **identified** by a monotonically increasing sequence number. Consumers MUST use sequence metadata for ordering and idempotency. Network arrival order is NOT guaranteed."

---

## 19. Holder Binding FK Cascade Boundary (Y-B35 Resolution)

### 19.1 Problem Statement

The `credential_holder_bindings.credential_id` foreign key references `public.synoptic_credentials(id)`. If Phase 18 deletes a credential and the FK uses `ON DELETE CASCADE` (PostgreSQL default is `NO ACTION`), the Phase 20 binding row is mutated as a consequence of an upstream operation. This requires an explicit boundary decision because Phase 20 is downstream-only.

### 19.2 Design Decision: `ON DELETE RESTRICT` with Explicit Cleanup

```sql
credential_id UUID NOT NULL
    REFERENCES public.synoptic_credentials(id)
    ON DELETE RESTRICT
    ON UPDATE RESTRICT,
```

### 19.3 Rationale

| Option | Decision | Reason |
|--------|----------|--------|
| `ON DELETE CASCADE` | **Rejected** | Silently deletes Phase 20 audit data as side effect of Phase 18 mutation. Revoked holder-binding history is lost. |
| `ON DELETE SET NULL` | **Rejected** | `credential_id` is `NOT NULL`; binding has no meaning without a credential reference. |
| `ON DELETE NO ACTION` | **Acceptable** | Same as RESTRICT at end of transaction; less explicit. |
| `ON DELETE RESTRICT` | **Selected** | Phase 18 credential deletion is blocked if Phase 20 bindings exist. This forces explicit Phase 20 cleanup before credential deletion. |

### 19.4 Credential Deletion Protocol

When Phase 18 needs to delete a credential that has Phase 20 bindings:

```
1. Phase 20: revoke_holder_binding(credential_id)     -- status → 'revoked'
2. Phase 20: archive_holder_bindings(credential_id)   -- move to archive table or soft-delete
3. Phase 18: DELETE FROM synoptic_credentials WHERE id = $credential_id
```

This makes Phase 20 cleanup an *explicit prerequisite* rather than an implicit cascade, preserving the downstream-only authority model.

### 19.5 Boundary Statement

> Phase 20 does not initiate writes against Phase 18 or Phase 19 tables. The `ON DELETE RESTRICT` FK constraint prevents Phase 18 from deleting credentials that have Phase 20 bindings. This is an intentional authority boundary: Phase 20 operational data (holder bindings, revocation history) must be explicitly cleaned up before the upstream credential can be deleted. This preserves audit trail integrity and prevents silent data loss.

### 19.6 Updated Schema

The `credential_holder_bindings` table FK (Section 3.3) is updated:

```sql
credential_id UUID NOT NULL
    REFERENCES public.synoptic_credentials(id)
    ON DELETE RESTRICT
    ON UPDATE RESTRICT,
```

---

## 20. Receipt Signing-Key Lifecycle (Y-B36 Resolution)

### 20.1 Problem Statement

Rev3 specifies receipts as verifier-private documents signed by MindScape with Ed25519, and correctly separates the receipt signing key from Phase 18 credential signing keys. However, a production cryptographic authority requires the same lifecycle precision given to webhook secrets and Phase 18 keys: key generation, storage, rotation, retirement, and compromise response.

### 20.2 Receipt Signing Key Registry

```sql
CREATE TABLE IF NOT EXISTS public.receipt_signing_keys (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kid           TEXT NOT NULL UNIQUE,     -- Key ID (e.g., 'rsk-2026-001')
    algorithm     TEXT NOT NULL DEFAULT 'Ed25519'
                  CHECK (algorithm = 'Ed25519'),
    public_key    TEXT NOT NULL,            -- Base64url-encoded Ed25519 public key
    status        TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'retired', 'compromised')),
    valid_from    TIMESTAMPTZ NOT NULL DEFAULT now(),
    valid_until   TIMESTAMPTZ,             -- NULL = no planned retirement
    retired_at    TIMESTAMPTZ,
    compromised_at TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT chk_receipt_key_lifecycle CHECK (
        (status = 'active' AND retired_at IS NULL AND compromised_at IS NULL) OR
        (status = 'retired' AND retired_at IS NOT NULL AND compromised_at IS NULL) OR
        (status = 'compromised' AND compromised_at IS NOT NULL)
    )
);
```

### 20.3 Private Key Storage Authority

| Property | Specification |
|----------|---------------|
| Storage | Private key stored in environment variable or secret manager — **never in the database** |
| Environment variable | `MINDSCAPE_RECEIPT_SIGNING_KEY_<KID>` (e.g., `MINDSCAPE_RECEIPT_SIGNING_KEY_RSK_2026_001`) |
| Access | Available only to the receipt-signing service; not exposed to client or verifier |
| Format | Base64url-encoded Ed25519 private key (32 bytes seed) |
| At-rest encryption | Required in production (KMS-wrapped or secret manager) |

### 20.4 Key States

```
                    +-----------+
                    |  active   |
                    +-----+-----+
                          |
            +-------------+-------------+
            |                           |
      (planned rotation)         (compromise detected)
            |                           |
      +-----v-----+            +--------v--------+
      |  retired   |            |  compromised   |
      +-----------+             +----------------+
```

| State | Signing | Verification | Description |
|-------|---------|--------------|-------------|
| `active` | Yes | Yes | Current signing key. At most ONE key is active at any time. |
| `retired` | No | Yes | Previous signing key. Receipts signed during its validity period remain verifiable. |
| `compromised` | No | **Conditional** | Key integrity is suspect. See Section 20.7. |

### 20.5 Key Rotation Procedure

```
1. Generate new Ed25519 keypair
2. Register new key in receipt_signing_keys with status='active',
   valid_from = now() + overlap_period
3. Begin overlap period (recommended: 24 hours):
   - Old key: still active, still signing new receipts
   - New key: registered but not yet used for signing
4. At overlap_period end:
   - New key becomes the signing key
   - Old key: UPDATE status='retired', retired_at=now()
5. Retired key's public key remains in JWKS for verification
6. After retention period (recommended: 1 year):
   - Retired key may be removed from JWKS
   - Receipts signed by removed key are no longer independently verifiable
```

### 20.6 JWKS Publication

Receipt signing public keys are published at a well-known JWKS endpoint for receipt verification:

```
GET /.well-known/mindscape-receipt-keys.json

{
  "keys": [
    {
      "kid": "rsk-2026-001",
      "kty": "OKP",
      "crv": "Ed25519",
      "x": "<base64url public key>",
      "use": "sig",
      "alg": "EdDSA",
      "status": "active",
      "validFrom": "2026-09-20T00:00:00Z"
    },
    {
      "kid": "rsk-2025-003",
      "kty": "OKP",
      "crv": "Ed25519",
      "x": "<base64url public key>",
      "use": "sig",
      "alg": "EdDSA",
      "status": "retired",
      "validFrom": "2025-06-01T00:00:00Z",
      "validUntil": "2026-09-20T00:00:00Z"
    }
  ]
}
```

### 20.7 Cache Behavior

| Consumer | Cache TTL | Behavior |
|----------|-----------|----------|
| Verifier JWKS fetch | 1 hour | Standard HTTP cache headers |
| Key rotation | Immediate invalidation | `Cache-Control: no-cache` during overlap period |
| Compromised key | Immediate invalidation | Emergency JWKS refresh; `stale-if-error` not honored |

### 20.8 Compromised Key Response

```
1. Immediately set key status = 'compromised', compromised_at = now()
2. Remove compromised key from JWKS endpoint
3. Issue system webhook event: KEY_COMPROMISED (system:key stream)
4. All receipts signed by the compromised key:
   a. Are flagged in verification responses with warning: 'SIGNED_BY_COMPROMISED_KEY'
   b. verificationResult gains:  compromisedKeyWarning: true
   c. Are NOT automatically invalidated (the cryptographic proof was valid at signing time)
5. Generate and activate a replacement key immediately (skip overlap period)
```

### 20.9 Receipt Key in Receipt Structure

The receipt structure (Section 12.3) is extended with key identification:

```typescript
interface VerificationReceipt {
  receiptId: string;
  verifiedAt: string;
  receiptKeyId: string;            // kid of the signing key (e.g., 'rsk-2026-001')
  credentialType: string;
  targetCredentialId: string;
  holderKeyThumbprint: string;
  verificationResult: {
    cryptographicallyAuthentic: boolean;
    holderProofValid: boolean;
    realtimeRevocationChecked: boolean;
    credentialStatus: 'active' | 'revoked' | 'unknown';
    compromisedKeyWarning?: boolean;   // present only if receipt key was later compromised
  };
  challengeNonce: string;
  audience: string;
  receiptSignature: string;
}
```

### 20.10 Key Unavailability

| Condition | Behavior |
|-----------|----------|
| No active receipt signing key at verification time | Verification proceeds but receipt is NOT generated; response includes `receiptUnavailable: true` |
| Receipt signing key cannot be loaded from secret manager | Same as above — fail-open for verification, fail-closed for receipt generation |
| All keys compromised | Emergency: no receipts generated until replacement key is active |

---

## 21. Adversarial Test Matrix

22 adversarial test scenarios plus 4 new scenarios addressing Rev3 resolutions:

### P0 — PoP and Holder Binding

| # | Scenario | Expected Result |
|---|----------|-----------------|
| 1 | Presentation with unbound holder key (no binding exists) | REJECT: `NO_ACTIVE_HOLDER_BINDING` |
| 2 | Presentation with revoked holder binding | REJECT: `HOLDER_BINDING_REVOKED` |
| 3 | Presentation with valid binding but wrong credential ID | REJECT: `HOLDER_BINDING_CREDENTIAL_MISMATCH` |
| 4 | Attacker copies credential, generates own keypair, signs presentation | REJECT: `NO_ACTIVE_HOLDER_BINDING` (binding not registered for attacker's key) |
| 5 | Attacker replays a captured presentation with same challenge | REJECT: `CHALLENGE_ALREADY_CONSUMED` |
| 6 | Presentation with expired challenge | REJECT: `CHALLENGE_EXPIRED` |
| 7 | Presentation with expiresAt != storedChallenge.expires_at | REJECT: `CHALLENGE_EXPIRY_MISMATCH` |
| 8 | Presentation with issuedAt != storedChallenge.issued_at | REJECT: `CHALLENGE_ISSUED_AT_MISMATCH` |
| 9 | Presentation with expiresAt > issuedAt + 300s | REJECT: `CHALLENGE_WINDOW_EXCEEDS_MAX` |
| 10 | Presentation with tampered credential claims | REJECT: `CRYPTOGRAPHIC_SIGNATURE_INVALID` |

### P0 — Challenge Security

| # | Scenario | Expected Result |
|---|----------|-----------------|
| 11 | Challenge consumed before crypto verification (old ordering) | N/A: architecture prevents this ordering |
| 12 | Forged presentation with valid nonce (testing new ordering) | Challenge NOT consumed; all crypto verified first |
| 13 | Two concurrent valid presentations for same challenge | Exactly one succeeds; other gets `CONCURRENT_CONSUMPTION` |
| 14 | Challenge with wrong verifier_id | REJECT: `VERIFIER_ID_MISMATCH` |
| 15 | Challenge with wrong verifier_org_id | REJECT: `VERIFIER_ORG_MISMATCH` |
| 16 | Challenge with correct nonce but wrong audience | REJECT: `AUDIENCE_MISMATCH` |

### P0 — API Key Security

| # | Scenario | Expected Result |
|---|----------|-----------------|
| 17 | Expired API key | REJECT: `UNAUTHORIZED` |
| 18 | Revoked API key | REJECT: `UNAUTHORIZED` |
| 19 | Suspended organization with valid key | REJECT: `ORGANIZATION_SUSPENDED` |
| 20 | Malformed key format | REJECT: `INVALID_KEY_FORMAT` |
| 21 | Valid prefix, wrong secret (timing attack resistance) | REJECT: `INVALID_KEY` via constant-time comparison |

### P1 — Webhook and Outbox

| # | Scenario | Expected Result |
|---|----------|-----------------|
| 22 | Concurrent sequence allocation for same credential | Monotonically increasing, no duplicates, no gaps |
| 23 | System event (KEY_ROTATION_ANNOUNCED) does not consume credential sequence | System event has independent stream and sequence |
| 24 | Webhook delivery failure with retry exhaustion | Event moves to `dead_letter` after `max_attempts` |
| 25 | Webhook secret decryption with retired key | Decrypts via `keyId` routing to retired key in registry |
| 26 | Webhook secret decryption with unknown keyId | REJECT: error logged, webhook not delivered |

---

### P2 — Rev4 Additions (Binding, Sequence, Ordering)

| # | Scenario | Expected Result |
|---|----------|-----------------|
| 27 | Authenticated non-owner attempts `bind_holder_key` | REJECT: `NOT_CREDENTIAL_OWNER` |
| 28 | Caller supplies forged `holder_key_thumbprint` | Caller-supplied value ignored; server recomputes thumbprint deterministically |
| 29 | Concurrent `bind_holder_key` calls for same credential | Exactly one succeeds (partial active index enforces); other fails |
| 30 | Rebind while old binding is concurrently used | Presentation with old binding fails (`status != 'active'`); new binding succeeds |
| 31 | Revoked binding cannot be reactivated by direct UPDATE | REJECT: RLS/Privilege system blocks direct `UPDATE` (`REVOKE ALL FROM authenticated`) |
| 32 | One credential event fan-outs to 10 endpoints | All 10 outbox rows receive identical sequence number |
| 33 | Two different credential events concurrently allocate sequences | Unique, monotonically ordered integers; no gaps |
| 34 | Transaction rollback after sequence allocation | Sequence number is consumed and gaps may appear (expected for UPSERT+lock) |
| 35 | Duplicate ingestion of same audit event | `idempotency_key` constraint blocks duplicate ingestion; no new sequence allocated |
| 36 | Worker attempts sequence 2 while sequence 1 is pending | Behavior matches normative ordering contract: sequence-aware at-least-once delivery; 2 is delivered first |
| 37 | Sequence 1 delivery permanently fails (dead-letters) | Sequence 2 delivery is NOT blocked; consumer detects gap and resolves via replay |
| 38 | Concurrent workers claim from same stream | Worker A gets sequence 2, Worker B gets sequence 1; no strict network ordering guarantee |

---

## 22. Gate Y Rev4 Blocker Resolution Summary

| Blocker | Title | Rev4 Resolution | Section |
|---------|-------|-----------------|---------|
| **Y-B20** | PoP does not prove credential holder ownership | Registered Holder Binding model with `credential_holder_bindings` table, RFC 7638 JWK Thumbprint, owner-authoritative binding lifecycle | [3](#3-holder-binding-model-y-b20-resolution) |
| **Y-B21** | `expiresAt` not verified | Five normative expiry rules: `issuedAt <= now < expiresAt`, `expiresAt <= issuedAt + 300s`, server-stored field matching | [6](#6-challenge-expiry-enforcement-y-b21-resolution) |
| **Y-B22** | Challenge consumed before crypto verification | Normative 8-step sequence with consumption as step 6 (after all crypto) | [7](#7-challenge-consumption-ordering-y-b22-resolution) |
| **Y-B23** | Challenge `verifier_id` not bound during consumption | `consume_presentation_challenge()` requires `p_nonce`, `p_verifier_id`, `p_org_id`, `p_audience` — all four must match | [8](#8-challenge-verifier-binding-y-b23-resolution) |
| **Y-B24** | No sequence allocation mechanism | `credential_webhook_sequences` table + `allocate_webhook_sequence()` with UPSERT + row lock | [9](#9-webhook-outbox-sequence-allocation-y-b24-resolution) |
| **Y-B25** | 6 vs 7 table count | Corrected: Migration 41 creates **7 tables** (plus 3 supporting tables) | [2](#2-migration-41-schema--7-tables) |
| **Y-B26** | Encryption envelope undefined | `v1:<keyId>:<iv>:<authTag>:<ciphertext>` format, key rotation protocol, fail-closed behavior | [10](#10-webhook-encryption-envelope-y-b26-resolution) |
| **Y-B27** | API-key verification procedure incomplete | Full procedure with prefix routing, constant-time comparison, edge case matrix | [11](#11-api-key-verification-procedure-y-b27-resolution) |
| **Y-B28** | Receipt privacy undefined | Receipts classified as **verifier-private**, `verifierOrgId` excluded, identifiers analyzed for opacity | [12](#12-verification-receipt-disclosure-boundary-y-b28-resolution) |
| **Y-B29** | Offline `valid: true` ambiguous | Replaced `valid` with `cryptographicallyAuthentic` + `holderProofValid` + `realtimeRevocationChecked` + `credentialStatus` | [13](#13-offline-verification-semantics-y-b29-resolution) |
| **Y-B30** | System events in credential sequence | Three independent streams: `credential:<id>`, `system:key`, `system:schema` with separate sequence counters | [14](#14-webhook-event-stream-taxonomy-y-b30-resolution) |
| **Y-B31** | Holder-binding authorization undefined | Fully specified `SECURITY DEFINER` functions with auth checks, RLS, and strict table grants | [15](#15-holder-binding-authorization-functions-y-b31-resolution) |
| **Y-B32** | Nonce entropy contradiction | Replaced `gen_random_uuid()` with 256-bit `encode(gen_random_bytes(32), 'base64')` CSPRNG and defined contract | [16](#16-challenge-nonce-entropy-y-b32-resolution) |
| **Y-B33** | Sequence fan-out allocation incorrect | Sequence allocated ONCE per logical event and reused for all endpoints via `credential_webhook_events` | [17](#17-webhook-sequence-fan-out-correction-y-b33-resolution) |
| **Y-B34** | Webhook ordering contract contradicted | Removed in-order delivery claim; defined sequence-aware at-least-once model with consumer reordering | [18](#18-webhook-ordering-contract-y-b34-resolution) |
| **Y-B35** | Binding FK cascade boundary undefined | Defined `ON DELETE RESTRICT` to force explicit downstream Phase 20 cleanup before Phase 18 deletion | [19](#19-holder-binding-fk-cascade-boundary-y-b35-resolution) |
| **Y-B36** | Receipt signing key lifecycle missing | Created `receipt_signing_keys` registry and complete lifecycle (generation, overlap, rotation, compromise) | [20](#20-receipt-signing-key-lifecycle-y-b36-resolution) |
| **Y-B37** | Adversarial matrix missing Rev3/4 tests | Added 12 new scenarios covering binding, allocation, fan-out, idempotency, and concurrent delivery | [21](#21-adversarial-test-matrix) |

---

## Appendix A: Complete Table Inventory for Migration 41

| Table | Columns (key) | Purpose |
|-------|---------------|---------|
| `verifier_organizations` | `id`, `name`, `status`, `created_at` | External verifier org registry |
| `verifier_api_keys` | `id`, `org_id`, `verifier_id`, `key_prefix`, `key_hash`, `status`, `expires_at` | API key authentication |
| `verifier_webhook_endpoints` | `id`, `org_id`, `url`, `status`, `created_at` | Webhook delivery targets |
| `verifier_webhook_secrets` | `id`, `endpoint_id`, `encrypted_secret`, `kid`, `status`, `created_at` | HMAC secrets for webhook signing |
| `presentation_challenges` | `id`, `nonce`, `verifier_id`, `verifier_org_id`, `audience`, `credential_id`, `issued_at`, `expires_at`, `status` | Ephemeral PoP challenges |
| `verifier_webhook_outbox` | `id`, `endpoint_id`, `stream_type`, `stream_key`, `event_type`, `sequence_number`, `payload`, `status`, `attempts` | Transactional outbox |
| `verifier_event_cursor` | `endpoint_id`, `stream_type`, `stream_key`, `last_sequence`, `updated_at` | Delivery cursor tracking |
| `credential_holder_bindings` | `id`, `credential_id`, `holder_key_thumbprint`, `holder_public_key_jwk`, `bound_by`, `status` | Holder key → credential binding |
| `credential_webhook_sequences` | `credential_id`, `next_sequence` | Per-credential sequence allocator |
| `system_event_sequences` | `stream_type`, `stream_key`, `next_sequence` | System event sequence allocator |

---

## Appendix B: Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `MINDSCAPE_WEBHOOK_ENCRYPTION_KEY` | Production | AES-256 key, base64-encoded, 32 bytes raw |
| `MINDSCAPE_WEBHOOK_ENCRYPTION_KEY_V2` | During rotation | Next AES-256 key |
| `MINDSCAPE_WEBHOOK_ENCRYPTION_KEY_ACTIVE` | During rotation | Active key version identifier |

---

## Appendix C: Phase Boundary Contract

Phase 20 reads from Phase 18/19 tables but NEVER writes to them:

| Phase 18 Table | Phase 20 Access |
|----------------|-----------------|
| `synoptic_credentials` | SELECT only (credential lookup, signature verification) |

| Phase 19 Table | Phase 20 Access |
|----------------|-----------------|
| `credential_schema_registry` | SELECT only (schema version resolution) |
| `credential_version_metadata` | SELECT only (version lookup) |
| `credential_audit_log` | No access |
| `credential_public_verification_attempts` | No access |
| `credential_share_tokens` | No access |

Phase 20 does not create any triggers on Phase 18 or Phase 19 tables.
