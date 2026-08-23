import type { SavedComparison } from '@/types/mind-map';

const STORAGE_KEY = 'mindscape-comparison-history';
const MAX_ENTRIES = 20;

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof localStorage !== 'undefined';
}

export function loadComparisonHistory(): SavedComparison[] {
  if (!isBrowser()) return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.sort((a: SavedComparison, b: SavedComparison) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export function saveComparison(entry: Omit<SavedComparison, 'id' | 'savedAt'>): SavedComparison {
  const history = loadComparisonHistory();
  const newEntry: SavedComparison = {
    ...entry,
    id: `compare-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    savedAt: Date.now(),
  };
  history.unshift(newEntry);
  const trimmed = history.slice(0, MAX_ENTRIES);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  return newEntry;
}

export function deleteComparison(id: string): boolean {
  if (!isBrowser()) return false;
  const history = loadComparisonHistory();
  const next = history.filter((e) => e.id !== id);
  if (next.length === history.length) return false;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return true;
}

export function getComparisonById(id: string): SavedComparison | undefined {
  return loadComparisonHistory().find((e) => e.id === id);
}
