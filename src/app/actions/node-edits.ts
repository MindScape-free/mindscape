'use server';

import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { requireAuth } from '@/lib/require-auth';
import { rateLimit } from '@/lib/rate-limit';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { generateMindMapAction } from '@/app/actions/generation';
import { normalizeMindMapNodeIds } from '@/lib/node-identity';
import { applyNodeEdit, countMapNodes, findEditTarget, findLegacyEditTarget, linkedNodeMaps, subtreeNodes } from '@/lib/node-edits';
import type { NodeEditPreview } from '@/lib/node-edits';
import type { NestedExpansionItem, SingleMindMapData, SubCategory, SubTopic } from '@/types/mind-map';

const idSchema = z.string().uuid();
const inputSchema = z.object({
  mapId: idSchema, nodeId: idSchema, operation: z.enum(['delete', 'regenerate', 'extend']),
  legacy: z.object({
    revision: z.string().min(1).max(64), path: z.array(z.number().int().nonnegative()).min(1).max(3),
    name: z.string().min(1).max(2000),
  }).optional(),
});
const confirmSchema = inputSchema.extend({
  token: z.string().regex(/^[0-9a-f]{64}$/), deleteLinked: z.boolean(),
  language: z.string().max(80).optional(),
  provider: z.enum(['freellmapi', 'openrouter', 'nvidia', 'pollinations']).optional(),
  model: z.string().max(256).optional(),
});
type Input = z.infer<typeof inputSchema>;

async function getPlan(owner: string, input: Input) {
  const db = getSupabaseAdmin();
  const { data: map, error } = await db.from('mindmaps').select('id,topic,mode,depth,ai_persona,updated_at,content')
    .eq('id', input.mapId).eq('user_id', owner).maybeSingle();
  if (error) throw new Error('Could not check your map. Try again.');
  if (!map || map.mode === 'compare') throw new Error('Only the owner of a saved learning map can edit its nodes.');

  const topics = map.content?.subTopics as SubTopic[] | undefined;
  const target = Array.isArray(topics) && (findEditTarget(topics, input.nodeId)
    ?? (input.legacy && findLegacyEditTarget(topics, input.legacy, map.updated_at)));
  if (!target || !topics) throw new Error('This node is not saved or has changed. Save the map in Canvas or reopen it before editing.');
  if (input.operation === 'extend' && target.concept) throw new Error('Generate more nodes is available for sub-topics and categories.');

  // Scope every read to the verified owner. Paginate so the preview never silently truncates links.
  const rows: Array<{ id: string; topic: string; parent_map_id: string | null; updated_at: string | null; parent: string | null; origin: string | null }> = [];
  for (let offset = 0; offset <= 5000; offset += 500) {
    const batch = await db.from('mindmaps').select('id,topic,parent_map_id,updated_at,parent:content->>parentMapId,origin:content->>sourceNodeId')
      .eq('user_id', owner).order('id').range(offset, offset + 499);
    if (batch.error || !batch.data) throw new Error('Could not check linked sub-maps. Nothing was changed.');
    rows.push(...batch.data);
    if (batch.data.length < 500) break;
    if (offset === 5000) throw new Error('This map collection is too large to edit safely here.');
  }
  const revisions = rows.map(row => ({ id: row.id, revision: row.updated_at }));
  if (revisions.find(row => row.id === map.id)?.revision !== map.updated_at) {
    throw new Error('This map changed while it was being checked. Open the action again.');
  }
  const existingNested = Array.isArray(map.content?.nestedExpansions) ? map.content.nestedExpansions as NestedExpansionItem[] : [];
  const savedIds = new Set(rows.map(row => row.id));
  const linkRows = rows.map(row => ({ ...row, content: { parentMapId: row.parent ?? undefined, sourceNodeId: row.origin ?? undefined } }));
  const legacyRows = existingNested.filter(item => item?.id && item.topic && !savedIds.has(item.id)).map(item => ({
    id: item.id, topic: item.topic, parent_map_id: item.parentMapId ?? map.id, content: null,
  }));
  const links = input.operation === 'extend' ? { linked: [], uncertain: false } : linkedNodeMaps(topics, target, map.id, [...linkRows, ...legacyRows]);
  const oldNodes = subtreeNodes(target);
  const embedded = input.operation === 'extend' ? [] : oldNodes.flatMap(node => {
    const old = (node as SubCategory).nestedExpansion;
    if (!old?.id || !Array.isArray(old.subCategories)) return [];
    const fullData: SingleMindMapData = {
      id: old.id, topic: old.topic, mode: 'single', icon: old.icon,
      isSubMap: true, parentMapId: map.id,
      subTopics: [{ name: old.topic, icon: old.icon, categories: [
        { name: 'Concepts', icon: old.icon, subCategories: old.subCategories },
      ] }],
    };
    return [{ ...old, parentName: node.name, parentMapId: map.id, depth: 1, createdAt: old.createdAt ?? 0, fullData }];
  });
  // Legacy embedded records may have no durable origin. Keep those unless attribution is known.
  const linked = [...new Map([...links.linked, ...embedded.map(item => ({ id: item.id, title: item.topic }))].map(item => [item.id, item])).values()];
  const token = createHash('sha256').update(JSON.stringify({
    input, revisions, linked, uncertain: links.uncertain,
  })).digest('hex');
  const preview: NodeEditPreview = { token, name: target.node.name, kind: target.kind, linked, uncertain: links.uncertain, descendantNodes: oldNodes.length - 1 };
  return { db, map, topics, target, revisions, preview, embedded, existingNested, deleteIds: links.linked.filter(item => savedIds.has(item.id)).map(item => item.id) };
}

