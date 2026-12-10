import type { Category, MindMapData, SingleMindMapData, SubCategory, SubTopic } from '@/types/mind-map';
import { isUUIDv4 } from './node-identity';

export type NodeEditOperation = 'delete' | 'regenerate' | 'extend';
export type NodeEditKind = 'Sub-topic' | 'Category' | 'Concept';
export type NodeEditPreview = {
  token: string;
  name: string;
  kind: NodeEditKind;
  linked: { id: string; title: string }[];
  uncertain: boolean;
  descendantNodes: number;
};
type MapNode = SubTopic | Category | SubCategory;
export type NodeTarget = { topic: SubTopic; category?: Category; concept?: SubCategory; node: MapNode; kind: NodeEditKind };
type LinkRow = { id: string; topic: string; parent_map_id: string | null; content: { parentMapId?: string; sourceNodeId?: string } | null };

export function findEditTarget(topics: SubTopic[], id: string): NodeTarget | undefined {
  const found: NodeTarget[] = [];
  for (const topic of topics) {
    if (topic.id === id) found.push({ topic, node: topic, kind: 'Sub-topic' });
    for (const category of topic.categories ?? []) {
      if (category.id === id) found.push({ topic, category, node: category, kind: 'Category' });
      for (const concept of category.subCategories ?? []) {
        if (concept.id === id) found.push({ topic, category, concept, node: concept, kind: 'Concept' });
      }
    }
  }
  return found.length === 1 ? found[0] : undefined;
}

export type LegacyNodeSelection = { revision: string; path: number[]; name: string };

export function canOfferNodeEdit(map: MindMapData | undefined, userId: string | undefined, readOnly: boolean) {
  return Boolean(map && userId && map.userId === userId && !readOnly && map.mode !== 'compare'
    && (isUUIDv4(map.id) || (!map.id && map.canvasDraftId)));
}

export function getLegacyNodeSelection(topics: SubTopic[], id: string, revision: unknown): LegacyNodeSelection | undefined {
  if (typeof revision !== 'string' || !revision) return;
  const target = findEditTarget(topics, id);
  if (!target) return;
  const path = [topics.indexOf(target.topic)];
  if (target.category) path.push(target.topic.categories.indexOf(target.category));
  if (target.concept && target.category) path.push(target.category.subCategories.indexOf(target.concept));
  return { revision, path, name: target.node.name };
}

export function findLegacyEditTarget(topics: SubTopic[], selection: LegacyNodeSelection, revision: string | null): NodeTarget | undefined {
  if (selection.revision !== revision) return;
  const [ti, ci, si] = selection.path;
  const topic = topics[ti];
  if (!topic) return;
  const category = ci === undefined ? undefined : topic.categories?.[ci];
  if (ci !== undefined && !category) return;
  const concept = si === undefined ? undefined : category?.subCategories?.[si];
  if (si !== undefined && !concept) return;
  const node = concept ?? category ?? topic;
  // Positional recovery is only for legacy nodes without a durable ID.
  if (isUUIDv4(node.id) || node.name !== selection.name) return;
  return { topic, category, concept, node, kind: concept ? 'Concept' : category ? 'Category' : 'Sub-topic' };
}

export function subtreeNodes(target: NodeTarget): MapNode[] {
  if (target.concept) return [target.concept];
  if (target.category) return [target.category, ...(target.category.subCategories ?? [])];
  const categories = target.topic.categories ?? [];
  return [target.topic, ...categories.flatMap(category => [category, ...(category.subCategories ?? [])])];
}

