/**
 * MindScape Phase 12: Contextual Remedial Synthesis — Active Recall Quiz Engine
 *
 * Core Principles & Invariants:
 * 1. Exactly 3 multiple-choice questions targeting deficient prerequisites.
 * 2. Exactly 4 options per question.
 * 3. Server derives isCorrect strictly from question.correctAnswerIndex and selectedOptionIndex.
 * 4. Discards all AI-provided IDs and generates server UUIDv4.
 * 5. Score is binary integer [0, 3], with pass threshold >= 2 (>= 66%).
 */

export interface RemedialQuizQuestion {
  id: string; // Server-generated UUIDv4
  prerequisiteConceptId: string;
  prerequisiteConceptName: string;
  prompt: string;
  options: [string, string, string, string]; // Exactly 4 choices
  correctAnswerIndex: 0 | 1 | 2 | 3;
  explanation: string;
}

export interface RemedialQuiz {
  id: string; // Server-generated UUIDv4
  targetConceptId: string;
  targetConceptName: string;
  questions: [RemedialQuizQuestion, RemedialQuizQuestion, RemedialQuizQuestion]; // Exactly 3 questions
}

export interface RemedialQuizAnswerSubmission {
  questionId: string;
  selectedOptionIndex: number;
}

export interface RemedialQuizResult {
  score: number; // 0, 1, 2, or 3
  totalQuestions: 3;
  passed: boolean; // score >= 2
  perConceptResults: Array<{
    prerequisiteConceptId: string;
    prerequisiteConceptName: string;
    isCorrect: boolean;
    explanation: string;
  }>;
}

/**
 * Validates raw AI output against the strict RemedialQuiz contract.
 * Enforces exactly 3 questions, 4 options, and injects server UUIDv4 IDs.
 */
export function parseAndValidateRemedialQuiz(
  rawJson: string | object,
  targetConceptId: string,
  targetConceptName: string,
  fallbackPrereqId?: string,
  fallbackPrereqName?: string
): RemedialQuiz | null {
  try {
    let parsed: any;
    if (typeof rawJson === 'string') {
      const clean = rawJson.replace(/```json/g, '').replace(/```/g, '').trim();
      parsed = JSON.parse(clean);
    } else {
      parsed = rawJson;
    }

    if (!parsed || !Array.isArray(parsed.questions) || parsed.questions.length < 3) {
      return null;
    }

    // Take exactly the first 3 questions
    const rawQuestions = parsed.questions.slice(0, 3);
    const validatedQuestions: RemedialQuizQuestion[] = [];

    for (const q of rawQuestions) {
      if (!q || typeof q.prompt !== 'string' || !Array.isArray(q.options) || q.options.length !== 4) {
        return null;
      }

      const correctIndex = Number(q.correctAnswerIndex);
      if (isNaN(correctIndex) || correctIndex < 0 || correctIndex > 3) {
        return null;
      }

      const validOptions: [string, string, string, string] = [
        String(q.options[0] || '').trim(),
        String(q.options[1] || '').trim(),
        String(q.options[2] || '').trim(),
        String(q.options[3] || '').trim(),
      ];

      // Discard any incoming AI ID and generate authoritative UUID
      const questionId = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `q-${Math.random().toString(36).slice(2, 11)}`;

      validatedQuestions.push({
        id: questionId,
        prerequisiteConceptId: String(q.prerequisiteConceptId || fallbackPrereqId || targetConceptId),
        prerequisiteConceptName: String(q.prerequisiteConceptName || fallbackPrereqName || targetConceptName),
        prompt: q.prompt.trim(),
        options: validOptions,
        correctAnswerIndex: correctIndex as 0 | 1 | 2 | 3,
        explanation: String(q.explanation || '').trim(),
      });
    }

    if (validatedQuestions.length !== 3) {
      return null;
    }

    const quizId = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `quiz-${Math.random().toString(36).slice(2, 11)}`;

    return {
      id: quizId,
      targetConceptId,
      targetConceptName,
      questions: [validatedQuestions[0], validatedQuestions[1], validatedQuestions[2]],
    };
  } catch (err) {
    console.warn('[remedial-quiz] Failed to parse and validate quiz schema:', err);
    return null;
  }
}

/**
 * Evaluates a user submission against the authoritative quiz definition on the server.
 * Never trusts client assertions of correctness.
 */
export function evaluateRemedialQuiz(
  quiz: RemedialQuiz,
  submissions: RemedialQuizAnswerSubmission[]
): RemedialQuizResult {
  const answerMap = new Map<string, number>();
  for (const s of submissions) {
    answerMap.set(s.questionId, s.selectedOptionIndex);
  }

  let correctCount = 0;
  const perConceptResults: RemedialQuizResult['perConceptResults'] = [];

  for (const question of quiz.questions) {
    const selected = answerMap.get(question.id);
    const isCorrect = selected !== undefined && selected === question.correctAnswerIndex;

    if (isCorrect) {
      correctCount++;
    }

    perConceptResults.push({
      prerequisiteConceptId: question.prerequisiteConceptId,
      prerequisiteConceptName: question.prerequisiteConceptName,
      isCorrect,
      explanation: question.explanation,
    });
  }

  return {
    score: correctCount,
    totalQuestions: 3,
    passed: correctCount >= 2,
    perConceptResults,
  };
}
