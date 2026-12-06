import {
  deriveDeterministicUUID,
  getAssessmentSecret,
  encryptAssessmentSession,
  decryptAssessmentSession,
  encryptReplayCheckpoint,
  decryptReplayCheckpoint,
  AuthoritativeAssessmentSessionState,
  ReplayCheckpointPayload
} from '@/lib/assessment-crypto';

describe('Phase 17 Assessment Crypto Engine', () => {
  const validSecret = 'a-very-strong-and-secure-32-byte-secret-key-phrase!'; // 51 bytes > 32

  describe('RFC 4122 v5 Deterministic UUID (V-R9)', () => {
    it('produces deterministic identical UUIDs for identical inputs', () => {
      const sessionId = '7b919fb9-d652-4e4b-972a-e1bc145d43f0';
      const questionId = '9b6f10c4-1188-4447-9750-6e3e3b334a1a';

      const uuid1 = deriveDeterministicUUID(sessionId, questionId);
      const uuid2 = deriveDeterministicUUID(sessionId, questionId);

      expect(uuid1).toBe(uuid2);
      expect(uuid1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    });

    it('produces distinct UUIDs for distinct question IDs within the same session', () => {
      const sessionId = '7b919fb9-d652-4e4b-972a-e1bc145d43f0';
      const q1 = '9b6f10c4-1188-4447-9750-6e3e3b334a1a';
      const q2 = '11111111-2222-3333-4444-555555555555';

      const uuid1 = deriveDeterministicUUID(sessionId, q1);
      const uuid2 = deriveDeterministicUUID(sessionId, q2);

      expect(uuid1).not.toBe(uuid2);
    });
  });

  describe('Secret Entropy & Validation', () => {
    it('throws error when secret is absent', () => {
      expect(() => getAssessmentSecret('')).toThrow(/MINDSCAPE_ASSESSMENT_SESSION_SECRET is required/);
    });

    it('throws error when secret is shorter than 32 bytes (insufficient entropy)', () => {
      expect(() => getAssessmentSecret('short-key-16-bytes')).toThrow(/at least 256 bits \(32 bytes\) of entropy/);
    });

    it('accepts a valid secret with >= 32 bytes', () => {
      expect(getAssessmentSecret(validSecret)).toBe(validSecret);
    });
  });

  describe('Client Session Token Encryption & Tamper Resistance (V-R2)', () => {
    const mockState: AuthoritativeAssessmentSessionState = {
      sessionId: '7b919fb9-d652-4e4b-972a-e1bc145d43f0',
      userId: 'user-uuid-1',
      targetConceptId: 'target-concept-1',
      goalType: 'concept',
      assessmentStartedAt: '2026-09-19T18:00:00.000Z',
      assessmentExpiresAt: '2026-09-19T18:30:00.000Z',
      evidenceAsOf: '2026-09-19T18:00:00.000Z',
      totalQuestions: 10,
      currentSlotIndex: 0,
      currentDifficulty: 3,
      conceptWeights: { 'target-concept-1': 1.5 },
      unassessedCriticalPrereqs: [],
      blueprintSlots: [
        { slotIndex: 0, conceptId: 'target-concept-1', conceptName: 'Concept 1', cognitiveTier: 'remember' }
      ],
      currentQuestion: {
        questionId: 'q-uuid-1',
        conceptId: 'target-concept-1',
        cognitiveTier: 'remember',
        difficulty: 3,
        questionStem: 'What is Concept 1?',
        options: ['A', 'B', 'C', 'D'],
        correctOptionIndex: 2,
        explanation: 'Option C is correct because of definition.'
      },
      history: []
    };

    it('encrypts and decrypts session state round-trip successfully', async () => {
      const token = await encryptAssessmentSession(mockState, validSecret);
      expect(typeof token).toBe('string');
      expect(token).toContain(':');

      const decrypted = await decryptAssessmentSession(token, validSecret);
      expect(decrypted.sessionId).toBe(mockState.sessionId);
      expect(decrypted.currentQuestion?.correctOptionIndex).toBe(2);
    });

    it('rejects tampered session token (GCM authentication tag failure)', async () => {
      const token = await encryptAssessmentSession(mockState, validSecret);
      const parts = token.split(':');
      // Tamper ciphertext
      const tamperedCipher = parts[2].slice(0, -2) + (parts[2].slice(-2) === 'aa' ? 'bb' : 'aa');
      const tamperedToken = `${parts[0]}:${parts[1]}:${tamperedCipher}`;

      await expect(decryptAssessmentSession(tamperedToken, validSecret)).rejects.toThrow();
    });
  });

  describe('Replay Checkpoint Confidentiality & Domain Separation (V-R14)', () => {
    const mockCheckpoint: ReplayCheckpointPayload = {
      questionId: 'next-q-1',
      conceptId: 'concept-2',
      conceptName: 'Prerequisite Concept',
      cognitiveTier: 'apply',
      difficulty: 4,
      questionStem: 'Apply concept in scenario...',
      options: ['Opt 0', 'Opt 1', 'Opt 2', 'Opt 3'],
      correctOptionIndex: 1,
      explanation: 'Explanation for next question.'
    };

    it('encrypts and decrypts checkpoint successfully', async () => {
      const encrypted = await encryptReplayCheckpoint(mockCheckpoint, validSecret);
      expect(typeof encrypted).toBe('string');
      expect(encrypted).not.toContain('correctOptionIndex');
      expect(encrypted).not.toContain('Opt 1'); // Ciphertext must not leak plaintext

      const decrypted = await decryptReplayCheckpoint(encrypted, validSecret);
      expect(decrypted.questionId).toBe(mockCheckpoint.questionId);
      expect(decrypted.correctOptionIndex).toBe(1);
    });

    it('enforces cryptographic domain separation: client key cannot decrypt checkpoint', async () => {
      const encryptedCheckpoint = await encryptReplayCheckpoint(mockCheckpoint, validSecret);

      // Attempt to decrypt with client session token key must fail
      await expect(decryptAssessmentSession(encryptedCheckpoint, validSecret)).rejects.toThrow();
    });
  });
});
