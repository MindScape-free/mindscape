/**
 * MindScape Concept Graph Engine (Phase 9: Concept Relationships)
 *
 * Implements the relational knowledge graph data layer:
 * - Typed directed edges linking concepts
 * - Database-enforced same-tenant ownership
 * - Relationship taxonomy validation
 * - Canonical symmetry for 'related_to'
 * - Graph explosion ceilings (max_depth 1..3, max_nodes 1..200)
 * - Cycle-safe topological prerequisite resolution
 * - Soft-deleted concept boundary enforcement
 */

import { SupabaseClient } from '@supabase/supabase-js';

// Ceilings (Phase 9 backend limits & Phase 10 frontend limits)
export const MAX_BACKEND_DEPTH = 3;
export const MAX_BACKEND_TRAVERSAL_NODES = 200;
export const MAX_INITIAL_LOAD_NODES = 50;
export const MAX_RENDER_NODES = 200;

export const RELATION_TYPES = [
  'prerequisite_of',
  'part_of',
  'derived_from',
  'related_to',
  'contrasts_with',
] as const;

export type RelationType = typeof RELATION_TYPES[number];

export interface UniverseGraphData {
  nodes: ConceptGraphNode[];
  edges: ConceptEdge[];
  totalActiveConcepts: number;
}

export interface EdgeProvenance {
  source?: 'user' | 'map_extraction' | 'ai_inference';
  confidence?: number;
  source_map_id?: string;
  [key: string]: any;
}

export interface ConceptEdge {
  id: string;
  userId: string;
  sourceConceptId: string;
  targetConceptId: string;
  relationType: RelationType;
  weight: number;
  metadata: EdgeProvenance;
  createdAt: string;
  updatedAt: string;
}

export interface ConceptGraphNode {
  id: string;
  name: string;
  canonicalKey: string;
  domain: string;
  description: string | null;
  depth: number;
  masteryScore: number | null;
}

export interface ConceptSubgraph {
  rootConceptId: string;
  nodes: ConceptGraphNode[];
  edges: Array<{
    id: string;
    sourceConceptId: string;
    targetConceptId: string;
    relationType: RelationType;
    weight: number;
    metadata: Record<string, any>;
  }>;
  nodeCount: number;
  edgeCount: number;
  truncated: boolean;
}

export interface ConceptPrerequisite {
  conceptId: string;
  conceptName: string;
  canonicalKey: string;
  domain: string;
  prerequisiteDepth: number;
  sortOrder: number;
  isCycle: boolean;
  cycleNodes: string[];
}

/**
 * Enforces canonical min/max UUID ordering for the symmetric 'related_to' relation.
 * Directional relations (prerequisite_of, part_of, derived_from, contrasts_with) retain exact orientation.
 */
export function canonicalizeEdgeEndpoints(
  sourceConceptId: string,
  targetConceptId: string,
  relationType: RelationType
): { sourceConceptId: string; targetConceptId: string } {
  if (relationType === 'related_to' && sourceConceptId > targetConceptId) {
    return {
      sourceConceptId: targetConceptId,
      targetConceptId: sourceConceptId,
    };
  }
  return { sourceConceptId, targetConceptId };
}

/**
 * Validates edge input parameters against architectural invariants.
 */
export function validateEdgeInput(
  sourceConceptId: string,
  targetConceptId: string,
  relationType: RelationType,
  weight: number
): void {
  if (!sourceConceptId || !targetConceptId) {
    throw new Error('Concept edge must provide both sourceConceptId and targetConceptId.');
  }

  if (sourceConceptId === targetConceptId) {
    throw new Error(
      `Self-loops are forbidden in concept graph: source (${sourceConceptId}) and target must differ.`
    );
  }

  if (!RELATION_TYPES.includes(relationType)) {
    throw new Error(
      `Invalid relation_type: "${relationType}". Allowed types: ${RELATION_TYPES.join(', ')}`
    );
  }

  if (weight <= 0.0 || weight > 1.0) {
    throw new Error(`Edge weight must be in range (0.0, 1.0]; got ${weight}.`);
  }
}

