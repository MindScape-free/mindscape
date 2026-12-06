/**
 * MindScape Node Identity Foundation (Phase 1)
 *
 * Implements immutable node identity rules:
 * 1. AI-generated IDs are untrusted and ALWAYS discarded during AI mapping.
 * 2. Trusted application/server code generates identity via crypto.randomUUID().
 * 3. Persisted valid UUIDv4 IDs are immutable across renames, moves, and branch edits.
 * 4. Renderers strictly consume node IDs and never author permanent identity.
 * 5. Legacy maps lacking UUIDv4 are backfilled idempotently.
 */

import { MindMapData, SingleMindMapData, CompareMindMapData, SubTopic, Category, SubCategory } from '@/types/mind-map';

/**
 * Strict RFC 4122 UUIDv4 regex pattern.
 * Format: 8-4-4-4-12 hex digits with version '4' in time-high and variant '[89ab]' in clock-seq-high.
 */
export const UUIDV4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Checks if an unknown value is a valid RFC 4122 UUIDv4 string.
 */
export function isUUIDv4(id: unknown): boolean {
  if (typeof id !== 'string') return false;
  return UUIDV4_REGEX.test(id.trim());
}

/**
 * Generates a cryptographically random RFC 4122 UUIDv4 identifier.
 */
export function generateNodeUuid(): string {
  return crypto.randomUUID();
}

/**
 * Discards any AI-provided ID unconditionally and produces a trusted server UUIDv4.
 * The LLM is NEVER authoritative for node identity.
 */
export function sanitizeAiNodeId(_untrustedAiId?: unknown): string {
  return generateNodeUuid();
}

/**
 * Preserves an existing valid UUIDv4 or assigns a fresh UUIDv4.
 * Used when handling user edits, reloads, and legacy backfills.
 */
export function preserveOrAssignNodeUuid(existingId?: unknown): { id: string; wasGenerated: boolean } {
  if (isUUIDv4(existingId)) {
    return { id: (existingId as string).trim(), wasGenerated: false };
  }
  return { id: generateNodeUuid(), wasGenerated: true };
}

/**
 * Traverses a MindMapData object ensuring every node possesses a permanent, immutable UUIDv4.
 * Existing valid UUIDv4 IDs are preserved.
 * Missing or invalid/legacy IDs (e.g. 'topic-0', 'st-0', label hashes) are assigned UUIDv4.
 * 
 * Returns a cloned object with verified node IDs and a flag indicating if any node was backfilled.
 */
export function normalizeMindMapNodeIds<T extends MindMapData>(mapData: T): { data: T; backfilled: boolean } {
  if (!mapData) return { data: mapData, backfilled: false };

  let backfilled = false;

  if (mapData.mode === 'compare' && (mapData as CompareMindMapData).compareData) {
    const compare = mapData as CompareMindMapData;
    const unityNexus = (compare.compareData.unityNexus || []).map((n) => {
      const { id, wasGenerated } = preserveOrAssignNodeUuid(n.id);
      if (wasGenerated) backfilled = true;
      return { ...n, id };
    });

    const dimensions = (compare.compareData.dimensions || []).map((d: any) => {
      if (d.id !== undefined) {
        const { id, wasGenerated } = preserveOrAssignNodeUuid(d.id);
        if (wasGenerated) backfilled = true;
        return { ...d, id };
      }
      return d;
    });

    const data = {
      ...compare,
      compareData: {
        ...compare.compareData,
        unityNexus,
        dimensions,
      },
    } as T;

    return { data, backfilled };
  }

  const single = mapData as SingleMindMapData;
  const subTopics = (single.subTopics || []).map((st: SubTopic): SubTopic => {
    const stIdResult = preserveOrAssignNodeUuid(st.id);
    if (stIdResult.wasGenerated) backfilled = true;

    const categories = (st.categories || []).map((cat: Category): Category => {
      const catIdResult = preserveOrAssignNodeUuid(cat.id);
      if (catIdResult.wasGenerated) backfilled = true;

      const subCategories = (cat.subCategories || []).map((sub: SubCategory): SubCategory => {
        const subIdResult = preserveOrAssignNodeUuid(sub.id);
        if (subIdResult.wasGenerated) backfilled = true;

        let nestedExpansion = sub.nestedExpansion;
        if (nestedExpansion && Array.isArray(nestedExpansion.subCategories)) {
          const nestedSubCats = nestedExpansion.subCategories.map((nsub: any) => {
            const nsubIdResult = preserveOrAssignNodeUuid(nsub.id);
            if (nsubIdResult.wasGenerated) backfilled = true;
            return { ...nsub, id: nsubIdResult.id };
          });
          nestedExpansion = { ...nestedExpansion, subCategories: nestedSubCats };
        }

        return {
          ...sub,
          id: subIdResult.id,
          nestedExpansion,
        };
      });

      return {
        ...cat,
        id: catIdResult.id,
        subCategories,
      };
    });

    return {
      ...st,
      id: stIdResult.id,
      categories,
    };
  });

  const data = {
    ...single,
    subTopics,
  } as T;

  return { data, backfilled };
}

