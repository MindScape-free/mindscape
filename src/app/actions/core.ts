// Shared constants and utilities for server actions
// This file does NOT have "use server" - it's a regular module that can be imported anywhere

import { sanitizeAiNodeId, preserveOrAssignNodeUuid } from '@/lib/node-identity';
import { AIProvider } from '@/ai/client-dispatcher';
import type { SingleMindMapData, CompareMindMapData, SubTopic, Category, SubCategory } from '@/types/mind-map';

// ============================================================================
// CONSTANTS
// ============================================================================

export const MAX_TOPIC_LENGTH = 500;
export const MAX_TEXT_LENGTH = 500_000;
export const MAX_IMAGE_DATA_URI_BYTES = 15 * 1024 * 1024;
export const IMAGE_DATA_URI_REGEX = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export interface AIActionOptions {
  apiKey?: string;
  provider?: AIProvider;
  model?: string;
  userId?: string;
  apiKeys?: Record<string, string>;
  baseUrl?: string;
  baseUrls?: Record<string, string>;
  [key: string]: any;
}

export interface MapToMindMapDataOptions {
  isAiOutput?: boolean;
}

export interface BalanceCacheEntry {
  balance: number | null;
  error: string | null;
  timestamp: number;
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

function isSafeUserFacingError(message: string): boolean {
  return (
    message === 'Starter map quota could not be verified. Please try again shortly.' ||
    message.includes('Authentication required') ||
    message.includes('Rate limit') ||
    message.includes('Admin privileges') ||
    message.includes('Unauthorized') ||
    message.includes('timed out') ||
    message.includes('API key') ||
    message.includes('must be') ||
    message.includes('required') ||
    message.includes('too short') ||
    message.includes('too long')
  );
}

export function toSafeActionError(error: unknown, fallback: string): string {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  if (process.env.NODE_ENV === 'development' || isSafeUserFacingError(msg)) {
    return msg || fallback;
  }
  return fallback;
}

export function normalizeDepth(d: string | undefined): 'low' | 'medium' | 'deep' {
  if (!d) return 'medium';
  const clean = d.toLowerCase().trim();
  if (clean === 'low' || clean === 'quick') return 'low';
  if (clean === 'deep' || clean === 'detailed') return 'deep';
  return 'medium';
}

/**
 * In-memory TTL cache for AI responses
 */
export class TTLCache<T = any> {
  private cache = new Map<string, { value: T; expiresAt: number }>();
  private sweepInterval: ReturnType<typeof setInterval> | null = null;

  constructor(private defaultTTL: number = 5 * 60 * 1000) {
    if (typeof setInterval !== 'undefined') {
      this.sweepInterval = setInterval(() => this.sweep(), 5 * 60 * 1000);
      this.sweepInterval.unref?.();
    }
  }

  private sweep() {
    const now = Date.now();
    for (const [key, entry] of this.cache.entries()) {
      if (entry.expiresAt < now) this.cache.delete(key);
    }
  }

  get(key: string): T | undefined {
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt < Date.now()) {
      this.cache.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: T, ttl?: number): void {
    this.cache.set(key, { value, expiresAt: Date.now() + (ttl ?? this.defaultTTL) });
  }

  delete(key: string): void {
    this.cache.delete(key);
  }

