export const CHAT_ANSWER_LENGTHS = ['quick', 'standard', 'deep'] as const;
export type ChatAnswerLength = typeof CHAT_ANSWER_LENGTHS[number];
export const DEFAULT_CHAT_ANSWER_LENGTH: ChatAnswerLength = 'quick';

export const CHAT_ANSWER_LENGTH_OPTIONS = {
  quick: { label: 'Quick', description: 'One sentence when possible' },
  standard: { label: 'Standard', description: 'A short explanation with key points' },
  deep: { label: 'Deep Dive', description: 'Detailed reasoning and examples' },
} satisfies Record<ChatAnswerLength, { label: string; description: string }>;

const INSTRUCTIONS: Record<ChatAnswerLength, string> = {
  quick: 'Answer in one direct sentence whenever possible. Add a second sentence only for a necessary caveat or step. Do not add an intro, headings, a recap, examples, or further reading unless asked.',
  standard: 'Answer directly, then give the key points in one or two short paragraphs or up to four bullets. Include one short example only if useful.',
  deep: 'Start with the direct answer, then explain how and why. Use relevant examples, steps, and caveats. Organize longer explanations with headings or lists, without padding.',
};

export function chatAnswerLengthInstruction(length: ChatAnswerLength) {
  return [
    '## ANSWER LENGTH',
    'An explicit length, format, or depth request in the current user question takes priority over this default, the persona, and the length of earlier replies.',
    INSTRUCTIONS[length],
  ].join('\n');
}
