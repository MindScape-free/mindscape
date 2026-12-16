/**
 * Ghost Mode Storage — Client-side persistence for unauthenticated users.
 * 
 * Ghost maps are stored in localStorage (survives tab close / OAuth redirect)
 * instead of sessionStorage (lost on tab close). Maps have a local ID and
 * expire after 24 hours. Large attachments are stored in IndexedDB.
 * 
 * The guest map importer moves drafts to an authenticated account
 * and clears only drafts acknowledged by the database.
 */

import type { MindMapData } from '@/types/mind-map';
import { deleteSourceDraft, readSourceDraft, writeSourceDraft } from './source-draft-storage';

const GHOST_PREFIX = 'ms_ghost_map_';
const GHOST_META_KEY = 'ms_ghost_meta';
const GHOST_MAX_MAPS = 5;
const GHOST_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface GhostMapMeta {
  id: string;
  topic: string;
  sourceType: string;
  nodeCount: number;
  createdAt: number;
  storedSources?: boolean;
}

type GuestSources = Pick<MindMapData,
  'sourceFileContent' | 'originalPdfFileContent' | 'sourceFile2Content' | 'originalPdf2FileContent'
>;

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof localStorage !== 'undefined';
}

// ── Save a ghost map ────────────────────────────────────────────────

export function ghostSaveMap(
  data: MindMapData,
  sourceType: string = 'text'
): string {
  return writeGhostMap(`ghost-${crypto.randomUUID()}`, data, sourceType);
}

function writeGhostMap(id: string, data: MindMapData, sourceType: string, storedSources = false): string {
  if (!isBrowser()) return '';
  try {
    // Save the map data
    localStorage.setItem(
      `${GHOST_PREFIX}${id}`,
      JSON.stringify(data)
    );

    // Update metadata index
    const meta = ghostGetAllMeta();
    meta.push({
      id,
      topic: data.topic || 'Untitled',
      sourceType,
      nodeCount: data.nodeCount || 0,
      createdAt: Date.now(),
      ...(storedSources ? { storedSources: true } : {}),
    });

    localStorage.setItem(GHOST_META_KEY, JSON.stringify(meta.slice(-GHOST_MAX_MAPS)));
    for (const expired of meta.slice(0, Math.max(0, meta.length - GHOST_MAX_MAPS))) removeGhostData(expired);
    return id;
  } catch (e) {
    try { localStorage.removeItem(`${GHOST_PREFIX}${id}`); } catch { /* Storage can be blocked. */ }
    console.error('[GhostStorage] Failed to save map:', e);
    return '';
  }
}

/** Keep large attachments outside localStorage so a valid upload fits in a guest draft. */
export async function ghostSaveMapWithSources(data: MindMapData, sourceType: string) {
  const { sourceFileContent, originalPdfFileContent, sourceFile2Content, originalPdf2FileContent, ...outline } = data;
  if (!sourceFileContent && !originalPdfFileContent && !sourceFile2Content && !originalPdf2FileContent) {
    return ghostSaveMap(data, sourceType);
  }
  const id = `ghost-${crypto.randomUUID()}`;
  try {
    await writeSourceDraft('guest-attachments', id, {
      sourceFileContent, originalPdfFileContent, sourceFile2Content, originalPdf2FileContent,
    });
  } catch {
    return writeGhostMap(id, data, sourceType);
  }
  const saved = writeGhostMap(id, outline, sourceType, true);
  if (!saved) void deleteSourceDraft('guest-attachments', id).catch(console.warn);
  return saved;
}

function removeGhostData(meta: GhostMapMeta) {
  localStorage.removeItem(`${GHOST_PREFIX}${meta.id}`);
  if (meta.storedSources) void deleteSourceDraft('guest-attachments', meta.id).catch(console.warn);
}

// ── Retrieve a ghost map ────────────────────────────────────────────

export function ghostGetMap(id: string): MindMapData | null {
  if (!isBrowser()) return null;

  try {
    const raw = localStorage.getItem(`${GHOST_PREFIX}${id}`);
    if (!raw) return null;
    return JSON.parse(raw) as MindMapData;
  } catch {
    return null;
  }
}

export async function ghostReadMap(meta: GhostMapMeta) {
  const map = ghostGetMap(meta.id);
  if (!map || !meta.storedSources) return map;
  const sources = await readSourceDraft<GuestSources>('guest-attachments', meta.id);
  if (!sources) throw new Error('The original guest attachments are not available in this browser.');
  const { sourceFileContent, originalPdfFileContent, sourceFile2Content, originalPdf2FileContent } = sources;
  return { ...map, sourceFileContent, originalPdfFileContent, sourceFile2Content, originalPdf2FileContent };
}

// ── Get all ghost map metadata ──────────────────────────────────────

export function ghostGetAllMeta(): GhostMapMeta[] {
  if (!isBrowser()) return [];

  try {
    const raw = localStorage.getItem(GHOST_META_KEY);
    if (!raw) return [];
    const meta = JSON.parse(raw) as GhostMapMeta[];

    // Auto-clean expired maps
    const now = Date.now();
    const valid = meta.filter(m => now - m.createdAt < GHOST_TTL_MS);
    
    if (valid.length !== meta.length) {
      // Clean up expired map data
      meta.filter(m => now - m.createdAt >= GHOST_TTL_MS).forEach(removeGhostData);
      localStorage.setItem(GHOST_META_KEY, JSON.stringify(valid));
    }

    return valid;
  } catch {
    return [];
  }
}

// ── Get count of ghost maps generated ───────────────────────────────

export function ghostGetMapCount(): number {
  return ghostGetAllMeta().length;
}

// ── Get the most recent ghost map ───────────────────────────────────

export async function ghostGetLatestMap(): Promise<{ meta: GhostMapMeta; data: MindMapData } | null> {
  // A stale index entry must not hide earlier drafts that still exist.
  for (const meta of ghostGetAllMeta().reverse()) {
    const data = await ghostReadMap(meta);
    if (data) return { meta, data };
  }
  return null;
}

export async function ghostFindMapByTopic(topic: string): Promise<{ meta: GhostMapMeta; data: MindMapData } | null> {
  const normalized = topic.trim().toLowerCase();
  if (!normalized) return null;
  for (const meta of ghostGetAllMeta().reverse()) {
    if ((meta.topic || '').trim().toLowerCase() === normalized) {
      const data = await ghostReadMap(meta);
      if (data) return { meta, data };
    }
  }
  return null;
}

// ── Delete a specific ghost map ─────────────────────────────────────

export function ghostDeleteMap(id: string): void {
  if (!isBrowser()) return;

  const meta = ghostGetAllMeta();
  const draft = meta.find(map => map.id === id);
  if (draft) {
    localStorage.setItem(GHOST_META_KEY, JSON.stringify(meta.filter(map => map.id !== id)));
    removeGhostData(draft);
  }
}

// ── Check if user is in ghost mode ──────────────────────────────────

export function isGhostUser(): boolean {
  if (!isBrowser()) return false;
  return ghostGetMapCount() > 0;
}
