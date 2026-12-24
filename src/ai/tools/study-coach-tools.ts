import { tool, type ToolSet } from 'ai';
import { z } from 'zod';
import { getMindMapOverview } from './mind-map-read-tools';

export interface ThinBranchRecommendation {
  name: string;
  categoryCount: number;
  leafCount: number;
  suggestion: string;
}

export interface StudyPlanStep {
  order: number;
  branchName: string;
  leafCount: number;
  focus: 'foundation' | 'deepen' | 'review';
  prompt: string;
}

export interface StudyPlan {
  topic: string;
  totalSteps: number;
  steps: StudyPlanStep[];
}

/**
 * Identify the thinnest branches in a mind map (sorted ascending by leaf count)
 * so the AI Study Coach can help learners prioritize gaps and expand weak areas.
 */
export function findThinBranches(
  mindMapData: unknown,
  maxLeafCount: number = 3,
): ThinBranchRecommendation[] {
  const overview = getMindMapOverview(mindMapData);
  const threshold = Math.max(0, maxLeafCount);

  return overview.branches
    .filter(branch => branch.leafCount <= threshold)
    .sort((a, b) => a.leafCount - b.leafCount || a.categoryCount - b.categoryCount)
    .map(branch => ({
      name: branch.name,
      categoryCount: branch.categoryCount,
      leafCount: branch.leafCount,
      suggestion:
        branch.leafCount === 0
          ? `This branch has no details yet. Start by outlining 2–3 core concepts under "${branch.name}".`
          : `Light coverage (${branch.leafCount} item${branch.leafCount === 1 ? '' : 's'}). Review fundamentals or add examples under "${branch.name}".`,
    }));
}

/**
 * Build a deterministic, ordered active-recall study plan from a mind map.
 */
export function suggestStudyPlan(
  mindMapData: unknown,
  maxSteps: number = 5,
): StudyPlan {
  const overview = getMindMapOverview(mindMapData);
  const limit = Math.max(1, Math.min(maxSteps, 10));

  const ordered = [...overview.branches].sort(
    (a, b) => a.leafCount - b.leafCount || a.name.localeCompare(b.name),
  );

  const steps: StudyPlanStep[] = ordered.slice(0, limit).map((branch, idx) => {
    const focus: StudyPlanStep['focus'] =
      branch.leafCount === 0 ? 'foundation' : branch.leafCount <= 3 ? 'deepen' : 'review';
    const prompt =
      focus === 'foundation'
        ? `Define the 3 most important concepts inside "${branch.name}".`
        : focus === 'deepen'
          ? `Explain how "${branch.name}" works with one concrete example.`
          : `Summarize "${branch.name}" from memory and test yourself with 2 questions.`;
    return {
      order: idx + 1,
      branchName: branch.name,
      leafCount: branch.leafCount,
      focus,
      prompt,
    };
  });

  return {
    topic: overview.topic,
    totalSteps: steps.length,
    steps,
  };
}

/**
 * Build optional Socratic Study Coach guidance for the system prompt.
 */
export function buildStudyCoachPrompt(params: {
  topic: string;
  missedConcepts?: string[];
}): string {
  const missed = (params.missedConcepts ?? []).map(item => item.trim()).filter(Boolean).slice(0, 8);
  const focusLine =
    missed.length > 0
      ? `\n- Prioritize helping the learner strengthen these recently missed concepts: ${missed.join(', ')}.`
      : '';
  return `## STUDY COACH MODE
- Guide the learner on "${params.topic}" step by step.
- When asked to coach, tutor, or quiz interactively, ask one short guiding question or offer a hint before revealing the full answer.${focusLine}`;
}

/**
 * Build safe, read-only Vercel AI SDK tools for AI Study Coach workflows.
 */
export function createStudyCoachTools(mindMapData: unknown): ToolSet {
  return {
    find_weak_or_thin_branches: tool({
      description: 'Find the thinnest or underdeveloped branches in the current mind map to prioritize studying or expansion.',
      inputSchema: z.object({
        maxLeafCount: z.number().int().min(0).max(10).optional().describe('Maximum leaf item count to treat as thin (default 3).'),
      }),
      execute: async ({ maxLeafCount }) => ({
        thinBranches: findThinBranches(mindMapData, maxLeafCount),
      }),
    }),
    suggest_study_plan: tool({
      description: 'Generate an ordered active-recall study plan based on branch depth in the current mind map.',
      inputSchema: z.object({
        maxSteps: z.number().int().min(1).max(10).optional().describe('Maximum number of study steps (default 5).'),
      }),
      execute: async ({ maxSteps }) => suggestStudyPlan(mindMapData, maxSteps),
    }),
  };
}
