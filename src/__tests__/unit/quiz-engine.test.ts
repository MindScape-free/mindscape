import { evaluateQuizAnswers, processQuizSubmission } from '@/lib/quiz-engine';
import { Quiz } from '@/ai/schemas/quiz-schema';
import * as learningEventsModule from '@/lib/learning-events';

jest.mock('@/lib/learning-events', () => ({
  logQuizAttemptEvents: jest.fn().mockResolvedValue(undefined)
}));

describe('Unified Quiz Engine (Phase 3B)', () => {
  const sampleQuiz: Quiz = {
    topic: 'TypeScript Generics',
    difficulty: 'medium',
    questions: [
      {
        id: 'q1',
        question: 'What is T in <T>?',
        options: [
          { id: 'A', text: 'Type parameter' },
          { id: 'B', text: 'Time' },
          { id: 'C', text: 'Template' },
          { id: 'D', text: 'Token' }
        ],
        correctOptionId: 'A',
        conceptTag: 'TypeParameters',
        explanation: 'T denotes a generic type parameter.'
      },
      {
        id: 'q2',
        question: 'How do you constrain a type parameter?',
        options: [
          { id: 'A', text: 'implements' },
          { id: 'B', text: 'extends' },
          { id: 'C', text: 'with' },
          { id: 'D', text: 'is' }
        ],
        correctOptionId: 'B',
        conceptTag: 'GenericConstraints',
        explanation: 'The extends keyword specifies a constraint.'
      },
      {
        id: 'q3',
        question: 'What is a keyof constraint?',
        options: [
          { id: 'A', text: 'K extends keyof T' },
          { id: 'B', text: 'K in T' },
          { id: 'C', text: 'K is T' },
          { id: 'D', text: 'keyof K' }
        ],
        correctOptionId: 'A',
        conceptTag: 'GenericConstraints',
        explanation: 'keyof produces a union of property names.'
      }
    ]
  };

  it('correctly evaluates all correct answers', () => {
    const answers = { q1: 'A', q2: 'B', q3: 'A' };
    const { results, weakSections } = evaluateQuizAnswers(sampleQuiz, answers);

    expect(results.score).toBe(3);
    expect(results.totalQuestions).toBe(3);
    expect(results.correctAnswers).toEqual(['q1', 'q2', 'q3']);
    expect(results.wrongAnswers).toEqual([]);
    expect(results.strongAreas).toEqual(expect.arrayContaining(['TypeParameters', 'GenericConstraints']));
    expect(weakSections).toHaveLength(0);
  });

  it('correctly detects weak areas (< 60% accuracy per tag)', () => {
    // q1 correct (TypeParameters = 100%), q2 wrong & q3 wrong (GenericConstraints = 0%)
    const answers = { q1: 'A', q2: 'C', q3: 'D' };
    const { results, weakSections, sessionWeakTags } = evaluateQuizAnswers(sampleQuiz, answers);

    expect(results.score).toBe(1);
    expect(results.wrongAnswers).toEqual(['q2', 'q3']);
    expect(results.weakAreas['GenericConstraints']).toBe(2);
    expect(sessionWeakTags).toContain('GenericConstraints');

    expect(weakSections).toHaveLength(1);
    expect(weakSections[0]).toEqual({ tag: 'GenericConstraints', score: 0 });
  });

  it('triggers telemetry and adaptive deepening via processQuizSubmission', async () => {
    jest.useFakeTimers();
    const onQuizDeepen = jest.fn();
    const awardXP = jest.fn().mockResolvedValue(null);
    const mockSupabase = {} as any;

    const answers = { q1: 'A', q2: 'C', q3: 'D' };
    await processQuizSubmission({
      quiz: sampleQuiz,
      answers,
      userId: 'user-123',
      mapId: 'map-456',
      topic: 'TypeScript Generics',
      supabase: mockSupabase,
      onQuizDeepen,
      awardXP
    });

    expect(learningEventsModule.logQuizAttemptEvents).toHaveBeenCalledWith(
      mockSupabase,
      'user-123',
      'map-456',
      sampleQuiz,
      answers
    );

    jest.advanceTimersByTime(800);
    expect(onQuizDeepen).toHaveBeenCalledWith(
      [{ tag: 'GenericConstraints', score: 0 }],
      'TypeScript Generics'
    );

    jest.useRealTimers();
  });
});
