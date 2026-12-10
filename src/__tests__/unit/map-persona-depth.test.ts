import { generateMindMap } from '@/ai/flows/generate-mind-map';
import { generateContent } from '@/ai/client-dispatcher';

jest.mock('@/ai/client-dispatcher', () => ({ generateContent: jest.fn().mockResolvedValue({ subTopics: [] }) }));

it.each([
  ['concise', 'detailed', 'PERSONA: Concise', 'DENSITY: subTopics: 4-6'],
  ['sage', 'quick', 'PERSONA: Cognitive Sage', 'DENSITY: subTopics: 2-3'],
] as const)('applies %s language without changing %s map depth', async (persona, depth, style, density) => {
  await generateMindMap({ topic: 'How stars form', persona, depth });
  const prompt = jest.mocked(generateContent).mock.lastCall?.[0].userPrompt;
  expect(prompt).toEqual(expect.stringContaining(style));
  expect(prompt?.replace(/\u2013/g, '-')).toEqual(expect.stringContaining(density));
});