  clear(): void {
    this.cache.clear();
  }
}

export const apiCache = new TTLCache<any>(5 * 60 * 1000); // 5 min default TTL
export const balanceCache = new TTLCache<BalanceCacheEntry>(15 * 1000); // 15 sec TTL

// ============================================================================
// MINDMAP DATA MAPPING (sync version for client-side use)
// ============================================================================

/**
 * Ensures AI-generated data strictly adheres to the frontend MindMapData interface.
 * Fills in default values for required fields like tags and isExpanded.
 * 
 * IDENTITY CONTRACT (Phase 1):
 * - AI output IDs are untrusted and ALWAYS discarded (options.isAiOutput !== false).
 * - Fresh RFC 4122 UUIDv4 identifiers are assigned by server/application code.
 * - When mapping persisted data (options.isAiOutput === false), valid UUIDv4 IDs are preserved.
 */
export function mapToMindMapDataSync(
  raw: any,
  depth: 'low' | 'medium' | 'deep' = 'low',
  options: MapToMindMapDataOptions = { isAiOutput: true }
): any {
  // SAFETY: Do NOT spread raw AI output into the result — use only known fields
  // to prevent unexpected properties from leaking through.
  const isAi = options?.isAiOutput !== false;
  const resolveNodeId = (idCandidate: unknown) => 
    isAi ? sanitizeAiNodeId(idCandidate) : preserveOrAssignNodeUuid(idCandidate).id;

  if (raw.mode === 'compare' || raw.compareData) {
    const unityNexusLength = raw.compareData?.unityNexus?.length || 0;
    const dimensionsLength = raw.compareData?.dimensions?.length || 0;
    const nodeCount = 1 + unityNexusLength + dimensionsLength;

    if (raw.compareData) {
      return {
        mode: 'compare' as const,
        depth,
        nodeCount,
        topic: raw.topic || 'Comparison',
        icon: raw.icon || 'git-compare',
        createdAt: raw.createdAt || raw.created_at || Date.now(),
        updatedAt: raw.updatedAt || raw.updated_at || Date.now(),
        shortTitle: raw.short_title || raw.shortTitle || raw.content?.shortTitle,
        compareData: {
          ...raw.compareData,
          unityNexus: (raw.compareData.unityNexus || []).map((n: any) => ({
            ...n,
            id: resolveNodeId(n.id)
          })),
          dimensions: (raw.compareData.dimensions || []).map((d: any) => ({ ...d }))
        }
      } as CompareMindMapData;
    }
  }

  // Handle single mode — compute node count during mapping to avoid a second iteration
  let nodeCount = 1; // start with root

  const mappedSubTopics = (raw.subTopics || []).map((st: any): SubTopic => {
    const normalizedName = (st.name || '').trim().replace(/[:.!?]$/, '');
    nodeCount++; // add subtopic
    return {
      name: normalizedName,
      icon: st.icon || 'flag',
      insight: typeof st.insight === 'string' ? st.insight.trim() : '',
      thought: typeof st.thought === 'string' ? st.thought.trim() : undefined,
      id: resolveNodeId(st.id),
      categories: (st.categories || []).map((cat: any): Category => {
        const catName = (cat.name || '').trim().replace(/[:.!?]$/, '');
        nodeCount++; // add category
        return {
          name: catName,
          icon: cat.icon || 'folder',
          insight: typeof cat.insight === 'string' ? cat.insight.trim() : '',
          thought: typeof cat.thought === 'string' ? cat.thought.trim() : undefined,
          id: resolveNodeId(cat.id),
          subCategories: (cat.subCategories || [])
            .map((sub: any) => {
              if (typeof sub === 'string') {
                const subContent = sub.trim().replace(/[:.!?]$/, '');
                return { name: subContent, description: `Details about ${subContent}`, icon: 'book-open', tags: [] };
              }
              return sub;
            })
            .filter((sub: any) => sub && typeof sub.name === 'string' && sub.name.trim() !== '')
            .map((sub: any): SubCategory => {
              nodeCount++; // add subcategory
              return {
                name: (sub.name || '').trim().replace(/[:.!?]$/, ''),
                description: sub.description || '',
                icon: sub.icon || 'book-open',
                tags: Array.isArray(sub.tags) ? sub.tags : [],
                id: resolveNodeId(sub.id),
                isExpanded: false
              };
            })
        };
      })
    };
  });

  return {
    mode: 'single' as const,
    depth,
    nodeCount,
    topic: raw.topic || 'Mind Map',
    icon: raw.icon || 'brain-circuit',
    thought: raw.thought,
    userId: raw.userId,
    uid: raw.uid,
    parentMapId: raw.parentMapId,
    createdAt: raw.createdAt || raw.created_at || Date.now(),
    updatedAt: raw.updatedAt || raw.updated_at || Date.now(),
    summary: raw.summary,
    summaryAudioUrl: raw.summaryAudioUrl,
    thumbnailUrl: raw.thumbnailUrl,
    thumbnailPrompt: raw.thumbnailPrompt,
    isPublic: raw.isPublic,
    isShared: raw.isShared,
    publicCategories: raw.publicCategories,
    views: raw.views,
    publicViews: raw.publicViews,
    originalAuthorId: raw.originalAuthorId,
    authorName: raw.authorName,
    authorAvatar: raw.authorAvatar,
    searchSources: raw.searchSources,
    searchImages: raw.searchImages,
    searchTimestamp: raw.searchTimestamp,
    pdfContext: raw.pdfContext,
    sourceFileContent: raw.sourceFileContent,
    sourceFileType: raw.sourceFileType,
    originalPdfFileContent: raw.originalPdfFileContent,
    sourceFile2Content: raw.sourceFile2Content,
    sourceFile2Type: raw.sourceFile2Type,
    sourceUrl: raw.sourceUrl,
    videoId: raw.videoId,
    sourceType: raw.sourceType,
    categoriesCount: raw.categoriesCount,
    sourcesCount: raw.sourcesCount,
    aiPersona: raw.aiPersona,
    explanations: raw.explanations,
    nestedExpansions: (raw.nestedExpansions || []).map((ne: any) => ({
      id: ne.id,
      parentName: ne.parentName,
      topic: ne.topic,
      icon: ne.icon,
      createdAt: ne.createdAt,
      depth: ne.depth,
      path: ne.path,
      status: ne.status,
      fullData: ne.fullData || undefined,
      subCategories: (ne.subCategories || []).map((sub: any) => ({
        name: sub.name,
        description: sub.description,
        icon: sub.icon,
        tags: Array.isArray(sub.tags) ? sub.tags : []
      }))
    })),
    savedImages: raw.savedImages,
    subTopics: mappedSubTopics
  } as SingleMindMapData;
}

// Async version for server-side use (with dynamic imports to avoid client bundle issues)
export async function mapToMindMapData(
  raw: any,
  depth: 'low' | 'medium' | 'deep' = 'low',
  options: MapToMindMapDataOptions = { isAiOutput: true }
): Promise<any> {
  // For now, just call the sync version - the async version can be enhanced later
  return mapToMindMapDataSync(raw, depth, options);
}