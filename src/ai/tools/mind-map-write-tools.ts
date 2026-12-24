import { tool, type ToolSet } from 'ai';
import { z } from 'zod';

export type MindMapProposal =
  | {
      id: string;
      type: 'add_branch';
      parentPath: string;
      name: string;
      description?: string;
      reason: string;
    }
  | {
      id: string;
      type: 'rename_node';
      targetPath: string;
      currentName: string;
      newName: string;
      reason: string;
    }
  | {
      id: string;
      type: 'expand_node';
      targetPath: string;
      nodeName: string;
      suggestedItems: Array<{ name: string; description: string }>;
      reason: string;
    };

export interface ApplyProposalResult {
  applied: boolean;
  data: unknown;
  summary: string;
  error?: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function cloneMap<T>(data: T): T {
  return JSON.parse(JSON.stringify(data)) as T;
}

function makeProposalId(): string {
  return `prop-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function splitPath(path: string): string[] {
  return path
    .split('>')
    .map(segment => segment.trim())
    .filter(Boolean);
}

/**
 * Check whether a target path resolves to the root ("root" / empty),
 * a subTopic ("Memory Management"), a category ("Memory Management > Virtual Memory"),
 * or a subCategory ("Memory Management > Virtual Memory > Paging").
 */
function findNodeByPath(
  root: Record<string, unknown>,
  rawPath: string,
):
  | { level: 'root' }
  | { level: 'subTopic'; subTopicIndex: number; node: Record<string, unknown> }
  | { level: 'category'; subTopicIndex: number; categoryIndex: number; node: Record<string, unknown> }
  | {
      level: 'subCategory';
      subTopicIndex: number;
      categoryIndex: number;
      subCategoryIndex: number;
      node: Record<string, unknown>;
    }
  | null {
  const segments = splitPath(rawPath);
  if (segments.length === 0 || (segments.length === 1 && segments[0].toLowerCase() === 'root')) {
    return { level: 'root' };
  }

  const subTopics = Array.isArray(root.subTopics) ? root.subTopics : [];
  const targetL1 = segments[0].toLowerCase();
  const stIndex = subTopics.findIndex(item => asString(asRecord(item)?.name).toLowerCase() === targetL1);
  if (stIndex === -1) return null;
  const stNode = asRecord(subTopics[stIndex]);
  if (!stNode) return null;
  if (segments.length === 1) {
    return { level: 'subTopic', subTopicIndex: stIndex, node: stNode };
  }

  const categories = Array.isArray(stNode.categories) ? stNode.categories : [];
  const targetL2 = segments[1].toLowerCase();
  const catIndex = categories.findIndex(item => asString(asRecord(item)?.name).toLowerCase() === targetL2);
  if (catIndex === -1) return null;
  const catNode = asRecord(categories[catIndex]);
  if (!catNode) return null;
  if (segments.length === 2) {
    return { level: 'category', subTopicIndex: stIndex, categoryIndex: catIndex, node: catNode };
  }

  const subCategories = Array.isArray(catNode.subCategories) ? catNode.subCategories : [];
  const targetL3 = segments[2].toLowerCase();
  const scIndex = subCategories.findIndex(item => asString(asRecord(item)?.name).toLowerCase() === targetL3);
  if (scIndex === -1) return null;
  const scNode = asRecord(subCategories[scIndex]);
  if (!scNode) return null;
  return {
    level: 'subCategory',
    subTopicIndex: stIndex,
    categoryIndex: catIndex,
    subCategoryIndex: scIndex,
    node: scNode,
  };
}

/**
 * Pure, immutable applicator for user-confirmed mind-map proposals.
 * Never mutates the input `mindMapData`.
 */
export function applyMindMapProposal(mindMapData: unknown, proposal: MindMapProposal): ApplyProposalResult {
  const original = asRecord(mindMapData);
  if (!original) {
    return { applied: false, data: mindMapData, summary: '', error: 'Mind map data is unavailable.' };
  }

  const next = cloneMap(original);
  if (!Array.isArray(next.subTopics)) {
    next.subTopics = [];
  }
  const subTopics = next.subTopics as Array<Record<string, unknown>>;

  if (proposal.type === 'add_branch') {
    const name = proposal.name.trim();
    if (!name) {
      return { applied: false, data: mindMapData, summary: '', error: 'Branch name cannot be empty.' };
    }
    const parent = findNodeByPath(next, proposal.parentPath);
    if (!parent) {
      return {
        applied: false,
        data: mindMapData,
        summary: '',
        error: `Parent branch "${proposal.parentPath}" was not found.`,
      };
    }

    if (parent.level === 'root') {
      subTopics.push({
        name,
        icon: 'layers',
        categories: [],
      });
      return { applied: true, data: next, summary: `Added sub-topic "${name}".` };
    }

    if (parent.level === 'subTopic') {
      const cats = Array.isArray(parent.node.categories) ? parent.node.categories : [];
      parent.node.categories = [
        ...cats,
        { name, icon: 'folder', subCategories: [] },
      ];
      return {
        applied: true,
        data: next,
        summary: `Added category "${name}" under "${asString(parent.node.name)}".`,
      };
    }

    if (parent.level === 'category') {
      const items = Array.isArray(parent.node.subCategories) ? parent.node.subCategories : [];
      parent.node.subCategories = [
        ...items,
        {
          name,
          description: proposal.description?.trim() || `Details about ${name}.`,
          icon: 'circle',
        },
      ];
      return {
        applied: true,
        data: next,
        summary: `Added item "${name}" under "${proposal.parentPath}".`,
      };
    }

    return {
      applied: false,
      data: mindMapData,
      summary: '',
      error: 'Cannot add a nested branch under a leaf item.',
    };
  }

  if (proposal.type === 'rename_node') {
    const newName = proposal.newName.trim();
    if (!newName) {
      return { applied: false, data: mindMapData, summary: '', error: 'New name cannot be empty.' };
    }
    const target = findNodeByPath(next, proposal.targetPath);
    if (!target || target.level === 'root') {
      return {
        applied: false,
        data: mindMapData,
        summary: '',
        error: `Target node "${proposal.targetPath}" was not found.`,
      };
    }
    const previousName = asString(target.node.name);
    target.node.name = newName;
    return {
      applied: true,
      data: next,
      summary: `Renamed "${previousName}" to "${newName}".`,
    };
  }

  if (proposal.type === 'expand_node') {
    const itemsToAdd = proposal.suggestedItems
      .map(item => ({
        name: item.name.trim(),
        description: item.description.trim() || `Details about ${item.name.trim()}.`,
      }))
      .filter(item => item.name.length > 0);
    if (itemsToAdd.length === 0) {
      return { applied: false, data: mindMapData, summary: '', error: 'No items provided to expand.' };
    }
    const target = findNodeByPath(next, proposal.targetPath);
    if (!target || target.level === 'root' || target.level === 'subCategory') {
      return {
        applied: false,
        data: mindMapData,
        summary: '',
        error: `Expandable branch "${proposal.targetPath}" was not found.`,
      };
    }

    if (target.level === 'subTopic') {
      const cats = Array.isArray(target.node.categories) ? target.node.categories : [];
      target.node.categories = [
        ...cats,
        ...itemsToAdd.map(item => ({
          name: item.name,
          icon: 'folder',
          subCategories: [{ name: item.name, description: item.description, icon: 'circle' }],
        })),
      ];
      return {
        applied: true,
        data: next,
        summary: `Expanded "${asString(target.node.name)}" with ${itemsToAdd.length} categories.`,
      };
    }

    const existing = Array.isArray(target.node.subCategories) ? target.node.subCategories : [];
    target.node.subCategories = [
      ...existing,
      ...itemsToAdd.map(item => ({
        name: item.name,
        description: item.description,
        icon: 'circle',
      })),
    ];
    return {
      applied: true,
      data: next,
      summary: `Expanded "${asString(target.node.name)}" with ${itemsToAdd.length} items.`,
    };
  }

  return { applied: false, data: mindMapData, summary: '', error: 'Unsupported proposal type.' };
}

/**
 * Build confirmation-gated Vercel AI SDK write tools.
 * Calling these tools NEVER mutates the map directly — they emit a proposal
 * via `onProposal` for the user to approve or dismiss.
 */
export function createMindMapProposalTools(
  mindMapData: unknown,
  onProposal: (proposal: MindMapProposal) => void,
): ToolSet {
  const root = asRecord(mindMapData);

  return {
    propose_add_branch: tool({
      description:
        'Propose adding a new branch/node to the mind map (requires user confirmation). Use parentPath "root" for a top-level sub-topic, "SubTopic" for a category, or "SubTopic > Category" for a leaf item.',
      inputSchema: z.object({
        parentPath: z.string().min(1).max(300).describe('Path of the parent branch, or "root" for a new top-level sub-topic.'),
        name: z.string().min(1).max(120).describe('Name of the new branch or node.'),
        description: z.string().max(400).optional().describe('Optional short description for a leaf item.'),
        reason: z.string().min(1).max(240).describe('Brief explanation of why this addition helps.'),
      }),
      execute: async ({ parentPath, name, description, reason }) => {
        if (!root || !findNodeByPath(root, parentPath)) {
          return { status: 'invalid', error: `Parent branch "${parentPath}" was not found.` };
        }
        const proposal: MindMapProposal = {
          id: makeProposalId(),
          type: 'add_branch',
          parentPath: parentPath.trim(),
          name: name.trim(),
          ...(description?.trim() ? { description: description.trim() } : {}),
          reason: reason.trim(),
        };
        onProposal(proposal);
        return { status: 'pending_confirmation', proposal };
      },
    }),
    propose_rename_node: tool({
      description:
        'Propose renaming an existing sub-topic, category, or leaf item in the mind map (requires user confirmation).',
      inputSchema: z.object({
        targetPath: z.string().min(1).max(400).describe('Full ">" separated path to the existing node (e.g. "Memory Management > Virtual Memory").'),
        newName: z.string().min(1).max(120).describe('Proposed new name for the node.'),
        reason: z.string().min(1).max(240).describe('Brief explanation of why renaming improves clarity.'),
      }),
      execute: async ({ targetPath, newName, reason }) => {
        const found = root ? findNodeByPath(root, targetPath) : null;
        if (!found || found.level === 'root') {
          return { status: 'invalid', error: `Target node "${targetPath}" was not found.` };
        }
        const proposal: MindMapProposal = {
          id: makeProposalId(),
          type: 'rename_node',
          targetPath: targetPath.trim(),
          currentName: asString(found.node.name),
          newName: newName.trim(),
          reason: reason.trim(),
        };
        onProposal(proposal);
        return { status: 'pending_confirmation', proposal };
      },
    }),
    propose_expand_node: tool({
      description:
        'Propose expanding a sub-topic or category with 1-6 new child items (requires user confirmation).',
      inputSchema: z.object({
        targetPath: z.string().min(1).max(300).describe('Path to the sub-topic or category to expand.'),
        suggestedItems: z
          .array(
            z.object({
              name: z.string().min(1).max(120),
              description: z.string().min(1).max(300),
            }),
          )
          .min(1)
          .max(6)
          .describe('Child items to add once confirmed.'),
        reason: z.string().min(1).max(240).describe('Brief explanation of what gap this expansion fills.'),
      }),
      execute: async ({ targetPath, suggestedItems, reason }) => {
        const found = root ? findNodeByPath(root, targetPath) : null;
        if (!found || found.level === 'root' || found.level === 'subCategory') {
          return { status: 'invalid', error: `Expandable branch "${targetPath}" was not found.` };
        }
        const proposal: MindMapProposal = {
          id: makeProposalId(),
          type: 'expand_node',
          targetPath: targetPath.trim(),
          nodeName: asString(found.node.name),
          suggestedItems: suggestedItems.map(item => ({
            name: item.name.trim(),
            description: item.description.trim(),
          })),
          reason: reason.trim(),
        };
        onProposal(proposal);
        return { status: 'pending_confirmation', proposal };
      },
    }),
  };
}
