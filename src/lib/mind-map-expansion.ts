import type { ComparisonDimension, MindMapData } from '@/types/mind-map';

export interface AccordionSubTopicLike {
  id?: string;
  categories?: Array<{ id?: string; subCategories?: Array<{ id?: string }> }>;
}

/**
 * Resolves the stable accordion item ID for a sub-topic.
 * Matches MindMapAccordion's fallback when a sub-topic lacks a persisted UUID.
 */
export function getAccordionSubTopicId(
  subTopic: { id?: string } | null | undefined,
  index: number
): string {
  return subTopic?.id || `topic-${index}`;
}

/**
 * Resolves the stable accordion item ID for a category within a sub-topic.
 * Matches MindMapAccordion's fallback when a category lacks a persisted UUID.
 */
export function getAccordionCategoryId(
  category: { id?: string } | null | undefined,
  subTopicIndex: number,
  categoryIndex: number
): string {
  return category?.id || `cat-${subTopicIndex}-${categoryIndex}`;
}

/**
 * Collects all sub-topic and category IDs used by MindMapAccordion.
 */
export function getAllAccordionExpansionIds(
  subTopics: AccordionSubTopicLike[] = []
): { subTopicIds: string[]; categoryIds: string[] } {
  const subTopicIds: string[] = [];
  const categoryIds: string[] = [];

  subTopics.forEach((st, stIdx) => {
    subTopicIds.push(getAccordionSubTopicId(st, stIdx));
    (st.categories || []).forEach((cat, catIdx) => {
      categoryIds.push(getAccordionCategoryId(cat, stIdx, catIdx));
    });
  });

  return { subTopicIds, categoryIds };
}

/**
 * Returns the initial open sub-topics for a mind map (first sub-topic expanded in single mode).
 */
export function getInitialOpenSubTopics(mapData: MindMapData): string[] {
  if (mapData.mode === 'single' && mapData.subTopics && mapData.subTopics.length > 0) {
    return [getAccordionSubTopicId(mapData.subTopics[0], 0)];
  }
  return [];
}

/**
 * Returns true when every sub-topic and category in Accordion view is expanded.
 */
export function isAccordionAllExpanded(
  subTopics: AccordionSubTopicLike[] = [],
  openSubTopics: string[],
  openCategories: string[]
): boolean {
  const { subTopicIds, categoryIds } = getAllAccordionExpansionIds(subTopics);
  if (subTopicIds.length === 0) return false;

  const openSubSet = new Set(openSubTopics);
  const openCatSet = new Set(openCategories);

  return (
    subTopicIds.every((id) => openSubSet.has(id)) &&
    categoryIds.every((id) => openCatSet.has(id))
  );
}

/**
 * Resolves the stable tree-view node ID for a sub-topic.
 */
export function getTreeSubTopicId(
  subTopic: { id?: string } | null | undefined,
  subTopicIndex: number
): string {
  return subTopic?.id || `st-${subTopicIndex}`;
}

/**
 * Resolves the stable tree-view node ID for a category.
 */
export function getTreeCategoryId(
  category: { id?: string } | null | undefined,
  subTopicId: string,
  categoryIndex: number
): string {
  return category?.id || `${subTopicId}-cat-${categoryIndex}`;
}

/**
 * Resolves the stable tree-view node ID for a leaf sub-category.
 */
export function getTreeSubCategoryId(
  subCategory: { id?: string } | null | undefined,
  categoryId: string,
  subCategoryIndex: number
): string {
  return subCategory?.id || `${categoryId}-sub-${subCategoryIndex}`;
}

/**
 * Generates the initial collapsed set for Tree View: sub-topics visible, categories collapsed.
 */
export function getInitialTreeCollapsed(mapData: MindMapData): Set<string> {
  const collapsed = new Set<string>();
  if (mapData.mode !== 'single' || !mapData.subTopics) return collapsed;

  mapData.subTopics.forEach((st, stIdx) => {
    const stId = getTreeSubTopicId(st, stIdx);
    (st.categories || []).forEach((cat, catIdx) => {
      if ((cat.subCategories?.length || 0) > 0) {
        collapsed.add(getTreeCategoryId(cat, stId, catIdx));
      }
    });
  });

  return collapsed;
}

/**
 * Returns every collapsible node ID (sub-topics and categories with children) in Tree View.
 */
export function getAllTreeCollapsibleIds(mapData: MindMapData): string[] {
  if (mapData.mode !== 'single' || !mapData.subTopics) return [];

  const ids: string[] = [];
  mapData.subTopics.forEach((st, stIdx) => {
    const stId = getTreeSubTopicId(st, stIdx);
    if ((st.categories?.length || 0) > 0) {
      ids.push(stId);
    }
    (st.categories || []).forEach((cat, catIdx) => {
      if ((cat.subCategories?.length || 0) > 0) {
        ids.push(getTreeCategoryId(cat, stId, catIdx));
      }
    });
  });

  return ids;
}

/**
 * Returns true when every collapsible node in Tree View is currently expanded.
 */
export function isTreeAllExpanded(
  mapData: MindMapData,
  collapsedNodes: Set<string>
): boolean {
  const collapsibleIds = getAllTreeCollapsibleIds(mapData);
  if (collapsibleIds.length === 0) return false;
  return collapsibleIds.every((id) => !collapsedNodes.has(id));
}

export function getCompareDimensionKey(index: number, isCustom: boolean): string {
  return isCustom ? `custom-${index}` : `dim-${index}`;
}

/**
 * Collects all expandable panel keys (insights and optional sources) in Compare View.
 */
export function getComparePanelKeys(
  dimensions: ComparisonDimension[] = [],
  customDimensions: ComparisonDimension[] = []
): string[] {
  const keys: string[] = [];

  const collect = (list: ComparisonDimension[], isCustom: boolean) => {
    list.forEach((dim, idx) => {
      const dimKey = getCompareDimensionKey(idx, isCustom);
      keys.push(`insight:${dimKey}`);
      if (dim.sources && dim.sources.length > 0) {
        keys.push(`sources:${dimKey}`);
      }
    });
  };

  collect(dimensions, false);
  collect(customDimensions, true);

  return keys;
}

/**
 * Returns true when every expandable panel in Compare View is expanded.
 */
export function isCompareAllExpanded(
  dimensions: ComparisonDimension[],
  customDimensions: ComparisonDimension[],
  expandedPanels: Set<string>
): boolean {
  const allKeys = getComparePanelKeys(dimensions, customDimensions);
  if (allKeys.length === 0) return false;
  return allKeys.every((key) => expandedPanels.has(key));
}
