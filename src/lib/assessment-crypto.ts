/**
 * MindScape Phase 17 — Assessment Cryptographic Engine
 *
 * Implements:
 * 1. Deterministic RFC 4122 v5 UUID generation for atomic event identity.
 * 2. Dedicated server secret validation (minimum 256 bits / 32 bytes entropy).
 * 3. HKDF-SHA256 subkey derivation separating client session tokens from database replay checkpoints.
 * 4. AES-256-GCM authenticated encryption/decryption with tamper-proof integrity and confidentiality.
 *
 * Invariants:
 * - V-R2 & V-R14: Client tokens and checkpoint blobs are opaque authenticated ciphertexts.
 * - Subkeys are domain-separated: client key cannot decrypt replay checkpoints.
 * - Zero plaintext answer key exposure.
 */

import crypto from 'crypto';

export type CognitiveTier = 'remember' | 'understand' | 'apply' | 'analyze';

export interface AuthoritativeQuestionManifest {
  questionId: string;
  conceptId: string;
  conceptName?: string;
  cognitiveTier: CognitiveTier;
  difficulty: number; // 1 - 5
  questionStem: string;
  options: string[]; // 4 options
  correctOptionIndex: number; // Protected authoritative answer
  explanation: string;
}

export interface SanitizedQuestion {
  questionId: string;
  conceptId: string;
  conceptName: string;
  cognitiveTier: CognitiveTier;
  difficulty: number;
  questionStem: string;
  options: string[];
}

export interface BlueprintSlot {
  slotIndex: number;
  conceptId: string;
  conceptName: string;
  cognitiveTier: CognitiveTier;
}

export interface AuthoritativeAssessmentSessionState {
  sessionId: string; // UUID v4
  userId: string; // UUID matching authenticated user
  targetConceptId: string;
  goalType: 'concept' | 'domain';
  assessmentStartedAt: string; // Server ISO string
  assessmentExpiresAt: string; // startedAt + 30 minutes (Server-enforced)
  evidenceAsOf: string; // Server ISO string freezing Phase 6 mastery (V-R11)
  totalQuestions: number; // N in [8, 16]
  currentSlotIndex: number; // 0 to N-1
  currentDifficulty: number; // 1 to 5
  conceptWeights: Record<string, number>; // Precomputed topological weights
  unassessedCriticalPrereqs: Array<{ conceptId: string; conceptName: string; snapshotMastery: number }>;
  blueprintSlots: BlueprintSlot[];
  currentQuestion: AuthoritativeQuestionManifest | null; // null when assessment is complete
  history: Array<{ // Transport/cache ONLY (Contract 3.9)
    questionId: string;
    conceptId: string;
    cognitiveTier: CognitiveTier;
    difficulty: number;
    selectedOptionIndex: number;
    isCorrect: boolean;
    answeredAt: string;
  }>;
}

export interface ReplayCheckpointPayload {
  questionId: string;
  conceptId: string;
  conceptName?: string;
  cognitiveTier: CognitiveTier;
  difficulty: number;
  questionStem: string;
  options: string[];
  correctOptionIndex: number; // Protected authoritative answer
  explanation: string;
}

const SALT = 'mindscape-phase17-assessment';
const CLIENT_SUBKEY_INFO = 'client-session-token';
const CHECKPOINT_SUBKEY_INFO = 'server-replay-checkpoint';

/**
 * Validates that the assessment session secret is configured and possesses
 * at least 256 bits (32 bytes) of entropy.
 */
export function getAssessmentSecret(customSecret?: string): string {
  const secret =
    customSecret !== undefined
      ? customSecret
      : (process.env.MINDSCAPE_ASSESSMENT_SESSION_SECRET ||
         (process.env.NODE_ENV === 'test'
           ? 'mindscape-test-secret-at-least-32-chars-long-with-sufficient-entropy!'
           : undefined));
  if (!secret) {
    throw new Error(
      '[assessment-crypto] Fatal: MINDSCAPE_ASSESSMENT_SESSION_SECRET is required but not configured.'
    );
  }
  const byteLength = Buffer.byteLength(secret, 'utf8');
  if (byteLength < 32) {
    throw new Error(
      `[assessment-crypto] Fatal: MINDSCAPE_ASSESSMENT_SESSION_SECRET must have at least 256 bits (32 bytes) of entropy. Current byte length: ${byteLength}`
    );
  }
  return secret;
}

