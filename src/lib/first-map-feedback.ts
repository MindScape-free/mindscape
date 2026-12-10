export const FIRST_MAP_QUESTIONS = {
  explore: {
    question: 'How easy was it to find your way around your first map?',
    choices: { easy: 'Easy', somewhat: 'Took some exploring', difficult: 'Hard to find my way' },
  },
  branch: {
    question: 'Did Branch View make it easier to see how ideas connect?',
    choices: { easy: 'Yes', somewhat: 'Somewhat', difficult: 'Not yet' },
  },
  quiz: {
    question: 'How useful was opening a quiz from your map?',
    choices: { easy: 'Useful', somewhat: 'Somewhat useful', difficult: 'Not useful yet' },
  },
} as const;

export const RETURNING_MAP_QUESTIONS = {
  ...FIRST_MAP_QUESTIONS,
  explore: { ...FIRST_MAP_QUESTIONS.explore, question: 'How easy was it to find your way around this map?' },
} as const;

export type FirstMapContext = keyof typeof FIRST_MAP_QUESTIONS;
export type FirstMapAnswer = keyof typeof FIRST_MAP_QUESTIONS.explore.choices;
export type FirstMapFeedbackTotal = {
  first_map: boolean;
  context: FirstMapContext;
  answer: FirstMapAnswer;
  total: number;
};

export function isFirstMapContext(value: unknown): value is FirstMapContext {
  return typeof value === 'string' && Object.hasOwn(FIRST_MAP_QUESTIONS, value);
}

export function isFirstMapAnswer(value: unknown): value is FirstMapAnswer {
  return typeof value === 'string' && Object.hasOwn(FIRST_MAP_QUESTIONS.explore.choices, value);
}
