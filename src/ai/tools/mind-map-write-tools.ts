import { tool, type ToolSet } from 'ai';
import { z } from 'zod';
import {
  applyMindMapProposal,
  findNodeByPath,
  validateAddBranchContent,
  type ApplyProposalResult,
  type MindMapProposal,
} from '@/lib/mind-map-proposals';

export { applyMindMapProposal, type ApplyProposalResult, type MindMapProposal };

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function makeProposalId(): string {
  return `prop-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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
        'Propose adding a new branch/node to the mind map (requires user confirmation). Use parentPath "root" for a top-level sub-topic (include populated categories with subCategories so it is never empty), "SubTopic" for a category (include subCategories), or "SubTopic > Category" for a leaf item.',
      inputSchema: z.object({
        parentPath: z.string().min(1).max(300).describe('Path of the parent branch, or "root" for a new top-level sub-topic.'),
        name: z.string().trim().min(1).max(120).describe('Name of the new branch or node.'),
        description: z.string().max(400).optional().describe('Optional short description for a leaf item.'),
        categories: z
          .array(
            z.object({
              name: z.string().trim().min(1).max(120).describe('Category name.'),
              subCategories: z
                .array(
                  z.object({
                    name: z.string().trim().min(1).max(120).describe('Leaf item name.'),
                    description: z.string().trim().min(1).max(300).describe('Concise 1-2 sentence explanation of this item.'),
                  }),
                )
                .min(1)
                .max(5)
                .describe('Child leaf items inside this category.'),
            }),
          )
          .min(1)
          .max(5)
          .optional()
          .describe('Required when parentPath is "root": 2-4 categories with subCategories to populate the new sub-topic.'),
        subCategories: z
          .array(
            z.object({
              name: z.string().trim().min(1).max(120).describe('Leaf item name.'),
              description: z.string().trim().min(1).max(300).describe('Concise 1-2 sentence explanation of this item.'),
            }),
          )
          .min(1)
          .max(6)
          .optional()
          .describe('When adding a category under a sub-topic: 2-4 leaf items to populate it.'),
        reason: z.string().min(1).max(240).describe('Brief explanation of why this addition helps.'),
      }),
      execute: async ({ parentPath, name, description, categories, subCategories, reason }) => {
        const parent = root ? findNodeByPath(root, parentPath) : null;
        if (!parent) {
          return { status: 'invalid', error: `Parent branch "${parentPath}" was not found.` };
        }
        const proposal: MindMapProposal = {
          id: makeProposalId(),
          type: 'add_branch',
          parentPath: parentPath.trim(),
          name: name.trim(),
          ...(description?.trim() ? { description: description.trim() } : {}),
          ...(categories?.length
            ? {
                categories: categories.map(cat => ({
                  name: cat.name.trim(),
                  icon: 'folder',
                  subCategories: cat.subCategories.map(item => ({
                    name: item.name.trim(),
                    description: item.description.trim(),
                    icon: 'circle',
                  })),
                })),
              }
            : {}),
          ...(subCategories?.length
            ? {
                subCategories: subCategories.map(item => ({
                  name: item.name.trim(),
                  description: item.description.trim(),
                  icon: 'circle',
                })),
              }
            : {}),
          reason: reason.trim(),
        };
        const contentError = validateAddBranchContent(proposal, parent.level);
        if (contentError) return { status: 'invalid', error: contentError };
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
