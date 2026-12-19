import { jsonrepair } from 'jsonrepair';
import type {
  MapGenerationPartial,
  MapGenerationPartialBranch,
  MapGenerationPartialPreviewBranch,
  MapGenerationPartialPreviewCategory,
  MapGenerationPartialPreviewConcept,
} from './map-generation-progress';

/**
 * Safely extracts completed/named branches, counts, and a deterministic
 * previewMap from an in-progress LLM JSON buffer without ever throwing.
 */
export function extractPartialMindMap(buffer: string): MapGenerationPartial | null {
  const start = buffer.indexOf('{');
  if (start === -1) return null;

  try {
    const repaired = jsonrepair(buffer.slice(start));
    const parsed = JSON.parse(repaired) as {
      topic?: unknown;
      shortTitle?: unknown;
      icon?: unknown;
      subTopics?: unknown;
    };
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.subTopics)) {
      return null;
    }

    const branches: MapGenerationPartialBranch[] = [];
    const previewSubTopics: MapGenerationPartialPreviewBranch[] = [];
    let totalConcepts = 0;

    for (let i = 0; i < parsed.subTopics.length; i++) {
      const rawBranch = parsed.subTopics[i];
      if (!rawBranch || typeof rawBranch !== 'object') continue;
      const b = rawBranch as { name?: unknown; icon?: unknown; insight?: unknown; categories?: unknown };
      const name = typeof b.name === 'string' ? b.name.trim() : '';
      if (!name) continue;

      const rawCats = Array.isArray(b.categories) ? b.categories : [];
      const previewCategories: MapGenerationPartialPreviewCategory[] = [];
      let branchConceptCount = 0;

      for (let j = 0; j < rawCats.length; j++) {
        const rawCat = rawCats[j];
        if (!rawCat || typeof rawCat !== 'object') continue;
        const c = rawCat as { name?: unknown; icon?: unknown; insight?: unknown; subCategories?: unknown };
        const catName = typeof c.name === 'string' ? c.name.trim() : '';
        if (!catName) continue;

        const rawSubs = Array.isArray(c.subCategories) ? c.subCategories : [];
        const previewConcepts: MapGenerationPartialPreviewConcept[] = [];
        for (let k = 0; k < rawSubs.length; k++) {
          const rawSub = rawSubs[k];
          if (!rawSub || typeof rawSub !== 'object') continue;
          const s = rawSub as { name?: unknown; description?: unknown; icon?: unknown };
          const subName = typeof s.name === 'string' ? s.name.trim() : '';
          if (!subName) continue;
          previewConcepts.push({
            id: `stream-s-${i}-${j}-${k}`,
            name: subName.slice(0, 120),
            description: typeof s.description === 'string' ? s.description.trim() : '',
            icon: typeof s.icon === 'string' && s.icon.trim() ? s.icon.trim() : 'sparkles',
          });
        }

        branchConceptCount += previewConcepts.length;
        previewCategories.push({
          id: `stream-c-${i}-${j}`,
          name: catName.slice(0, 100),
          icon: typeof c.icon === 'string' && c.icon.trim() ? c.icon.trim() : 'sparkles',
          ...(typeof c.insight === 'string' && c.insight.trim() ? { insight: c.insight.trim() } : {}),
          subCategories: previewConcepts,
        });
      }

      totalConcepts += branchConceptCount;
      branches.push({
        name: name.slice(0, 80),
        categoryCount: previewCategories.length,
        conceptCount: branchConceptCount,
      });
      previewSubTopics.push({
        id: `stream-b-${i}`,
        name: name.slice(0, 100),
        icon: typeof b.icon === 'string' && b.icon.trim() ? b.icon.trim() : 'sparkles',
        ...(typeof b.insight === 'string' && b.insight.trim() ? { insight: b.insight.trim() } : {}),
        categories: previewCategories,
      });
    }

    if (branches.length === 0) return null;

    const shortTitle =
      typeof parsed.shortTitle === 'string' && parsed.shortTitle.trim()
        ? parsed.shortTitle.trim().slice(0, 80)
        : undefined;
    const topic =
      typeof parsed.topic === 'string' && parsed.topic.trim()
        ? parsed.topic.trim().slice(0, 200)
        : shortTitle || 'Mind Map';
    const icon =
      typeof parsed.icon === 'string' && parsed.icon.trim()
        ? parsed.icon.trim()
        : 'sparkles';

    return {
      shortTitle,
      branches,
      totalConcepts,
      previewMap: {
        topic,
        shortTitle,
        icon,
        subTopics: previewSubTopics,
      },
    };
  } catch {
    return null;
  }
}
