import {
  parseAndValidateRemedialQuiz,
  evaluateRemedialQuiz,
  RemedialQuiz,
  RemedialQuizAnswerSubmission,
} from '@/lib/remedial-quiz';

describe('Phase 12: Remedial Active Recall Quiz Engine', () => {
  const validRawJson = JSON.stringify({
    questions: [
      {
        id: 'ai-provided-id-1',
        prerequisiteConceptId: 'c-prereq-1',
        prerequisiteConceptName: 'Chain Rule',
        prompt: 'What does the chain rule compute?',
        options: ['Derivative of composite function', 'Integral of sum', 'Matrix inverse', 'Eigenvalue'],
        correctAnswerIndex: 0,
        explanation: 'The chain rule differentiates composite functions.',
      },
      {
        id: 'ai-provided-id-2',
        prerequisiteConceptId: 'c-prereq-1',
        prerequisiteConceptName: 'Chain Rule',
        prompt: 'In dy/dx = (dy/du) * (du/dx), what is u?',
        options: ['Intermediate variable', 'Independent constant', 'Zero vector', 'Complex conjugate'],
        correctAnswerIndex: 0,
        explanation: 'u represents an intermediate composite function.',
      },
      {
        id: 'ai-provided-id-3',
        prerequisiteConceptId: 'c-prereq-1',
        prerequisiteConceptName: 'Chain Rule',
        prompt: 'Why is chain rule required for backpropagation?',
        options: [
          'To propagate error gradients through network layers',
          'To shuffle training data',
          'To initialize weights',
          'To compute learning rate',
        ],
        correctAnswerIndex: 0,
        explanation: 'Backpropagation relies on chain rule to calculate layer gradients.',
      },
    ],
  });

  describe('parseAndValidateRemedialQuiz()', () => {
    it('successfully parses valid JSON and discards AI-generated IDs', () => {
      const quiz = parseAndValidateRemedialQuiz(
        validRawJson,
        'c-target',
        'Neural Networks',
        'c-prereq-1',
        'Chain Rule'
      );

      expect(quiz).not.toBeNull();
      expect(quiz!.targetConceptId).toBe('c-target');
      expect(quiz!.questions).toHaveLength(3);

      // Invariant: AI-provided IDs are discarded
      for (const q of quiz!.questions) {
        expect(q.id).not.toBe('ai-provided-id-1');
        expect(q.id).not.toBe('ai-provided-id-2');
        expect(q.id).not.toBe('ai-provided-id-3');
        expect(q.options).toHaveLength(4);
        expect(q.correctAnswerIndex).toBe(0);
      }
    });

    it('rejects payload with fewer than 3 questions', () => {
      const invalidJson = JSON.stringify({
        questions: [
          {
            prompt: 'Question 1',
            options: ['A', 'B', 'C', 'D'],
            correctAnswerIndex: 0,
          },
        ],
      });

      const quiz = parseAndValidateRemedialQuiz(invalidJson, 'c-target', 'Target');
      expect(quiz).toBeNull();
    });

    it('rejects question with incorrect option count (not 4)', () => {
      const invalidJson = JSON.stringify({
        questions: [
          { prompt: 'Q1', options: ['A', 'B', 'C'], correctAnswerIndex: 0 },
          { prompt: 'Q2', options: ['A', 'B', 'C', 'D'], correctAnswerIndex: 1 },
          { prompt: 'Q3', options: ['A', 'B', 'C', 'D'], correctAnswerIndex: 2 },
        ],
      });

      const quiz = parseAndValidateRemedialQuiz(invalidJson, 'c-target', 'Target');
      expect(quiz).toBeNull();
    });

    it('rejects question with invalid correctAnswerIndex out of range', () => {
      const invalidJson = JSON.stringify({
        questions: [
          { prompt: 'Q1', options: ['A', 'B', 'C', 'D'], correctAnswerIndex: 4 }, // out of range 0..3
          { prompt: 'Q2', options: ['A', 'B', 'C', 'D'], correctAnswerIndex: 1 },
          { prompt: 'Q3', options: ['A', 'B', 'C', 'D'], correctAnswerIndex: 2 },
        ],
      });

      const quiz = parseAndValidateRemedialQuiz(invalidJson, 'c-target', 'Target');
      expect(quiz).toBeNull();
    });
  });

  describe('evaluateRemedialQuiz()', () => {
    const mockQuiz: RemedialQuiz = {
      id: 'quiz-1',
      targetConceptId: 'c-target',
      targetConceptName: 'Deep Learning',
      questions: [
        {
          id: 'q-1',
          prerequisiteConceptId: 'c-prereq',
          prerequisiteConceptName: 'Linear Algebra',
          prompt: 'Question 1',
          options: ['Correct A', 'Wrong B', 'Wrong C', 'Wrong D'],
          correctAnswerIndex: 0,
          explanation: 'A is correct.',
        },
        {
          id: 'q-2',
          prerequisiteConceptId: 'c-prereq',
          prerequisiteConceptName: 'Linear Algebra',
          prompt: 'Question 2',
          options: ['Wrong A', 'Correct B', 'Wrong C', 'Wrong D'],
          correctAnswerIndex: 1,
          explanation: 'B is correct.',
        },
        {
          id: 'q-3',
          prerequisiteConceptId: 'c-prereq',
          prerequisiteConceptName: 'Linear Algebra',
          prompt: 'Question 3',
          options: ['Wrong A', 'Wrong B', 'Correct C', 'Wrong D'],
          correctAnswerIndex: 2,
          explanation: 'C is correct.',
        },
      ],
    };

    it('evaluates all correct answers as 3/3 and passed = true', () => {
      const submissions: RemedialQuizAnswerSubmission[] = [
        { questionId: 'q-1', selectedOptionIndex: 0 },
        { questionId: 'q-2', selectedOptionIndex: 1 },
        { questionId: 'q-3', selectedOptionIndex: 2 },
      ];

      const result = evaluateRemedialQuiz(mockQuiz, submissions);
      expect(result.score).toBe(3);
      expect(result.totalQuestions).toBe(3);
      expect(result.passed).toBe(true);
      expect(result.perConceptResults.every((r) => r.isCorrect)).toBe(true);
    });

    it('evaluates 2 correct answers as 2/3 and passed = true', () => {
      const submissions: RemedialQuizAnswerSubmission[] = [
        { questionId: 'q-1', selectedOptionIndex: 0 },
        { questionId: 'q-2', selectedOptionIndex: 1 },
        { questionId: 'q-3', selectedOptionIndex: 0 }, // wrong (should be 2)
      ];

      const result = evaluateRemedialQuiz(mockQuiz, submissions);
      expect(result.score).toBe(2);
      expect(result.passed).toBe(true);
      expect(result.perConceptResults[2].isCorrect).toBe(false);
    });

    it('evaluates 1 correct answer as 1/3 and passed = false', () => {
      const submissions: RemedialQuizAnswerSubmission[] = [
        { questionId: 'q-1', selectedOptionIndex: 0 }, // correct
        { questionId: 'q-2', selectedOptionIndex: 0 }, // wrong
        { questionId: 'q-3', selectedOptionIndex: 0 }, // wrong
      ];

      const result = evaluateRemedialQuiz(mockQuiz, submissions);
      expect(result.score).toBe(1);
      expect(result.passed).toBe(false);
    });

    it('evaluates 0 correct answers as 0/3 and passed = false', () => {
      const submissions: RemedialQuizAnswerSubmission[] = [
        { questionId: 'q-1', selectedOptionIndex: 3 },
        { questionId: 'q-2', selectedOptionIndex: 3 },
        { questionId: 'q-3', selectedOptionIndex: 3 },
      ];

      const result = evaluateRemedialQuiz(mockQuiz, submissions);
      expect(result.score).toBe(0);
      expect(result.passed).toBe(false);
    });
  });
});
