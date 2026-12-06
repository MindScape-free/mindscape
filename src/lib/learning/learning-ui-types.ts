/**
 * MindScape Layer 5 — Learning UI Types
 *
 * Presentation types strictly adhering to authoritative Layer 4 data structures:
 * - NODE != CONCEPT preserved
 * - Presentation translations do NOT alter underlying authoritative semantics
 */

import { RecommendationReason, RecommendationUrgency, RecommendedActivityType } from '@/lib/recommendation-engine';
import { ConceptMasteryCardData } from '@/app/actions/learning-actions';
import { ReviewQueueItem } from '@/lib/review-engine';

export type { RecommendationReason, RecommendationUrgency, RecommendedActivityType };
export type { ConceptMasteryCardData, ReviewQueueItem };

export type MasteryBadgeVariant = 'strong' | 'competent' | 'developing' | 'novice' | 'unpracticed';

export interface FriendlyReasonDisplay {
  label: string;
  description: string;
  badgeColor: string;
  actionText: string;
}

export interface FriendlyMasteryDisplay {
  label: string;
  colorClass: string;
  bgClass: string;
  borderClass: string;
  description: string;
}

export interface FriendlyDueDisplay {
  label: string;
  isOverdue: boolean;
  colorClass: string;
}
