import { applyNodeEdit, countMapNodes, findEditTarget, linkedNodeMaps } from '@/lib/node-edits';
import type { SingleMindMapData, SubTopic } from '@/types/mind-map';

const existing: SubTopic[] = [
  { id: 'a', name: 'Astronomy', icon: 'star', categories: [{ id: 'b', name: 'Stars', icon: 'star', subCategories: [{ id: 'c', name: 'Flares', description: 'Old explanation' }] }] },
  { id: 'd', name: 'Geology', icon: 'mountain', categories: [{ id: 'e', name: 'Rocks', icon: 'circle', subCategories: [{ id: 'f', name: 'Flares', description: 'Unrelated' }] }] },
];
const generated: SingleMindMapData = {
  mode: 'single', topic: 'Stars', summary: 'Fresh explanation',
  subTopics: [{ id: 'new-t', name: 'Star ideas', icon: 'sparkles', categories: [
    { id: 'new-g1', name: 'stars', icon: 'star', subCategories: [
      { id: 'new-l1', name: 'flares', description: 'Duplicate' },
      { id: 'new-l2', name: 'Supernovas', description: 'New concept' },
    ] },
    { id: 'new-g2', name: 'Light', icon: 'sun', subCategories: [{ id: 'new-l3', name: 'Brightness', description: 'New details' }] },
  ] }],
};

test('deleting a category removes only its subtree and updates the hierarchy count', () => {
  const result = applyNodeEdit(existing, findEditTarget(existing, 'b')!, 'delete');
  expect(result[0].categories).toEqual([]);
  expect(result[1]).toBe(existing[1]);
  expect(countMapNodes(result)).toBe(5);
  expect(existing[0].categories).toHaveLength(1);
});

test('regeneration stays in place and retains the chosen node identity', () => {
  const result = applyNodeEdit(existing, findEditTarget(existing, 'c')!, 'regenerate', generated);
  expect(result[0].categories[0].subCategories).toEqual([{ id: 'c', name: 'Flares', description: 'Fresh explanation' }]);
  expect(result[1]).toBe(existing[1]);
});

test('generates more children without modifying existing ones or appending duplicate titles', () => {
  const moreCategories = applyNodeEdit(existing, findEditTarget(existing, 'a')!, 'extend', generated);
  expect(moreCategories[0].categories.map(item => item.name)).toEqual(['Stars', 'Light']);
  expect(moreCategories[0].categories[0]).toBe(existing[0].categories[0]);
  const moreConcepts = applyNodeEdit(existing, findEditTarget(existing, 'b')!, 'extend', generated);
  expect(moreConcepts[0].categories[0].subCategories.map(item => item.name)).toEqual(['Flares', 'Supernovas', 'Brightness']);
  expect(moreConcepts[0].categories[0].subCategories[0]).toBe(existing[0].categories[0].subCategories[0]);
  expect(() => applyNodeEdit(existing, findEditTarget(existing, 'c')!, 'extend', generated)).toThrow('Concepts do not have child nodes');
});

test('rejects ambiguous IDs and keeps unrelated and ambiguous legacy sub-maps out of a deletion plan', () => {
  expect(findEditTarget([...existing, { ...existing[0] }], 'a')).toBeUndefined();
  const result = linkedNodeMaps(existing, findEditTarget(existing, 'a')!, 'p', [
    { id: 'direct', topic: 'Renamed', parent_map_id: 'p', content: { sourceNodeId: 'c' } },
    { id: 'grand', topic: 'Child', parent_map_id: 'direct', content: null },
    { id: 'unrelated', topic: 'Flares', parent_map_id: 'p', content: { sourceNodeId: 'f' } },
    { id: 'ambiguous', topic: 'Flares', parent_map_id: 'p', content: null },
    { id: 'unique', topic: 'Stars', parent_map_id: null, content: { parentMapId: 'p' } },
  ]);
  expect(result.uncertain).toBe(true);
  expect(result.linked.map(item => item.id)).toEqual(['direct', 'grand', 'unique']);
});

test('regenerating a sub-topic keeps its insight unless the same named node has a fresh one', () => {
  const original = [{ ...existing[0], insight: 'Saved overview of the branch' }];
  const target = findEditTarget(original, 'a')!;
  expect(applyNodeEdit(original, target, 'regenerate', generated)[0].insight).toBe('Saved overview of the branch');
  const newDraft = { ...generated, subTopics: [{ ...generated.subTopics[0], name: 'Astronomy', insight: 'New astronomical insight' }] };
  expect(applyNodeEdit(original, target, 'regenerate', newDraft)[0].insight).toBe('New astronomical insight');
});
