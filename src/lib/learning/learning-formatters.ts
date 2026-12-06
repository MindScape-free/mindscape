/**
 * MindScape Layer 5 — Learning UI Formatters
 *
 * Translates authoritative learning-engine codes and scores into
 * calm, respectful, human-friendly presentation text and attributes.
 *
 * Adheres strictly to:
 * - Deterministic mappings (no client-side re-calculation)
 * - Section 16 & Section 40 UX language guidelines
 * - No technical jargon (e.g. no "posterior", "decay coefficient", "latent")
 */

import {
  RecommendationReason,
  FriendlyReasonDisplay,
  FriendlyMasteryDisplay,
  FriendlyDueDisplay,
} from './learning-ui-types';

/**
 * Human-friendly presentation for recommendation reasons.
 * Complies with Section 16 exact mappings.
 */
export function formatRecommendationReason(reason: RecommendationReason): FriendlyReasonDisplay {
  switch (reason) {
    case 'due_for_review':
      return {
        label: 'Due for review',
        description: 'Scheduled for spaced recall to maintain retention.',
        badgeColor: 'border-blue-500/40 bg-blue-500/10 text-blue-300',
        actionText: 'Review now',
      };
    case 'recently_failed':
      return {
        label: 'You struggled with this recently',
        description: 'Targeted reinforcement will help solidify this concept.',
        badgeColor: 'border-rose-500/40 bg-rose-500/10 text-rose-300',
        actionText: 'Practice now',
      };
    case 'weak_foundation':
      return {
        label: 'Strengthen the foundation',
        description: 'Mastering this prerequisite unlocks higher-level topics.',
        badgeColor: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
        actionText: 'Reinforce',
      };
    case 'memory_decay':
      return {
        label: 'Refresh your memory',
        description: 'It has been a while since you last retrieved this concept.',
        badgeColor: 'border-purple-500/40 bg-purple-500/10 text-purple-300',
        actionText: 'Refresh',
      };
    case 'ready_for_advancement':
      return {
        label: 'Ready to go deeper',
        description: 'You have solid fundamentals. Time to advance your knowledge.',
        badgeColor: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
        actionText: 'Learn next',
      };
    case 'unpracticed_discovery':
      return {
        label: "You haven't practiced this yet",
        description: 'New concept ready to be integrated into your mental model.',
        badgeColor: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300',
        actionText: 'Start learning',
      };
    default:
      return {
        label: 'Recommended for you',
        description: 'Identified by your learning graph.',
        badgeColor: 'border-slate-500/40 bg-slate-500/10 text-slate-300',
        actionText: 'Explore',
      };
  }
}

/**
 * Human-friendly presentation for mastery score (0..1).
 */
export function formatMasteryTier(score: number): FriendlyMasteryDisplay {
  if (score >= 0.85) {
    return {
      label: 'Strong',
      colorClass: 'text-emerald-400',
      bgClass: 'bg-emerald-500/10',
      borderClass: 'border-emerald-500/30',
      description: 'Solid conceptual understanding and reliable recall.',
    };
  }
  if (score >= 0.65) {
    return {
      label: 'Competent',
      colorClass: 'text-blue-400',
      bgClass: 'bg-blue-500/10',
      borderClass: 'border-blue-500/30',
      description: 'Good comprehension; minor practice keeps it fresh.',
    };
  }
  if (score >= 0.40) {
    return {
      label: 'Developing',
      colorClass: 'text-amber-400',
      bgClass: 'bg-amber-500/10',
      borderClass: 'border-amber-500/30',
      description: 'Gaining familiarity; active practice will accelerate mastery.',
    };
  }
  if (score > 0) {
    return {
      label: 'Needs practice',
      colorClass: 'text-rose-400',
      bgClass: 'bg-rose-500/10',
      borderClass: 'border-rose-500/30',
      description: 'Early in the learning process or needs reinforcement.',
    };
  }
  return {
    label: 'Not practiced',
    colorClass: 'text-slate-400',
    bgClass: 'bg-slate-500/10',
    borderClass: 'border-slate-500/30',
    description: 'No review history yet.',
  };
}

/**
 * Human-friendly presentation for due dates.
 */
export function formatDueText(dueAtString: string | null | undefined, asOf: Date = new Date()): FriendlyDueDisplay {
  if (!dueAtString) {
    return {
      label: 'Not scheduled',
      isOverdue: false,
      colorClass: 'text-slate-400',
    };
  }

  const dueDate = new Date(dueAtString);
  const diffMs = dueDate.getTime() - asOf.getTime();
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    const overdueDays = Math.abs(diffDays);
    return {
      label: overdueDays === 1 ? 'Overdue by 1 day' : `Overdue by ${overdueDays} days`,
      isOverdue: true,
      colorClass: 'text-rose-400 font-semibold',
    };
  }

  if (diffDays === 0) {
    return {
      label: 'Due today',
      isOverdue: true,
      colorClass: 'text-amber-400 font-semibold',
    };
  }

  if (diffDays === 1) {
    return {
      label: 'Due tomorrow',
      isOverdue: false,
      colorClass: 'text-blue-300',
    };
  }

  return {
    label: `Due in ${diffDays} days`,
    isOverdue: false,
    colorClass: 'text-slate-300',
  };
}

/**
 * Human-friendly Leitner box presentation.
 */
export function formatLeitnerBox(boxLevel: number | null | undefined): string {
  if (!boxLevel) return 'Unscheduled';
  switch (boxLevel) {
    case 1:
      return 'Box 1 · Daily recall';
    case 2:
      return 'Box 2 · Every 3 days';
    case 3:
      return 'Box 3 · Weekly';
    case 4:
      return 'Box 4 · Every 3 weeks';
    case 5:
      return 'Box 5 · Bi-monthly (Mastered)';
    default:
      return `Box ${boxLevel}`;
  }
}
