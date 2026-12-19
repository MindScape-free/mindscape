import { extractPartialMindMap } from '@/lib/partial-mind-map';
import { isMapGenerationPartial } from '@/lib/map-generation-progress';

describe('extractPartialMindMap', () => {
  it('returns null for empty or non-JSON text', () => {
    expect(extractPartialMindMap('')).toBeNull();
    expect(extractPartialMindMap('Thinking about your topic...')).toBeNull();
  });

  it('extracts completed branches and counts from truncated JSON', () => {
    const partialJson = `{"shortTitle":"Solar System","subTopics":[
      {"name":"Inner Planets","categories":[{"name":"Rocky","subCategories":[{"name":"Mercury"},{"name":"Venus"}]}]},
      {"name":"Outer Giants","categories":[{"name":"Gas","subCategories":[{"name":"Jupiter"`;
    const result = extractPartialMindMap(partialJson);
    expect(result).toMatchObject({
      shortTitle: 'Solar System',
      branches: [
        { name: 'Inner Planets', categoryCount: 1, conceptCount: 2 },
        { name: 'Outer Giants', categoryCount: 1, conceptCount: 1 },
      ],
      totalConcepts: 3,
    });
  });

  it('skips branches that do not yet have a name', () => {
    const partialJson = `{"subTopics":[{"icon":"planet"}]}`;
    expect(extractPartialMindMap(partialJson)).toBeNull();
  });
});

it('keeps position-based IDs for named nodes and supplies safe preview defaults', () => {
  const early = extractPartialMindMap('{"topic":"Space","subTopics":[{},{"name":"Planets","categories":[{},{"name":"Rocky","subCategories":[{},{"name":"Venus"');
  const later = extractPartialMindMap(JSON.stringify({
    topic: 'Space',
    subTopics: [{}, { name: 'Planets', categories: [{}, { name: 'Rocky', subCategories: [{}, { name: 'Venus', description: 'Second planet.' }, { name: '   ' }, { name: 'Earth' }] }] }],
  }));
  expect(early?.previewMap).toEqual({
    topic: 'Space', icon: 'sparkles', shortTitle: undefined, subTopics: [{
      id: 'stream-b-1', name: 'Planets', icon: 'sparkles', categories: [{
        id: 'stream-c-1-1', name: 'Rocky', icon: 'sparkles', subCategories: [
          { id: 'stream-s-1-1-1', name: 'Venus', description: '', icon: 'sparkles' },
        ],
      }],
    }],
  });
  expect(later?.previewMap?.subTopics[0].categories[0].subCategories).toEqual([
    { id: 'stream-s-1-1-1', name: 'Venus', description: 'Second planet.', icon: 'sparkles' },
    { id: 'stream-s-1-1-3', name: 'Earth', description: '', icon: 'sparkles' },
  ]);
  expect(later?.totalConcepts).toBe(2);
});


it('accepts legacy counters and rejects incomplete preview data on the wire', () => {
  const counters = { branches: [{ name: 'Planets', categoryCount: 0, conceptCount: 0 }], totalConcepts: 0 };
  expect(isMapGenerationPartial(counters)).toBe(true);
  expect(isMapGenerationPartial({ ...counters, previewMap: { topic: 'Space', icon: 'sparkles', subTopics: [null] } })).toBe(false);
  expect(isMapGenerationPartial(extractPartialMindMap('{"topic":"Space","subTopics":[{"name":"Planets"}]}'))).toBe(true);
});
