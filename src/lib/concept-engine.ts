/**
 * MindScape Concept Engine (Phase 3: Knowledge Index)
 * 
 * Implements the user-scoped relational knowledge foundation:
 * 1. concepts: Authoritative user-scoped concept identities.
 * 2. map_concepts: Junction linking mind map nodes (logical UUIDs) to concepts.
 * 
 * Core Invariants:
 * - Map Node ≠ Concept.
 * - Concepts are strictly user-scoped (user_id = auth.uid()).
 * - Concept identity is (user_id, domain, canonical_key).
 * - Canonicalization is conservative; no destructive semantic merging.
 * - Stale junctions are reconciled when nodes are removed from a map.
 * - Indexing is decoupled/additive and never breaks canvas persistence.
 */

import { SupabaseClient } from '@supabase/supabase-js';
import { MindMapData, SingleMindMapData, CompareMindMapData } from '@/types/mind-map';
import { isUUIDv4 } from './node-identity';

export interface ConceptRecord {
  id: string;
  userId: string;
  canonicalKey: string;
  name: string;
  domain: string;
  description?: string | null;
  status: string;
  aliases: string[];
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NodeConceptInput {
  nodeId: string;
  conceptName: string;
  description?: string;
  domain?: string;
}

/**
 * Normalizes a display label into a stable, canonical key.
 * Conservative normalization: lower-case, alphanumeric hyphens only.
 * Does not perform lossy semantic merging.
 */
export function normalizeCanonicalKey(label: string): string {
  if (!label || typeof label !== 'string') return '';
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Resolves an existing concept or creates a new one under (user_id, domain, canonical_key).
 * Strictly user-scoped. The authenticated user is derived from session.
 */
export async function resolveOrCreateConcept(
  supabase: SupabaseClient,
  userId: string,
  input: {
    name: string;
    domain?: string;
    description?: string;
    aliases?: string[];
  }
): Promise<ConceptRecord> {
  const cleanName = input.name.trim();
  const domain = (input.domain || 'general').trim().toLowerCase();
  const canonicalKey = normalizeCanonicalKey(cleanName);

  if (!canonicalKey) {
    throw new Error('Cannot create concept with empty canonical key');
  }

  // 1. Check if concept already exists globally by canonical_key
  const { data: existing, error: fetchError } = await supabase
    .from('concepts')
    .select('*')
    .eq('canonical_key', canonicalKey)
    .maybeSingle();

  if (fetchError) {
    throw fetchError;
  }

  if (existing) {
    // If soft-deleted or reactivated, update status and aliases
    const aliases = Array.isArray(existing.aliases) ? existing.aliases : [];
    const newAliases = (input.aliases || []).filter((a) => !aliases.includes(a));

    if (existing.status === 'deleted' || newAliases.length > 0) {
      const { data: updated, error: updateError } = await supabase
        .from('concepts')
        .update({
          status: 'active',
          deleted_at: null,
          aliases: [...aliases, ...newAliases],
          updated_at: new Date().toISOString(),
        })
        .eq('id', existing.id)
        .select('*')
        .single();

      if (!updateError && updated) {
        return mapConceptRow(updated);
      }
    }
    return mapConceptRow(existing);
  }

  // 2. Insert fresh concept (user_id records creator provenance metadata)
  const { data: inserted, error: insertError } = await supabase
    .from('concepts')
    .insert({
      user_id: userId,
      canonical_key: canonicalKey,
      name: cleanName,
      domain,
      description: input.description || null,
      status: 'active',
      aliases: input.aliases || [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .select('*')
    .single();

  if (insertError) {
    // Concurrent insert race condition: fetch the row created by other transaction globally
    if (insertError.code === '23505') {
      const { data: retry } = await supabase
        .from('concepts')
        .select('*')
        .eq('canonical_key', canonicalKey)
        .single();
      if (retry) return mapConceptRow(retry);
    }
    throw insertError;
  }

  return mapConceptRow(inserted);
}

/**
 * Extracts candidate concepts from mind map nodes that have valid UUIDv4 IDs.
 */
export function extractConceptsFromMap(mapData: MindMapData): NodeConceptInput[] {
  const results: NodeConceptInput[] = [];
  if (!mapData) return results;

  const domain = mapData.topic ? normalizeCanonicalKey(mapData.topic) : 'general';

  if (mapData.mode === 'compare' && (mapData as CompareMindMapData).compareData) {
    const compare = mapData as CompareMindMapData;
    (compare.compareData.unityNexus || []).forEach((n: any) => {
      if (n.id && isUUIDv4(n.id) && (n.title || n.name)) {
        results.push({
          nodeId: n.id,
          conceptName: n.title || n.name,
          description: n.description,
          domain,
        });
      }
    });
    return results;
  }

  const single = mapData as SingleMindMapData;
  (single.subTopics || []).forEach((st) => {
    if (st.id && isUUIDv4(st.id) && st.name) {
      results.push({
        nodeId: st.id,
        conceptName: st.name,
        description: st.insight,
        domain,
      });
    }

    (st.categories || []).forEach((cat) => {
      if (cat.id && isUUIDv4(cat.id) && cat.name) {
        results.push({
          nodeId: cat.id,
          conceptName: cat.name,
          description: cat.insight,
          domain,
        });
      }

      (cat.subCategories || []).forEach((sub) => {
        if (sub.id && isUUIDv4(sub.id) && sub.name) {
          results.push({
            nodeId: sub.id,
            conceptName: sub.name,
            description: sub.description,
            domain,
          });
        }
      });
    });
  });

  return results;
}

/**
 * Synchronizes map_concepts for a mind map:
 * 1. Resolves/creates concepts for all nodes.
 * 2. Upserts map_concepts junctions.
 * 3. Reconciles and deletes stale junctions for removed nodes.
 */
export async function syncMapConcepts(
  supabase: SupabaseClient,
  userId: string,
  mapId: string,
  nodeConcepts: NodeConceptInput[]
): Promise<{ indexedCount: number; removedStaleCount: number }> {
  if (!nodeConcepts || nodeConcepts.length === 0) {
    // If map has no concepts, remove all junctions for this map
    const { error: delErr } = await supabase
      .from('map_concepts')
      .delete()
      .eq('map_id', mapId)
      .eq('user_id', userId);
    if (delErr) {
      console.warn('Non-fatal: failed to clear stale map_concepts:', delErr);
    }
    return { indexedCount: 0, removedStaleCount: 0 };
  }

  const activeNodeIds = new Set<string>();
  let indexedCount = 0;

  // Resolve and upsert each concept junction
  for (const item of nodeConcepts) {
    activeNodeIds.add(item.nodeId);
    try {
      const concept = await resolveOrCreateConcept(supabase, userId, {
        name: item.conceptName,
        domain: item.domain,
        description: item.description,
      });

      const { error: junctionError } = await supabase
        .from('map_concepts')
        .upsert(
          {
            user_id: userId,
            map_id: mapId,
            node_id: item.nodeId,
            concept_id: concept.id,
            created_at: new Date().toISOString(),
          },
          { onConflict: 'map_id,node_id,concept_id' }
        );

      if (!junctionError) {
        indexedCount++;
      }
    } catch (err) {
      console.warn(`Non-fatal: could not index concept ${item.conceptName}:`, err);
    }
  }

  // Reconcile stale junctions: delete junctions for nodes no longer in activeNodeIds
  let removedStaleCount = 0;
  const { data: existingJunctions } = await supabase
    .from('map_concepts')
    .select('id, node_id')
    .eq('map_id', mapId)
    .eq('user_id', userId);

  if (existingJunctions && existingJunctions.length > 0) {
    const staleIds = existingJunctions
      .filter((j: any) => !activeNodeIds.has(j.node_id))
      .map((j: any) => j.id);

    if (staleIds.length > 0) {
      const { error: delError } = await supabase
        .from('map_concepts')
        .delete()
        .in('id', staleIds)
        .eq('user_id', userId);

      if (!delError) {
        removedStaleCount = staleIds.length;
      }
    }
  }

  return { indexedCount, removedStaleCount };
}

/**
 * Asynchronous knowledge indexing pass for a saved mind map.
 * Decoupled from canvas persistence.
 */
export async function indexMapKnowledge(
  supabase: SupabaseClient,
  userId: string,
  mapId: string,
  mapData: MindMapData
): Promise<{ success: boolean; indexedCount: number; removedStaleCount: number }> {
  try {
    const candidateNodes = extractConceptsFromMap(mapData);
    const result = await syncMapConcepts(supabase, userId, mapId, candidateNodes);
    return { success: true, ...result };
  } catch (error: any) {
    console.warn('Non-fatal knowledge indexing error:', error);
    return { success: false, indexedCount: 0, removedStaleCount: 0 };
  }
}

/**
 * Soft-deletes a concept. Invariant: Status set to 'deleted' and deleted_at set.
 * Row is preserved so historical associations and future learning events remain valid.
 */
export async function softDeleteConcept(
  supabase: SupabaseClient,
  userId: string,
  conceptId: string
): Promise<boolean> {
  const { error } = await supabase
    .from('concepts')
    .update({
      status: 'deleted',
      deleted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', conceptId)
    .eq('user_id', userId);

  return !error;
}

/**
 * Retrieves all active concepts for an authenticated user.
 */
export async function getUserConcepts(
  supabase: SupabaseClient,
  userId: string
): Promise<ConceptRecord[]> {
  const { data, error } = await supabase
    .from('concepts')
    .select('*')
    .eq('user_id', userId)
    .neq('status', 'deleted')
    .order('name', { ascending: true });

  if (error || !data) return [];
  return data.map(mapConceptRow);
}

/**
 * Retrieves concept junctions for a specific map.
 */
export async function getMapConcepts(
  supabase: SupabaseClient,
  userId: string,
  mapId: string
): Promise<Array<{ id: string; nodeId: string; conceptId: string; conceptName: string }>> {
  const { data, error } = await supabase
    .from('map_concepts')
    .select('id, node_id, concept_id, concepts(name)')
    .eq('map_id', mapId)
    .eq('user_id', userId);

  if (error || !data) return [];
  return data.map((row: any) => ({
    id: row.id,
    nodeId: row.node_id,
    conceptId: row.concept_id,
    conceptName: row.concepts?.name || '',
  }));
}

function mapConceptRow(row: any): ConceptRecord {
  return {
    id: row.id,
    userId: row.user_id,
    canonicalKey: row.canonical_key,
    name: row.name,
    domain: row.domain,
    description: row.description,
    status: row.status,
    aliases: Array.isArray(row.aliases) ? row.aliases : [],
    deletedAt: row.deleted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface ConceptSearchResult extends ConceptRecord {
  rank?: number;
}

/**
 * Searches the user's concepts using PostgreSQL Full-Text Search (FTS).
 * Leverages weighted tsvector ('A': name, 'B': canonical_key/aliases, 'C': description).
 * Scoped strictly to the authenticated user and excludes soft-deleted concepts.
 */
export async function searchUserConcepts(
  supabase: SupabaseClient,
  query: string,
  options?: {
    limit?: number;
    domain?: string;
  }
): Promise<ConceptSearchResult[]> {
  const cleanQuery = (query || '').trim();
  if (!cleanQuery) return [];

  const limit = options?.limit && options.limit > 0 ? options.limit : 20;

  // 1. Primary: Ranked search RPC
  try {
    const { data, error } = await supabase.rpc('search_user_concepts', {
      p_query: cleanQuery,
      p_limit: limit,
    });

    if (!error && Array.isArray(data)) {
      let results: ConceptSearchResult[] = data.map((row: any) => ({
        ...mapConceptRow(row),
        rank: typeof row.rank === 'number' ? row.rank : 0,
      }));

      if (options?.domain) {
        const dom = options.domain.trim().toLowerCase();
        results = results.filter((c) => c.domain.toLowerCase() === dom);
      }

      return results;
    }
  } catch (rpcErr) {
    console.warn('[concept-engine] search_user_concepts RPC failed, falling back to textSearch table query:', rpcErr);
  }

  // 2. Fallback: Direct table textSearch query via PostgREST
  try {
    let tableQuery = supabase
      .from('concepts')
      .select('*')
      .textSearch('fts', cleanQuery, { type: 'websearch', config: 'english' })
      .neq('status', 'deleted')
      .limit(limit);

    if (options?.domain) {
      tableQuery = tableQuery.eq('domain', options.domain.trim().toLowerCase());
    }

    const { data: tableData, error: tableError } = await tableQuery;
    if (tableError) {
      console.error('[concept-engine] textSearch fallback failed:', tableError);
      return [];
    }

    return (tableData || []).map((row: any) => mapConceptRow(row));
  } catch (err) {
    console.error('[concept-engine] Full-text search error:', err);
    return [];
  }
}

