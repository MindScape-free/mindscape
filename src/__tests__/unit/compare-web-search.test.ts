import { generateComparisonMapAction } from '@/app/actions/generation';
import { generateSearchContext } from '@/app/actions/generateSearchContext';
import { resolveApiKey } from '@/app/actions/core-actions';
import { generateComparisonMapV2 } from '@/ai/compare/flow';

jest.mock('@/app/actions/generateSearchContext', () => ({ generateSearchContext: jest.fn() }));
jest.mock('@/app/actions/core-actions', () => ({ resolveApiKey: jest.fn() }));
jest.mock('@/ai/compare/flow', () => ({ generateComparisonMapV2: jest.fn() }));
jest.mock('@/ai/flows/generate-mind-map', () => ({}));
jest.mock('@/ai/flows/generate-mind-map-from-image', () => ({}));
jest.mock('@/ai/flows/youtube-mindmap', () => ({}));
jest.mock('@/ai/flows/generate-mind-map-from-pdf', () => ({}));
jest.mock('@/ai/flows/analyze-image-content', () => ({}));
jest.mock('@/ai/flows/generate-mind-map-from-text', () => ({}));
jest.mock('@/ai/flows/generate-mind-map-from-website', () => ({}));
jest.mock('@/app/actions/website', () => ({}));
jest.mock('@/lib/depth-analysis', () => ({}));

it('fails closed for retired comparison requests without calling a provider', async () => {
  const payload = { topic1: 'Solar power', topic2: 'Wind power', depth: 'medium' as const };
  await expect(generateComparisonMapAction({ ...payload, useSearch: true })).resolves.toMatchObject({ data: null, error: expect.stringContaining('retired') });
  expect(resolveApiKey).not.toHaveBeenCalled();
  expect(generateSearchContext).not.toHaveBeenCalled();
  expect(generateComparisonMapV2).not.toHaveBeenCalled();
});