/**
 * Idempotently backfills a raw mindmaps.content JSON object.
 * If the content already has valid UUIDv4 IDs on every node, backfilled is false and
 * content is untouched.
 */
export function backfillLegacyContent(content: any): { content: any; backfilled: boolean } {
  if (!content || typeof content !== 'object') {
    return { content, backfilled: false };
  }

  let backfilled = false;

  // Handle single mode subTopics
  if (Array.isArray(content.subTopics)) {
    const updatedSubTopics = content.subTopics.map((st: any) => {
      const { id: stId, wasGenerated: stGen } = preserveOrAssignNodeUuid(st.id);
      if (stGen) backfilled = true;

      let categories = st.categories;
      if (Array.isArray(categories)) {
        categories = categories.map((cat: any) => {
          const { id: catId, wasGenerated: catGen } = preserveOrAssignNodeUuid(cat.id);
          if (catGen) backfilled = true;

          let subCategories = cat.subCategories;
          if (Array.isArray(subCategories)) {
            subCategories = subCategories.map((sub: any) => {
              const { id: subId, wasGenerated: subGen } = preserveOrAssignNodeUuid(sub.id);
              if (subGen) backfilled = true;
              return { ...sub, id: subId };
            });
          }

          return { ...cat, id: catId, subCategories };
        });
      }

      return { ...st, id: stId, categories };
    });

    return {
      content: { ...content, subTopics: updatedSubTopics },
      backfilled,
    };
  }

  // Handle compareData
  if (content.compareData) {
    let unityNexus = content.compareData.unityNexus;
    if (Array.isArray(unityNexus)) {
      unityNexus = unityNexus.map((n: any) => {
        const { id, wasGenerated } = preserveOrAssignNodeUuid(n.id);
        if (wasGenerated) backfilled = true;
        return { ...n, id };
      });
    }

    return {
      content: {
        ...content,
        compareData: { ...content.compareData, unityNexus },
      },
      backfilled,
    };
  }

  return { content, backfilled: false };
}

/**
 * Safe compare-and-swap (CAS) database backfill for a single mind map.
 * Reads current row, verifies updated_at matches expected version before committing.
 * If modified concurrently by user or another tab, it safely aborts without overwriting.
 */
export async function backfillMapInDatabaseWithCas(
  supabase: any,
  userId: string,
  mapId: string
): Promise<{ success: boolean; backfilled: boolean; conflict?: boolean; error?: string }> {
  try {
    const { data: row, error: fetchErr } = await supabase
      .from('mindmaps')
      .select('id, user_id, content, updated_at')
      .eq('id', mapId)
      .eq('user_id', userId)
      .single();

    if (fetchErr || !row) {
      return { success: false, backfilled: false, error: fetchErr?.message || 'Map not found' };
    }

    const { content: updatedContent, backfilled } = backfillLegacyContent(row.content);
    if (!backfilled) {
      return { success: true, backfilled: false };
    }

    const expectedUpdatedAt = row.updated_at;
    const newUpdatedAt = new Date().toISOString();

    const { data: updateResult, error: updateErr } = await supabase
      .from('mindmaps')
      .update({ content: updatedContent, updated_at: newUpdatedAt })
      .eq('id', mapId)
      .eq('user_id', userId)
      .eq('updated_at', expectedUpdatedAt)
      .select('id');

    if (updateErr) {
      return { success: false, backfilled: false, error: updateErr.message };
    }

    if (!updateResult || updateResult.length === 0) {
      return { 
        success: false, 
        backfilled: false, 
        conflict: true, 
        error: 'Concurrent modification detected; backfill aborted to protect newer user edit.' 
      };
    }

    return { success: true, backfilled: true };
  } catch (err: any) {
    return { success: false, backfilled: false, error: err?.message || String(err) };
  }
}
