export type MindMapProposal =
  | {
      id: string;
      type: 'add_branch';
      parentPath: string;
      name: string;
      description?: string;
      categories?: Array<{
        name: string;
        icon?: string;
        subCategories?: Array<{ name: string; description: string; icon?: string }>;
      }>;
      subCategories?: Array<{ name: string; description: string; icon?: string }>;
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

function splitPath(path: string): string[] {
  return path
    .split('>')
    .map(segment => segment.trim())
    .filter(Boolean);
}

/**
 * Resolve a target path to root ("root" / empty), a subTopic, category, or subCategory.
 */
export function findNodeByPath(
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

/** Require populated children at both proposal creation and confirmation. */
export function validateAddBranchContent(
  proposal: Extract<MindMapProposal, { type: 'add_branch' }>,
  parentLevel: 'root' | 'subTopic' | 'category' | 'subCategory',
): string | undefined {
  const hasItems = (items: unknown): boolean =>
    Array.isArray(items) && items.length > 0 && items.every(item => {
      const record = asRecord(item);
      return !!(asString(record?.name) && asString(record?.description));
    });

  if (parentLevel === 'root') {
    if (!Array.isArray(proposal.categories) || !proposal.categories.length ||
        !proposal.categories.every(cat => {
          const record = asRecord(cat);
          return !!asString(record?.name) && hasItems(record?.subCategories);
        })) {
      return 'A new sub-topic needs named categories with at least one explained item each.';
    }
  } else if (parentLevel === 'subTopic' && !hasItems(proposal.subCategories)) {
    return 'A new category needs at least one named and explained item.';
  } else if (parentLevel === 'subCategory') {
    return 'Cannot add a nested branch under a leaf item.';
  }
}

/**
 * Pure, immutable applicator for user-confirmed mind-map proposals.
 * Safe to import in client bundles (no AI SDK dependency).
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

    const contentError = validateAddBranchContent(proposal, parent.level);
    if (contentError) {
      return { applied: false, data: mindMapData, summary: '', error: contentError };
    }

    if (parent.level === 'root') {
      const categories = Array.isArray(proposal.categories)
        ? proposal.categories
            .map(cat => {
              const catName = asString(cat.name);
              if (!catName) return null;
              const subCategories = Array.isArray(cat.subCategories)
                ? cat.subCategories
                    .map(item => {
                      const itemName = asString(item.name);
                      if (!itemName) return null;
                      return {
                        name: itemName,
                        description: asString(item.description) || `Details about ${itemName}.`,
                        icon: asString(item.icon) || 'circle',
                      };
                    })
                    .filter((item): item is { name: string; description: string; icon: string } => item !== null)
                : [];
              return {
                name: catName,
                icon: asString(cat.icon) || 'folder',
                subCategories,
              };
            })
            .filter((cat): cat is { name: string; icon: string; subCategories: Array<{ name: string; description: string; icon: string }> } => cat !== null)
        : [];
      const itemCount = categories.reduce((sum, cat) => sum + cat.subCategories.length, 0);
      subTopics.push({
        name,
        icon: 'layers',
        categories,
      });
      const detail = categories.length
        ? ` with ${categories.length} categor${categories.length === 1 ? 'y' : 'ies'}${itemCount ? ` (${itemCount} item${itemCount === 1 ? '' : 's'})` : ''}`
        : '';
      return { applied: true, data: next, summary: `Added sub-topic "${name}"${detail}.` };
    }

    if (parent.level === 'subTopic') {
      const cats = Array.isArray(parent.node.categories) ? parent.node.categories : [];
      const subCategories = Array.isArray(proposal.subCategories)
        ? proposal.subCategories
            .map(item => {
              const itemName = asString(item.name);
              if (!itemName) return null;
              return {
                name: itemName,
                description: asString(item.description) || `Details about ${itemName}.`,
                icon: asString(item.icon) || 'circle',
              };
            })
            .filter((item): item is { name: string; description: string; icon: string } => item !== null)
        : [];
      parent.node.categories = [
        ...cats,
        { name, icon: 'folder', subCategories },
      ];
      const detail = subCategories.length
        ? ` with ${subCategories.length} item${subCategories.length === 1 ? '' : 's'}`
        : '';
      return {
        applied: true,
        data: next,
        summary: `Added category "${name}"${detail} under "${asString(parent.node.name)}".`,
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
