import type { MindMapData } from '@/types/mind-map';

/** Only topology and visible labels can make the nested-map list stale. */
export function canvasHierarchyKey(map?: MindMapData) {
  if (!map?.id) return '';
  const edges = (map.nestedExpansions ?? []).map(item => [
    item.id, item.topic, item.parentMapId, item.status
  ]);
  return JSON.stringify([map.id, map.parentMapId, map.isSubMap, map.topic, map.icon, edges]);
}