const label = (name: string) => name.normalize('NFKC').replace(/\[\d+\]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();

export function linkedNodeMaps(topics: SubTopic[], target: NodeTarget, parentId: string, rows: LinkRow[]) {
  const affected = subtreeNodes(target);
  const ids = new Set(affected.flatMap(node => node.id ? [node.id] : []));
  const names = new Set(affected.map(node => label(node.name)));
  const counts = new Map<string, number>();
  for (const topic of topics) for (const node of subtreeNodes({ topic, node: topic, kind: 'Sub-topic' })) {
    const key = label(node.name);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const byParent = new Map<string, LinkRow[]>();
  for (const row of rows) {
    const parent = row.parent_map_id ?? row.content?.parentMapId;
    if (parent) byParent.set(parent, [...(byParent.get(parent) ?? []), row]);
  }
  let uncertain = false;
  const linked: { id: string; title: string }[] = [];
  const seen = new Set([parentId]);
  const queue = (byParent.get(parentId) ?? []).filter(row => {
    const origin = row.content?.sourceNodeId;
    if (origin) return ids.has(origin);
    if (!names.has(label(row.topic))) return false;
    if (counts.get(label(row.topic)) === 1) return true;
    uncertain = true;
    return false;
  });
  for (let index = 0; index < queue.length; index++) {
    const row = queue[index];
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    linked.push({ id: row.id, title: row.topic });
    queue.push(...(byParent.get(row.id) ?? []));
  }
  return { linked: linked.sort((a, b) => a.id.localeCompare(b.id)), uncertain };
}

export function countMapNodes(topics: SubTopic[]) {
  return 1 + topics.reduce((count, topic) => count + subtreeNodes({ topic, node: topic, kind: 'Sub-topic' }).length, 0);
}

function appendDistinct<T extends MapNode>(existing: T[], candidates: T[], limit: number): T[] {
  const known = new Set(existing.map(item => label(item.name)));
  const fresh: T[] = [];
  for (const item of candidates) {
    const name = label(item.name);
    if (!name || known.has(name)) continue;
    known.add(name);
    fresh.push(item);
    if (fresh.length >= limit) break;
  }
  if (!fresh.length) throw new Error('The AI did not return any new nodes. Nothing was changed.');
  return [...existing, ...fresh];
}

export function applyNodeEdit(topics: SubTopic[], target: NodeTarget, operation: NodeEditOperation, generated?: Pick<SingleMindMapData, 'subTopics' | 'thought' | 'summary'>): SubTopic[] {
  const freshTopics = generated?.subTopics ?? [];
  const freshCategories = freshTopics.flatMap(topic => topic.categories ?? []).filter(item => item.subCategories?.length);
  const freshConcepts = freshCategories.flatMap(category => category.subCategories ?? []);
  if (operation === 'extend' && target.concept) throw new Error('Concepts do not have child nodes.');
  if (operation === 'regenerate' && !freshCategories.length) throw new Error('The AI did not return a complete replacement. Nothing was changed.');

  return topics.flatMap(topic => {
    if (topic !== target.topic) return [topic];
    if (!target.category) {
      if (operation === 'delete') return [];
      if (operation === 'extend') return [{ ...topic, categories: appendDistinct(topic.categories, freshCategories, 4) }];
      return [{ id: topic.id, name: topic.name, icon: topic.icon, insight: freshTopics.find(item => label(item.name) === label(topic.name))?.insight?.trim() || topic.insight, thought: generated?.thought || generated?.summary || freshTopics[0]?.thought, categories: freshCategories }];
    }
    return [{ ...topic, categories: topic.categories.flatMap(category => {
      if (category !== target.category) return [category];
      if (!target.concept) {
        if (operation === 'delete') return [];
        if (operation === 'extend') return [{ ...category, subCategories: appendDistinct(category.subCategories, freshConcepts, 6) }];
        return [{ id: category.id, name: category.name, icon: category.icon, insight: freshCategories.find(item => label(item.name) === label(category.name))?.insight?.trim() || category.insight, thought: generated?.thought || generated?.summary || freshTopics[0]?.thought, subCategories: freshConcepts }];
      }
      return [{ ...category, subCategories: category.subCategories.flatMap(concept => {
        if (concept !== target.concept) return [concept];
        if (operation === 'delete') return [];
        const description = generated?.thought?.trim() || generated?.summary?.trim();
        if (!description) throw new Error('The AI did not return a new explanation. Nothing was changed.');
        return [{ id: concept.id, name: concept.name, icon: concept.icon, description: description.slice(0, 2000) }];
      }) }];
    }) }];
  });
}
