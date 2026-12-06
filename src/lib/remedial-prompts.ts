/**
 * MindScape Phase 12: Contextual Remedial Synthesis — Prompt Engine
 *
 * Core Principles & Invariants:
 * 1. Pure deterministic prompt builder.
 * 2. Strict reuse of Phase 11 KnowledgeGapType and Phase 9 RelationType.
 * 3. AI output is untrusted data, never authority: AI-provided IDs are discarded.
 * 4. Correctness boundary: Exactly 8-12 bridging nodes and 3 targeted quiz questions.
 * 5. Input sanitization: Untrusted concept labels are isolated and sanitized against injection delimiters.
 */

import { KnowledgeGapType } from '@/lib/learning-paths';
import { RelationType } from '@/lib/concept-graph';

export interface AuthoritativePrerequisiteContext {
  id: string;
  name: string;
  canonicalKey: string;
  masteryScore: number;
  relationType: RelationType;
}

export interface AuthoritativeRemedialContext {
  userId: string;
  targetConcept: {
    id: string;
    name: string;
    canonicalKey: string;
    masteryScore: number;
  };
  gapType: KnowledgeGapType;
  deficientPrerequisites: AuthoritativePrerequisiteContext[];
  remedialGoal: string;
  preferredLanguage?: string;
}

/**
 * Builds a deterministic, authoritative remedial goal string template based on gap type and concepts.
 */
export function buildDeterministicRemedialGoal(
  gapType: KnowledgeGapType,
  targetName: string,
  prereqNames: string[]
): string {
  const sanitizedTarget = sanitizeUntrustedString(targetName);
  const prereqList = prereqNames.map(sanitizeUntrustedString).filter(Boolean);
  const prereqString = prereqList.length > 0 ? prereqList.join(', ') : 'foundational prerequisites';

  switch (gapType) {
    case 'fragile_knowledge':
      return `Reinforce foundation in '${prereqString}' to solidify advanced comprehension of '${sanitizedTarget}'.`;
    case 'critical_bottleneck':
      return `Unblock learning bottleneck in '${sanitizedTarget}' by strengthening foundational prerequisite concepts: '${prereqString}'.`;
    case 'memory_decay':
      return `Reactivate decaying cognitive mastery in '${sanitizedTarget}' and overdue review schedules.`;
    case 'unconnected_island':
      return `Contextualize isolated concept '${sanitizedTarget}' by establishing relational prerequisite connections.`;
    default:
      return `Bridge knowledge gap in '${sanitizedTarget}' through targeted prerequisite reinforcement.`;
  }
}

/**
 * Sanitizes untrusted user strings against delimiter injection and markdown breakouts.
 */
export function sanitizeUntrustedString(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/[`"'\\<>{}\(\)]/g, ' ') // Strip delimiter characters and function call parens
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120); // Length clamp
}

/**
 * Builds the AI generation prompt for synthesizing an 8-12 node bridging remedial mind map.
 */
export function buildRemedialMapPrompt(context: AuthoritativeRemedialContext): string {
  const target = sanitizeUntrustedString(context.targetConcept.name);
  const prereqs = context.deficientPrerequisites
    .map((p) => `- ${sanitizeUntrustedString(p.name)} (Current Mastery: ${Math.round(p.masteryScore * 100)}%, Relation: ${p.relationType})`)
    .join('\n');

  const langInstruction = context.preferredLanguage
    ? `Language: Respond strictly in ${sanitizeUntrustedString(context.preferredLanguage)}.`
    : 'Language: English.';

  return `You are a cognitive science learning system generating a focused remedial mind map.

=== IMMUTABLE GENERATION RULES ===
1. Goal: Bridge the diagnosed knowledge gap by reinforcing foundational concepts needed to comprehend the target topic.
2. Target Topic: "${target}"
3. Knowledge Gap Diagnosis: ${context.gapType.replace('_', ' ').toUpperCase()}
4. Remedial Objective: ${context.remedialGoal}
5. Node Count: STRICTLY between 8 and 12 nodes total (root + 7 to 11 child nodes). DO NOT generate an exhaustive generic overview. Keep it targeted, concise, and focused on bridging deficits.
6. Allowed Relationship Types: ONLY use 'prerequisite_of', 'part_of', 'derived_from', 'related_to', or 'contrasts_with'.
7. Output Format: Output ONLY raw JSON matching the schema below. No markdown backticks, no preamble, no conversational text.
8. ${langInstruction}

=== DEFICIENT FOUNDATIONAL PREREQUISITES ===
${prereqs.length > 0 ? prereqs : '- No direct deficient prerequisites identified; focus on core foundational primitives.'}

=== REQUIRED JSON SCHEMA ===
{
  "title": "${target}: Remedial Bridge",
  "nodes": [
    {
      "label": "Concept Name",
      "description": "Concise 1-sentence explanation focusing on foundational mechanics.",
      "parentLabel": "Parent Concept Name or null if root",
      "relationType": "prerequisite_of | part_of | derived_from | related_to | contrasts_with"
    }
  ]
}`;
}

/**
 * Builds the AI prompt for generating a 3-question active recall diagnostic micro-quiz.
 */
export function buildRemedialQuizPrompt(context: AuthoritativeRemedialContext): string {
  const target = sanitizeUntrustedString(context.targetConcept.name);
  const prereqs = context.deficientPrerequisites
    .map((p) => `- Prerequisite: "${sanitizeUntrustedString(p.name)}" (ID: "${p.id}", Mastery: ${Math.round(p.masteryScore * 100)}%)`)
    .join('\n');

  const langInstruction = context.preferredLanguage
    ? `Language: Respond strictly in ${sanitizeUntrustedString(context.preferredLanguage)}.`
    : 'Language: English.';

  return `You are an educational assessment specialist generating an active recall micro-quiz.

=== IMMUTABLE QUIZ RULES ===
1. Target Topic: "${target}"
2. Diagnosed Gap: ${context.gapType.replace('_', ' ').toUpperCase()}
3. Primary Objective: Test understanding of the DEFICIENT PREREQUISITE concepts that block comprehension of "${target}". Do NOT merely test trivial trivia about "${target}".
4. Cardinality: Exactly THREE (3) multiple-choice questions.
5. Options: Exactly FOUR (4) distinct options per question.
6. Correct Index: Exactly one integer between 0 and 3.
7. Output Format: Output ONLY raw JSON matching the schema below. No markdown, no commentary.
8. ${langInstruction}

=== DEFICIENT PREREQUISITES TO TARGET ===
${prereqs.length > 0 ? prereqs : `- Foundational Concepts for "${target}" (ID: "${context.targetConcept.id}")`}

=== REQUIRED JSON SCHEMA ===
{
  "questions": [
    {
      "prerequisiteConceptId": "${context.deficientPrerequisites[0]?.id || context.targetConcept.id}",
      "prerequisiteConceptName": "${sanitizeUntrustedString(context.deficientPrerequisites[0]?.name || context.targetConcept.name)}",
      "prompt": "Clear, direct conceptual question testing foundational mechanism...",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctAnswerIndex": 0,
      "explanation": "Concise explanation of why this answer is correct and how it enables comprehension of ${target}."
    }
  ]
}`;
}
