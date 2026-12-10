import { generateContent } from '@/ai/client-dispatcher';
import { generateComparisonMapV2 } from '@/ai/compare/flow';
import { CompareMindMapSchema } from '@/ai/compare/schema';

jest.mock('@/ai/client-dispatcher', () => ({ generateContent: jest.fn() }));

it('keeps only links returned in the provided search evidence and supports one useful criterion', async () => {
  const goodUrl = 'https://example.org/weather';
  const inventedUrl = 'https://example.org/fiction';
  const result = {
    mode: 'compare', topic: 'Weather vs Climate', compareData: {
      root: { title: 'Weather vs Climate' },
      unityNexus: [],
      dimensions: [{
        name: 'Time scale', icon: 'clock', topicAInsight: 'Days', topicBInsight: 'Decades', neutralSynthesis: 'Useful for different plans.',
        sources: [goodUrl, inventedUrl].map(url => ({ url, claim: 'Time scale', confidence: 'medium' })),
      }],
      synthesisHorizon: { expertVerdict: 'Different time scales', futureEvolution: '' },
      relevantLinks: [goodUrl, inventedUrl].map(url => ({ url, title: 'Read more' })),
    },
  };
  expect(CompareMindMapSchema.safeParse(result).success).toBe(true);
  jest.mocked(generateContent).mockResolvedValue(result as never);
  const input = { topic1: 'Weather', topic2: 'Climate' };
  const withSearch = await generateComparisonMapV2({
    ...input, searchContextA: { query: 'Weather', timestamp: '2026-12-09T00:00:00Z', summary: 'Weather changes day by day.', sources: [{ title: 'Weather', url: goodUrl }] },
  });
  expect(withSearch.compareData.relevantLinks.map(link => link.url)).toEqual([goodUrl]);
  expect(withSearch.compareData.dimensions[0].sources?.map(source => source.url)).toEqual([goodUrl]);
  const withoutSearch = await generateComparisonMapV2(input);
  expect(withoutSearch.compareData.relevantLinks).toEqual([]);
  expect(withoutSearch.compareData.dimensions[0].sources).toEqual([]);
});
