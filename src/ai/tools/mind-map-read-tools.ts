import { tool, type ToolSet } from 'ai';
import { z } from 'zod';

export interface MapNodeMatch {
  level: 'subTopic' | 'category' | 'subCategory' | 'explanation';
  name: string;
  path: string;
  description?: string;
}

export interface MapBranchDetail {
  found: boolean;
  name?: string;
  level?: 'subTopic' | 'category';
  path?: string;
  leafCount?: number;
  categories?: Array<{
    name: string;
    items: Array<{ name: string; description?: string }>;
  }>;
  items?: Array<{ name: string; description?: string }>;
  explanation?: string;
}

export interface MapOverview {
  topic: string;
  mode: string;
  totalSubTopics: number;
  totalCategories: number;
  totalLeaves: number;
  branches: Array<{
    name: string;
    categoryCount: number;
    leafCount: number;
  }>;
  explanationKeys: string[];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function getSubTopics(mindMapData: unknown): Array<Record<string, unknown>> {
  const mm = asRecord(mindMapData);
  if (!mm || !Array.isArray(mm.subTopics)) return [];
  return mm.subTopics.map(asRecord).filter((item): item is Record<string, unknown> => item !== null);
}

function getCategories(subTopic: Record<string, unknown>): Array<Record<string, unknown>> {
  if (!Array.isArray(subTopic.categories)) return [];
  return subTopic.categories.map(asRecord).filter((item): item is Record<string, unknown> => item !== null);
}

function getSubCategories(category: Record<string, unknown>): Array<Record<string, unknown>> {
  if (!Array.isArray(category.subCategories)) return [];
  return category.subCategories.map(asRecord).filter((item): item is Record<string, unknown> => item !== null);
}

function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength).trimEnd()}…`;
}

/**
 * Pure search across a mind map's sub-topics, categories, leaf nodes, and stored explanations.
 */
export function searchMindMapNodes(mindMapData: unknown, query: string, limit: number = 12): MapNodeMatch[] {
  const term = query.trim().toLowerCase();
  if (!term) return [];

  const maxResults = Math.max(1, Math.min(limit, 30));
  const matches: MapNodeMatch[] = [];

  for (const st of getSubTopics(mindMapData)) {
    const stName = asString(st.name);
    if (stName && stName.toLowerCase().includes(term)) {
      matches.push({ level: 'subTopic', name: stName, path: stName });
    }
    for (const cat of getCategories(st)) {
      const catName = asString(cat.name);
      const catPath = stName ? `${stName} > ${catName}` : catName;
      if (catName && catName.toLowerCase().includes(term)) {
        matches.push({ level: 'category', name: catName, path: catPath });
      }
      for (const sc of getSubCategories(cat)) {
        const scName = asString(sc.name);
        const scDesc = asString(sc.description);
        if (
          (scName && scName.toLowerCase().includes(term)) ||
          (scDesc && scDesc.toLowerCase().includes(term))
        ) {
          matches.push({
            level: 'subCategory',
            name: scName || 'Item',
            path: catPath ? `${catPath} > ${scName || 'Item'}` : scName || 'Item',
            ...(scDesc ? { description: truncateText(scDesc, 240) } : {}),
          });
        }
      }
    }
  }

  const mm = asRecord(mindMapData);
  const explanations = asRecord(mm?.explanations);
  if (explanations) {
    for (const [key, value] of Object.entries(explanations)) {
      const expText = typeof value === 'string' ? value.trim() : asString(asRecord(value)?.explanation);
      if (key.toLowerCase().includes(term) || expText.toLowerCase().includes(term)) {
        matches.push({
          level: 'explanation',
          name: key,
          path: `Explanation: ${key}`,
          ...(expText ? { description: truncateText(expText, 240) } : {}),
        });
      }
    }
  }

  return matches.slice(0, maxResults);
}

/**
 * Pure lookup of a specific sub-topic or category branch (exact match first, then substring).
 */
export function getMindMapBranchDetails(mindMapData: unknown, branchName: string): MapBranchDetail {
  const term = branchName.trim().toLowerCase();
  if (!term) return { found: false };

  const subTopics = getSubTopics(mindMapData);
  const mm = asRecord(mindMapData);
  const explanations = asRecord(mm?.explanations);

  const findExplanation = (name: string): string | undefined => {
    if (!explanations) return undefined;
    const exact = explanations[name];
    const raw = typeof exact === 'string' ? exact : asString(asRecord(exact)?.explanation);
    if (raw) return truncateText(raw.trim(), 800);
    const matchKey = Object.keys(explanations).find(k => k.toLowerCase() === name.toLowerCase());
    if (!matchKey) return undefined;
    const val = explanations[matchKey];
    const text = typeof val === 'string' ? val : asString(asRecord(val)?.explanation);
    return text ? truncateText(text.trim(), 800) : undefined;
  };

  const formatSubTopic = (st: Record<string, unknown>): MapBranchDetail => {
    const name = asString(st.name);
    const cats = getCategories(st).map(cat => {
      const items = getSubCategories(cat).slice(0, 20).map(sc => ({
        name: asString(sc.name) || 'Item',
        ...(asString(sc.description) ? { description: truncateText(asString(sc.description), 220) } : {}),
      }));
      return { name: asString(cat.name) || 'Category', items };
    });
    const leafCount = cats.reduce((sum, c) => sum + c.items.length, 0);
    const explanation = findExplanation(name);
    return {
      found: true,
      name,
      level: 'subTopic',
      path: name,
      leafCount,
      categories: cats.slice(0, 15),
      ...(explanation ? { explanation } : {}),
    };
  };

  const formatCategory = (stName: string, cat: Record<string, unknown>): MapBranchDetail => {
    const name = asString(cat.name);
    const items = getSubCategories(cat).slice(0, 25).map(sc => ({
      name: asString(sc.name) || 'Item',
      ...(asString(sc.description) ? { description: truncateText(asString(sc.description), 240) } : {}),
    }));
    const explanation = findExplanation(name);
    return {
      found: true,
      name,
      level: 'category',
      path: stName ? `${stName} > ${name}` : name,
      leafCount: items.length,
      items,
      ...(explanation ? { explanation } : {}),
    };
  };

  // Pass 1: exact match on subTopic or category
  for (const st of subTopics) {
    if (asString(st.name).toLowerCase() === term) return formatSubTopic(st);
  }
  for (const st of subTopics) {
    const stName = asString(st.name);
    for (const cat of getCategories(st)) {
      if (asString(cat.name).toLowerCase() === term) return formatCategory(stName, cat);
    }
  }

  // Pass 2: substring match on subTopic or category
  for (const st of subTopics) {
    if (asString(st.name).toLowerCase().includes(term)) return formatSubTopic(st);
  }
  for (const st of subTopics) {
    const stName = asString(st.name);
    for (const cat of getCategories(st)) {
      if (asString(cat.name).toLowerCase().includes(term)) return formatCategory(stName, cat);
    }
  }

  return { found: false };
}

/**
 * Pure compact summary of the active mind map structure and node counts.
 */
export function getMindMapOverview(mindMapData: unknown): MapOverview {
  const mm = asRecord(mindMapData);
  const subTopics = getSubTopics(mindMapData);
  let totalCategories = 0;
  let totalLeaves = 0;

  const branches = subTopics.slice(0, 25).map(st => {
    const cats = getCategories(st);
    const leafCount = cats.reduce((sum, cat) => sum + getSubCategories(cat).length, 0);
    totalCategories += cats.length;
    totalLeaves += leafCount;
    return {
      name: asString(st.name) || 'Untitled Branch',
      categoryCount: cats.length,
      leafCount,
    };
  });

  const explanations = asRecord(mm?.explanations);
  return {
    topic: asString(mm?.topic) || 'Untitled Mind Map',
    mode: asString(mm?.mode) || 'single',
    totalSubTopics: subTopics.length,
    totalCategories,
    totalLeaves,
    branches,
    explanationKeys: explanations ? Object.keys(explanations).slice(0, 20) : [],
  };
}

/**
 * Build safe, read-only Vercel AI SDK tools scoped to the active mind map payload.
 */
export function createMindMapReadTools(mindMapData: unknown): ToolSet {
  return {
    list_map_overview: tool({
      description: 'Get the mind map topic, total counts, and every top-level branch with category and item counts (useful for finding thin or missing branches).',
      inputSchema: z.object({}),
      execute: async () => getMindMapOverview(mindMapData),
    }),
    search_map_nodes: tool({
      description: 'Search nodes, descriptions, and stored explanations inside the current mind map by keyword.',
      inputSchema: z.object({
        query: z.string().min(1).max(120).describe('Keyword or phrase to search for in the mind map.'),
        limit: z.number().int().min(1).max(30).optional().describe('Maximum number of matches to return (default 12).'),
      }),
      execute: async ({ query, limit }) => ({
        query,
        matches: searchMindMapNodes(mindMapData, query, limit),
      }),
    }),
    get_branch_details: tool({
      description: 'Inspect the full nested categories, items, descriptions, and stored explanation for a specific sub-topic or category branch.',
      inputSchema: z.object({
        branchName: z.string().min(1).max(200).describe('Exact or partial name of the sub-topic or category branch.'),
      }),
      execute: async ({ branchName }) => getMindMapBranchDetails(mindMapData, branchName),
    }),
  };
}
