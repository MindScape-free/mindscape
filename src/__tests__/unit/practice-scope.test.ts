jest.mock('@/ai/client-dispatcher', () => ({ generateContent: jest.fn().mockResolvedValue({ questions: ['What changes?'] }) }));
jest.mock('@/lib/mindscape-data', () => ({ mindscapeMap: { topic: 'MindScape' } }));

import { generateContent } from '@/ai/client-dispatcher';
import { generateRelatedQuestions } from '@/ai/flows/generate-related-questions';
import { buildPracticeScope, buildNodeQAChatMessage, normalizeLegacyNodeQA, practiceQuestionForChat } from '@/lib/practice-scope';

const provider = jest.mocked(generateContent);

it('distinguishes identical node labels by their ancestors and keeps child scope appropriate to the level', () => {
  const category = buildPracticeScope('Category', { name: 'Heat', subCategories: [{ name: 'Heat transfer' }] }, ['Physics', 'Thermodynamics']);
  const concept = buildPracticeScope('Concept', { name: 'Heat', description: 'A sensory perception', subCategories: [{ name: 'Not part of the concept' }] }, ['Biology', 'Senses']);
  const branch = buildPracticeScope('Sub-topic', { name: 'Heat', categories: [{ name: 'Temperature' }], subCategories: [{ name: 'Not a direct child' }] }, ['Physics']);
  expect(category).toMatchObject({ childTopics: ['Heat transfer'], ancestors: ['Physics', 'Thermodynamics'] });
  expect(concept).toMatchObject({ childTopics: [], notes: 'A sensory perception', ancestors: ['Biology', 'Senses'] });
  expect(branch.childTopics).toEqual(['Temperature']);
  expect(practiceQuestionForChat(concept, 'How is heat perceived?')).toContain('selected concept "Heat" only');
  expect(practiceQuestionForChat(concept, 'How is heat perceived?')).toContain('How is heat perceived?');
});

it('uses only the selected node when generating practice questions, even for a node named MindScape', async () => {
  const scope = buildPracticeScope('Concept', { name: 'MindScape', description: 'selected node notes' }, ['App Design']);
  await generateRelatedQuestions({ topic: scope.topic, practiceScope: scope, mindMapData: { topic: 'unrelated sibling' }, pdfContext: 'unrelated document', history: [{ role: 'user', content: 'unrelated history' }] });
  const request = provider.mock.lastCall?.[0];
  expect(request?.systemPrompt).toContain('selected node only');
  expect(request?.systemPrompt).not.toContain('official MindScape User Guide');
  expect(request?.userPrompt).not.toContain('unrelated');
  expect(JSON.parse(request?.userPrompt ?? '{}')).toEqual(scope);
});

it('leaves the normal map-wide follow-up behavior unchanged', async () => {
  await generateRelatedQuestions({ topic: 'Physics', mindMapData: { topic: 'Physics' } });
  expect(provider.mock.lastCall?.[0].systemPrompt).toContain('DIFFERENT node');
  expect(provider.mock.lastCall?.[0].systemPrompt).toContain('Map structure:');
});

it.each([
  ['short', '2 to 3 sentences'],
  ['standard', '1 to 2 short paragraphs'],
  ['detailed', 'add relevant steps or examples'],
] as const)('passes %s answer guidance without losing node scope', (depth, expected) => {
  const scope = buildPracticeScope('Concept', { name: 'Dust grains' }, ['Star formation']);
  const prompt = practiceQuestionForChat(scope, 'What are they made of?', depth);
  expect(prompt).toContain(expected);
  expect(prompt).toContain('selected concept "Dust grains" only');
  expect(prompt).toContain('Parent topics are context only: Star formation.');
  expect(prompt).toMatch(/What are they made of\?$/);
});

it('separates the visible Q&A question from the instructions, including already-saved turns', () => {
  const scope = buildPracticeScope('Concept', { name: 'Dust grains' }, ['Star formation']);
  const question = 'What are they made of?';
  const payload = buildNodeQAChatMessage(scope, question, 'detailed');
  expect(payload.content).toBe(question);
  expect(payload.modelPrompt).toContain('Give a detailed answer');
  const legacy = { id: 'q1', role: 'user', type: 'text', timestamp: 0, content: payload.modelPrompt } as const;
  expect(normalizeLegacyNodeQA(legacy)).toMatchObject(payload);
  expect(legacy.content).toBe(payload.modelPrompt);
  const manual = { ...legacy, content: 'Give a detailed answer. What are they made of?' };
  expect(normalizeLegacyNodeQA(manual)).toBe(manual);
});