async function checkNodeEditReady(db: ReturnType<typeof getSupabaseAdmin>, owner: string, mapId: string) {
  const { data, error } = await db.rpc('commit_mindmap_node_edit', {
    p_owner: owner, p_map: mapId, p_expected: [], p_scope: null, p_delete: [],
  });
  if (error?.code === 'PGRST202') throw new Error('Node edits need the database update before they can be saved.');
  if (error || !data) throw new Error('Could not verify that node edits are available.');
}

export async function previewMindMapNodeEdit(request: unknown): Promise<{ preview?: NodeEditPreview; error?: string }> {
  const parsed = inputSchema.safeParse(request);
  if (!parsed.success) return { error: 'Choose a saved node and a valid action.' };
  try {
    const owner = await requireAuth();
    const plan = await getPlan(owner, parsed.data);
    await checkNodeEditReady(plan.db, owner, parsed.data.mapId);
    return { preview: plan.preview };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Could not check this node.' };
  }
}

export async function commitMindMapNodeEdit(request: unknown) {
  const parsed = confirmSchema.safeParse(request);
  if (!parsed.success) return { error: 'Choose a saved node and confirm its changes.' };
  const { token, operation, deleteLinked, mapId, nodeId, legacy, provider, model, language } = parsed.data;
  try {
    const owner = await requireAuth();
    const limit = await rateLimit(`node-edit:${owner}`, 'ai');
    if (!limit.success) return { error: 'Too many map edits. Wait a moment and try again.' };
    const plan = await getPlan(owner, { mapId, nodeId, operation, legacy });
    if (plan.preview.token !== token) return { error: 'This map or its linked sub-maps changed. Close this dialog and review the action again.' };
    if (deleteLinked && (plan.preview.uncertain || operation === 'extend' || !plan.preview.linked.length)) {
      return { error: 'These linked sub-maps cannot be safely deleted from this dialog.' };
    }

    await checkNodeEditReady(plan.db, owner, mapId);
    let generated: Pick<SingleMindMapData, 'subTopics' | 'thought' | 'summary'> | undefined;
    if (operation !== 'delete') {
      const ancestors = [plan.map.topic, ...(plan.target.category ? [plan.target.topic.name] : []),
        ...(plan.target.concept ? [plan.target.category!.name] : [])];
      const known = (plan.target.category ? plan.target.category.subCategories : plan.target.topic.categories).map(item => item.name).join(', ');
      const context = [
        'Work only on the selected learning idea in the following map outline.',
        `Map path: ${ancestors.join(' > ')} > ${plan.target.node.name}`,
        operation === 'extend'
          ? `Propose different ${plan.target.category ? 'learning concepts' : 'categories'}, not these existing titles: ${known}`
          : 'Offer a fresh explanation and child structure for that exact idea, not for the entire map.',
      ].join('\n').slice(0, 7500);
      const depth = plan.map.depth === 'deep' ? 'detailed' : plan.map.depth === 'low' ? 'quick' : 'balanced';
      const response = await generateMindMapAction({
        topic: plan.target.node.name.trim().slice(0, 1950), parentTopic: plan.map.topic.slice(0, 1950),
        context, depth, persona: plan.map.ai_persona ?? undefined, targetLang: language,
      }, { provider, model });
      if (!response.data || response.error || response.data.mode === 'compare') {
        return { error: 'The AI could not prepare this edit. Nothing was changed.' };
      }
      generated = response.data;
    }
    const { data: normalized } = normalizeMindMapNodeIds({
      topic: plan.map.topic, mode: 'single', subTopics: applyNodeEdit(plan.topics, plan.target, operation, generated),
    });
    const deletedIds = deleteLinked ? plan.deleteIds : [];
    const removeLegacy = new Set(deleteLinked ? plan.preview.linked.map(item => item.id) : []);
    const retained = [...new Map([
      ...plan.existingNested.filter(item => !removeLegacy.has(item.id)),
      ...(!deleteLinked ? plan.embedded : []),
    ].map(item => [item.id, item])).values()];
    const update = {
      subTopics: normalized.subTopics,
      nodeTreeVersion: randomUUID(),
      nodeCount: countMapNodes(normalized.subTopics),
      nestedExpansions: retained,
    };
    const { data: updatedAt, error } = await plan.db.rpc('commit_mindmap_node_edit', {
      p_owner: owner, p_map: mapId, p_expected: plan.revisions, p_scope: update, p_delete: deletedIds,
    });
    if (error || !updatedAt) {
      if (error?.code === 'PGRST202') return { error: 'Node edits need the database update before they can be saved.' };
      if (['40001', '55P03'].includes(error?.code ?? '')) return { error: 'The map changed or is busy. Open the action again. Nothing was changed.' };
      console.warn('Map node edit could not commit:', error?.code ?? 'missing result');
      return { error: 'Could not save this edit. Nothing was changed.' };
    }
    return { update, deletedIds, updatedAt: String(updatedAt) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Could not edit this node.' };
  }
}