/**
 * Inserts or updates a concept edge with endpoint canonicalization and integrity validation.
 */
export async function upsertConceptEdge(
  supabase: SupabaseClient,
  userId: string,
  edgeInput: {
    sourceConceptId: string;
    targetConceptId: string;
    relationType: RelationType;
    weight?: number;
    metadata?: EdgeProvenance;
  }
): Promise<ConceptEdge | null> {
  if (!supabase || !userId) return null;

  const weight = edgeInput.weight ?? 1.0;
  validateEdgeInput(
    edgeInput.sourceConceptId,
    edgeInput.targetConceptId,
    edgeInput.relationType,
    weight
  );

  const { sourceConceptId, targetConceptId } = canonicalizeEdgeEndpoints(
    edgeInput.sourceConceptId,
    edgeInput.targetConceptId,
    edgeInput.relationType
  );

  const { data, error } = await supabase
    .from('concept_edges')
    .upsert(
      {
        user_id: userId,
        source_concept_id: sourceConceptId,
        target_concept_id: targetConceptId,
        relation_type: edgeInput.relationType,
        weight,
        metadata: edgeInput.metadata ?? {},
        updated_at: new Date().toISOString(),
      },
      {
        onConflict: 'user_id, source_concept_id, target_concept_id, relation_type',
      }
    )
    .select('id, user_id, source_concept_id, target_concept_id, relation_type, weight, metadata, created_at, updated_at')
    .single();

  if (error) {
    console.warn('[concept-graph] Failed to upsert concept edge:', error);
    return null;
  }

  return {
    id: data.id,
    userId: data.user_id,
    sourceConceptId: data.source_concept_id,
    targetConceptId: data.target_concept_id,
    relationType: data.relation_type as RelationType,
    weight: data.weight,
    metadata: data.metadata as EdgeProvenance,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

/**
 * Deletes a concept edge owned by the user.
 */
export async function deleteConceptEdge(
  supabase: SupabaseClient,
  userId: string,
  edgeId: string
): Promise<boolean> {
  if (!supabase || !userId || !edgeId) return false;

  const { error } = await supabase
    .from('concept_edges')
    .delete()
    .eq('id', edgeId)
    .eq('user_id', userId);

  if (error) {
    console.warn('[concept-graph] Failed to delete concept edge:', error);
    return false;
  }
  return true;
}

/**
 * Retrieves immediate 1-hop neighbors (incoming and outgoing) for a concept.
 * Handles bidirectional matching for 'related_to'.
 */
export async function getConceptNeighbors(
  supabase: SupabaseClient,
  userId: string,
  conceptId: string
): Promise<ConceptEdge[]> {
  if (!supabase || !userId || !conceptId) return [];

  // Query edges where concept is either source or target
  const { data, error } = await supabase
    .from('concept_edges')
    .select('id, user_id, source_concept_id, target_concept_id, relation_type, weight, metadata, created_at, updated_at')
    .eq('user_id', userId)
    .or(`source_concept_id.eq.${conceptId},target_concept_id.eq.${conceptId}`);

  if (error) {
    console.warn('[concept-graph] getConceptNeighbors error:', error);
    return [];
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    userId: row.user_id,
    sourceConceptId: row.source_concept_id,
    targetConceptId: row.target_concept_id,
    relationType: row.relation_type as RelationType,
    weight: row.weight,
    metadata: row.metadata,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

/**
 * Retrieves a bounded N-hop subgraph surrounding a root concept via get_concept_subgraph RPC.
 * Clamps depth to 1..3 and nodes to 1..200 for explosion protection.
 */
export async function getConceptSubgraph(
  supabase: SupabaseClient,
  userId: string,
  rootConceptId: string,
  options?: {
    maxDepth?: number;
    maxNodes?: number;
  }
): Promise<ConceptSubgraph | null> {
  if (!supabase || !userId || !rootConceptId || typeof supabase.rpc !== 'function') return null;

  const maxDepth = Math.min(Math.max(options?.maxDepth ?? 2, 1), 3);
  const maxNodes = Math.min(Math.max(options?.maxNodes ?? 50, 1), 200);

  try {
    const { data, error } = await supabase.rpc('get_concept_subgraph', {
      p_user_id: userId,
      p_root_concept_id: rootConceptId,
      p_max_depth: maxDepth,
      p_max_nodes: maxNodes,
    });

    if (error) {
      console.warn('[concept-graph] get_concept_subgraph RPC error:', error);
      return null;
    }

    const payload = data as any;
    return {
      rootConceptId: payload.root_concept_id,
      nodes: (payload.nodes || []).map((n: any) => ({
        id: n.id,
        name: n.name,
        canonicalKey: n.canonical_key,
        domain: n.domain,
        description: n.description,
        depth: n.depth,
        masteryScore: n.mastery_score,
      })),
      edges: (payload.edges || []).map((e: any) => ({
        id: e.id,
        sourceConceptId: e.source_concept_id,
        targetConceptId: e.target_concept_id,
        relationType: e.relation_type as RelationType,
        weight: e.weight,
        metadata: e.metadata,
      })),
      nodeCount: payload.node_count ?? 0,
      edgeCount: payload.edge_count ?? 0,
      truncated: payload.truncated ?? false,
    };
  } catch (err) {
    console.warn('[concept-graph] getConceptSubgraph error:', err);
    return null;
  }
}

/**
 * Retrieves transitive prerequisites in topological order (deepest first, target excluded)
 * with cycle detection via get_concept_prerequisites RPC.
 */
export async function getConceptPrerequisites(
  supabase: SupabaseClient,
  userId: string,
  targetConceptId: string,
  options?: {
    maxDepth?: number;
  }
): Promise<ConceptPrerequisite[]> {
  if (!supabase || !userId || !targetConceptId || typeof supabase.rpc !== 'function') return [];

  const maxDepth = Math.min(Math.max(options?.maxDepth ?? 5, 1), 10);

  try {
    const { data, error } = await supabase.rpc('get_concept_prerequisites', {
      p_user_id: userId,
      p_target_concept_id: targetConceptId,
      p_max_depth: maxDepth,
    });

    if (error) {
      console.warn('[concept-graph] get_concept_prerequisites RPC error:', error);
      return [];
    }

    return (data || []).map((row: any) => ({
      conceptId: row.concept_id,
      conceptName: row.concept_name,
      canonicalKey: row.canonical_key,
      domain: row.domain,
      prerequisiteDepth: row.prerequisite_depth,
      sortOrder: row.sort_order,
      isCycle: row.is_cycle,
      cycleNodes: row.cycle_nodes || [],
    }));
  } catch (err) {
    console.warn('[concept-graph] getConceptPrerequisites error:', err);
    return [];
  }
}

/**
 * Phase 10: Retrieves the authoritative initial global Knowledge Universe graph (<= 50 concepts).
 *
 * Deterministic ranking:
 * 1. Active concepts only (status != 'deleted', user_id = userId)
 * 2. Ordered by: COALESCE(user_mastery.mastery_score, 0.0) DESC, updated_at DESC, canonical_key ASC
 * 3. Hydrates active interconnecting concept_edges between the selected concepts.
 */
export async function getUniverseGraph(
  supabase: SupabaseClient,
  userId: string,
  options?: {
    limit?: number;
  }
): Promise<UniverseGraphData> {
  if (!supabase || !userId) {
    return { nodes: [], edges: [], totalActiveConcepts: 0 };
  }

  const limit = Math.min(
    Math.max(options?.limit ?? MAX_INITIAL_LOAD_NODES, 1),
    MAX_BACKEND_TRAVERSAL_NODES
  );

  try {
    // 1. Fetch active concepts count
    const { count: totalActiveConcepts, error: countErr } = await supabase
      .from('concepts')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId)
      .neq('status', 'deleted');

    if (countErr || !totalActiveConcepts || totalActiveConcepts === 0) {
      return { nodes: [], edges: [], totalActiveConcepts: 0 };
    }

    // 2. Fetch active concepts with mastery scores
    const { data: rawConcepts, error: conceptsErr } = await supabase
      .from('concepts')
      .select(`
        id,
        name,
        canonical_key,
        domain,
        description,
        status,
        updated_at,
        user_mastery (
          mastery_score
        )
      `)
      .eq('user_id', userId)
      .neq('status', 'deleted');

    if (conceptsErr || !rawConcepts || rawConcepts.length === 0) {
      return { nodes: [], edges: [], totalActiveConcepts: totalActiveConcepts ?? 0 };
    }

    // 3. Deterministic ranking: mastery DESC, updated_at DESC, canonical_key ASC
    const rankedConcepts = [...rawConcepts].sort((a: any, b: any) => {
      const masteryA = Array.isArray(a.user_mastery)
        ? (a.user_mastery[0]?.mastery_score ?? 0.0)
        : (a.user_mastery?.mastery_score ?? 0.0);
      const masteryB = Array.isArray(b.user_mastery)
        ? (b.user_mastery[0]?.mastery_score ?? 0.0)
        : (b.user_mastery?.mastery_score ?? 0.0);

      // 1. Primary: Mastery score descending
      if (masteryB !== masteryA) {
        return masteryB - masteryA;
      }

      // 2. Secondary: Recency (updated_at descending)
      const timeA = new Date(a.updated_at || 0).getTime();
      const timeB = new Date(b.updated_at || 0).getTime();
      if (timeB !== timeA) {
        return timeB - timeA;
      }

      // 3. Tertiary: Alphabetical canonical_key ascending
      return String(a.canonical_key || '').localeCompare(String(b.canonical_key || ''));
    });

    const selectedConcepts = rankedConcepts.slice(0, limit);
    const selectedIds = new Set(selectedConcepts.map((c: any) => c.id));

    const nodes: ConceptGraphNode[] = selectedConcepts.map((c: any) => {
      const masteryScore = Array.isArray(c.user_mastery)
        ? (c.user_mastery[0]?.mastery_score ?? null)
        : (c.user_mastery?.mastery_score ?? null);

      return {
        id: c.id,
        name: c.name,
        canonicalKey: c.canonical_key,
        domain: c.domain,
        description: c.description,
        depth: 0,
        masteryScore: typeof masteryScore === 'number' ? masteryScore : null,
      };
    });

    // 4. Hydrate edges connecting these selected nodes
    if (nodes.length <= 1) {
      return { nodes, edges: [], totalActiveConcepts };
    }

    const { data: rawEdges, error: edgesErr } = await supabase
      .from('concept_edges')
      .select('*')
      .eq('user_id', userId)
      .in('source_concept_id', Array.from(selectedIds))
      .in('target_concept_id', Array.from(selectedIds));

    if (edgesErr || !rawEdges) {
      return { nodes, edges: [], totalActiveConcepts };
    }

    const edges: ConceptEdge[] = rawEdges.map((e: any) => ({
      id: e.id,
      userId: e.user_id,
      sourceConceptId: e.source_concept_id,
      targetConceptId: e.target_concept_id,
      relationType: e.relation_type as RelationType,
      weight: typeof e.weight === 'number' ? e.weight : 1.0,
      metadata: typeof e.metadata === 'object' && e.metadata !== null ? e.metadata : {},
      createdAt: e.created_at,
      updatedAt: e.updated_at,
    }));

    return { nodes, edges, totalActiveConcepts };
  } catch (err) {
    console.warn('[concept-graph] getUniverseGraph error:', err);
    return { nodes: [], edges: [], totalActiveConcepts: 0 };
  }
}
