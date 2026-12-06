/**
 * Ghost Mode Storage — Client-side persistence for unauthenticated users.
 * 
 * Ghost maps are stored in localStorage (survives tab close / OAuth redirect)
 * instead of sessionStorage (lost on tab close). Each ghost map is keyed by
 * a timestamp-based ID and auto-cleaned after 24 hours.
 * 
 * When a user signs up, ghostMigrate() moves all ghost maps to their Supabase
 * account and clears local storage.
 */

import type { MindMapData } from '@/types/mind-map';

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
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof localStorage !== 'undefined';
}

// ── Save a ghost map ────────────────────────────────────────────────

export function ghostSaveMap(
  data: MindMapData,
  sourceType: string = 'text'
): string {
  if (!isBrowser()) return '';

  const id = `ghost-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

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
    });

    // Enforce max ghost maps — remove oldest if over limit
    while (meta.length > GHOST_MAX_MAPS) {
      const oldest = meta.shift();
      if (oldest) {
        localStorage.removeItem(`${GHOST_PREFIX}${oldest.id}`);
      }
    }

    localStorage.setItem(GHOST_META_KEY, JSON.stringify(meta));
    return id;
  } catch (e) {
    console.error('[GhostStorage] Failed to save map:', e);
    return '';
  }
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
      const expiredIds = meta.filter(m => now - m.createdAt >= GHOST_TTL_MS).map(m => m.id);
      expiredIds.forEach(id => localStorage.removeItem(`${GHOST_PREFIX}${id}`));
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

export function ghostGetLatestMap(): { meta: GhostMapMeta; data: MindMapData } | null {
  const allMeta = ghostGetAllMeta();
  if (allMeta.length === 0) return null;

  const latest = allMeta[allMeta.length - 1];
  const data = ghostGetMap(latest.id);
  if (!data) return null;

  return { meta: latest, data };
}

// ── Delete a specific ghost map ─────────────────────────────────────

export function ghostDeleteMap(id: string): void {
  if (!isBrowser()) return;

  localStorage.removeItem(`${GHOST_PREFIX}${id}`);
  const meta = ghostGetAllMeta().filter(m => m.id !== id);
  localStorage.setItem(GHOST_META_KEY, JSON.stringify(meta));
}

// ── Clear all ghost maps ────────────────────────────────────────────

export function ghostClearAll(): void {
  if (!isBrowser()) return;

  const meta = ghostGetAllMeta();
  meta.forEach(m => localStorage.removeItem(`${GHOST_PREFIX}${m.id}`));
  localStorage.removeItem(GHOST_META_KEY);
}

// ── Migrate ghost maps to authenticated user ────────────────────────
// Returns the ghost map data so the caller can save to Supabase.

export function ghostMigrateAll(): Array<{ meta: GhostMapMeta; data: MindMapData }> {
  const allMeta = ghostGetAllMeta();
  const results: Array<{ meta: GhostMapMeta; data: MindMapData }> = [];

  for (const meta of allMeta) {
    const data = ghostGetMap(meta.id);
    if (data) {
      results.push({ meta, data });
    }
  }

  // Clear all ghost data after extraction
  ghostClearAll();
  return results;
}

// ── Check if user is in ghost mode ──────────────────────────────────

export function isGhostUser(): boolean {
  if (!isBrowser()) return false;
  return ghostGetMapCount() > 0;
}
