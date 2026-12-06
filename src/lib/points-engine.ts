import { PointEventType } from '@/types/points';

export interface AwardResult {
  awarded: boolean;
  points: number;
  bonusPoints: number;
  multiplier: number;
  totalPoints: number;
  level: number;
  rank: string;
  leveledUp: boolean;
  previousLevel: number;
  cappedOut: boolean;
}

/**
 * Phase 4C Step 1 Decoupled Points Engine.
 *
 * All legacy database persistence has been completely decoupled and retired.
 * The interface is preserved as a lightweight no-op to prevent runtime breakages
 * in callers (XPProvider, useXP hooks).
 */
export async function awardPoints(
  _userId: string,
  _eventType: PointEventType,
  _metadata?: Record<string, any>
): Promise<AwardResult> {
  return {
    awarded: false,
    points: 0,
    bonusPoints: 0,
    multiplier: 1.0,
    totalPoints: 0,
    level: 1,
    rank: 'Spark',
    leveledUp: false,
    previousLevel: 1,
    cappedOut: false,
  };
}