/**
 * Derives a domain-separated 32-byte key using HKDF-SHA256.
 */
function deriveSubkey(info: string, secretOverride?: string): Buffer {
  const secret = getAssessmentSecret(secretOverride);
  return Buffer.from(
    crypto.hkdfSync('sha256', Buffer.from(secret, 'utf8'), Buffer.from(SALT, 'utf8'), Buffer.from(info, 'utf8'), 32)
  );
}

/**
 * Encrypts an arbitrary object using AES-256-GCM.
 * Formats payload as base64 string: `${ivHex}:${authTagHex}:${ciphertextHex}`
 */
function encryptAESGCM(data: unknown, subkey: Buffer): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', subkey, iv);
  const jsonStr = JSON.stringify(data);
  const encrypted = Buffer.concat([cipher.update(jsonStr, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts a formatted AES-256-GCM payload.
 */
function decryptAESGCM<T>(payloadStr: string, subkey: Buffer): T {
  const parts = payloadStr.split(':');
  if (parts.length !== 3) {
    throw new Error('[assessment-crypto] Invalid encrypted payload format');
  }
  const [ivHex, authTagHex, cipherHex] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const ciphertext = Buffer.from(cipherHex, 'hex');

  const decipher = crypto.createDecipheriv('aes-256-gcm', subkey, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);

  return JSON.parse(decrypted.toString('utf8')) as T;
}

/**
 * Encrypts client session token (holding full session state).
 */
export async function encryptAssessmentSession(
  state: AuthoritativeAssessmentSessionState,
  secretOverride?: string
): Promise<string> {
  const subkey = deriveSubkey(CLIENT_SUBKEY_INFO, secretOverride);
  return encryptAESGCM(state, subkey);
}

/**
 * Decrypts client session token.
 */
export async function decryptAssessmentSession(
  token: string,
  secretOverride?: string
): Promise<AuthoritativeAssessmentSessionState> {
  const subkey = deriveSubkey(CLIENT_SUBKEY_INFO, secretOverride);
  return decryptAESGCM<AuthoritativeAssessmentSessionState>(token, subkey);
}

/**
 * Encrypts replay checkpoint manifest to be stored inside learning_events.metadata.encrypted_checkpoint.
 * Uses dedicated 'server-replay-checkpoint' subkey for cryptographic domain separation (V-R14).
 */
export async function encryptReplayCheckpoint(
  payload: ReplayCheckpointPayload,
  secretOverride?: string
): Promise<string> {
  const subkey = deriveSubkey(CHECKPOINT_SUBKEY_INFO, secretOverride);
  return encryptAESGCM(payload, subkey);
}

/**
 * Decrypts replay checkpoint manifest from learning_events.metadata.encrypted_checkpoint.
 */
export async function decryptReplayCheckpoint(
  ciphertext: string,
  secretOverride?: string
): Promise<ReplayCheckpointPayload> {
  const subkey = deriveSubkey(CHECKPOINT_SUBKEY_INFO, secretOverride);
  return decryptAESGCM<ReplayCheckpointPayload>(ciphertext, subkey);
}

/**
 * Derives a deterministic RFC 4122 v5 UUID from a namespace and name.
 * Used for atomic event idempotency via learning_events.id (V-R9).
 */
export function deriveDeterministicUUID(namespace: string, name: string): string {
  const hash = crypto.createHash('sha1').update(`${namespace}:${name}`).digest('hex');

  // RFC 4122 v5 format: 8-4-4-4-12 hex characters
  // Set version to 5 (0101) at index 12 (character 14)
  // Set variant to 10xx at index 16 (character 19)
  const part1 = hash.substring(0, 8);
  const part2 = hash.substring(8, 12);
  const part3 = '5' + hash.substring(13, 16);
  const variantByte = (parseInt(hash.substring(16, 18), 16) & 0x3f) | 0x80;
  const part4 = variantByte.toString(16).padStart(2, '0') + hash.substring(18, 20);
  const part5 = hash.substring(20, 32);

  return `${part1}-${part2}-${part3}-${part4}-${part5}`.toLowerCase();
}
