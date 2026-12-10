/** @jest-environment node */
import { generateContent } from '@/ai/client-dispatcher';
import { generateMindMap } from '@/ai/flows/generate-mind-map';
import { generateMindMapFromText } from '@/ai/flows/generate-mind-map-from-text';
import { NODE_DESCRIPTION_RULE } from '@/ai/prompt-helpers';

jest.mock('@/ai/client-dispatcher', () => ({ generateContent: jest.fn() }));
jest.mock('@/knowledge-engine', () => ({ analyzeDocument: () => ({ structuredContext: '' }) }));

const description = 'Rain droplets refract sunlight. Different wavelengths bend by different amounts.';
const map = { topic: 'Rainbows', subTopics: [{
  name: 'Light', categories: [{ name: 'Refraction', subCategories: [{ name: 'Rain droplets', description }] }],
}] };

it('requests two short sentences in topic and Combine Sources maps', async () => {
  const generate = jest.mocked(generateContent).mockResolvedValue(map);
  await expect(generateMindMap({ topic: 'Rainbows' })).resolves.toEqual(map);
  await expect(generateMindMapFromText({
    text: 'Rainbows',
    context: '--- SOURCE: Optics notes (TEXT) ---\nRain droplets refract sunlight.',
    persona: 'concise',
    depth: 'low',
  })).resolves.toEqual(map);

  expect(generate.mock.calls[0][0].userPrompt).toContain(NODE_DESCRIPTION_RULE);
  expect(generate.mock.calls[1][0].systemPrompt).toContain(NODE_DESCRIPTION_RULE);
  expect(generate.mock.calls[1][0].systemPrompt).not.toMatch(/Descriptions MAX 10 words|keywords only/i);
});
