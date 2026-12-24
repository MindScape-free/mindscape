import { z } from 'zod';

export const QuizOptionSchema = z.object({
    id: z.enum(['A', 'B', 'C', 'D']),
    text: z.string().trim().min(1),
});

const QuizQuestionFields = z.object({
    id: z.string().trim().min(1),
    question: z.string().trim().min(1),
    correctOptionId: z.enum(['A', 'B', 'C', 'D']),
    conceptTag: z.string().describe('The core topic or skill this question tests (e.g., "Auto Layout", "Closures")'),
    explanation: z.string().describe('A brief explanation of why the correct answer is right'),
});

function hasValidOptionIds(question: { options: { id: string }[]; correctOptionId: string }) {
    const ids = new Set(question.options.map(option => option.id));
    return ids.size === question.options.length && ids.has(question.correctOptionId);
}

function hasUniqueQuestionIds(questions: { id: string }[]) {
    return new Set(questions.map(question => question.id)).size === questions.length;
}

export const QuizQuestionSchema = QuizQuestionFields.extend({
    options: z.array(QuizOptionSchema).length(4),
}).refine(hasValidOptionIds, { message: 'Each option must have a unique ID and the correct answer must exist.' });

export const QuizSchema = z.object({
    topic: z.string(),
    difficulty: z.enum(['easy', 'medium', 'hard']),
    questions: z.array(QuizQuestionSchema).min(1).refine(hasUniqueQuestionIds, { message: 'Question IDs must be unique.' }),
});

// Inline chat quizzes can have fewer choices and human-readable difficulty labels.
export const PlayableQuizSchema = z.object({
    topic: z.string(),
    difficulty: z.string(),
    questions: z.array(QuizQuestionFields.extend({
        options: z.array(QuizOptionSchema).min(2).max(4),
    }).refine(hasValidOptionIds)).min(1).refine(hasUniqueQuestionIds),
});

export type QuizOption = z.infer<typeof QuizOptionSchema>;
export type QuizQuestion = z.infer<typeof QuizQuestionSchema>;
export type Quiz = z.infer<typeof QuizSchema>;

export interface QuizResult {
    score: number;
    totalQuestions: number;
    correctAnswers: string[]; // Array of question IDs
    wrongAnswers: string[];   // Array of question IDs
    weakAreas: Record<string, number>; // conceptTag -> count of mistakes
    strongAreas: string[];
}
