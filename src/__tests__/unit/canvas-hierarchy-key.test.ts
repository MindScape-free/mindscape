import { canvasHierarchyKey } from '@/lib/canvas-hierarchy-key';
import type { MindMapData } from '@/types/mind-map';

test('reloads hierarchy for links and labels but not edits to unrelated map content', () => {
  const original: MindMapData = {
    mode: 'single', id: 'map-1', topic: 'Root', subTopics: [],
    nestedExpansions: [{ id: 'child', topic: 'Child', parentMapId: 'map-1', createdAt: 1, parentName: 'Root', icon: 'circle', depth: 1, subCategories: [] }],
  };
  const links = original.nestedExpansions!;
  const key = canvasHierarchyKey(original);
  expect(canvasHierarchyKey({ ...original, summary: 'Changed', updatedAt: 123, pinnedMessages: [] })).toBe(key);
  expect(canvasHierarchyKey({ ...original, id: 'map-2' })).not.toBe(key);
  expect(canvasHierarchyKey({ ...original, parentMapId: 'parent' })).not.toBe(key);
  expect(canvasHierarchyKey({ ...original, nestedExpansions: [] })).not.toBe(key);
  expect(canvasHierarchyKey({ ...original, nestedExpansions: [{ ...links[0], status: 'completed' }] })).not.toBe(key);
});
