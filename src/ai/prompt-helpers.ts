import { getAgentExecution } from '@/server/agents/agent-execution';
/**
 * Shared prompt building blocks for AI flows.
 */

export const SYSTEM_GUARANTEES = `SYSTEM GUARANTEES:
- Output MUST be valid JSON (no markdown, no extra text)
- If invalid → internally self-correct before final output
- Do NOT explain, only generate

PRIORITY ORDER:
1. JSON schema correctness
2. Factual accuracy
3. Completeness
4. Brevity
5. Style/persona

CONFLICT RESOLVER: If instructions conflict → schema > brevity > ignore style`;

export const COMPACT_SYSTEM_GUARANTEES = `SYSTEM GUARANTEES:
- Output MUST be valid JSON (no markdown, no extra text)
- If invalid → internally self-correct before final output
- Do NOT explain, only generate`;

export const NODE_DESCRIPTION_RULE = 'Write each concept description as two short, distinct sentences in one string (about 30 words total). First state the key fact or definition; then add a relevant example, consequence, or concrete detail. If the supplied material supports only one statement, keep it accurate and do not pad or invent a second.';

export function buildPersonaInstruction(persona?: string): string {
  if (getAgentExecution()?.category === 'mindmap') return '';
  const p = (persona || 'teacher').toLowerCase().trim();
  if (p === 'concise') return 'PERSONA: Concise — use plain wording and keep both concept sentences brief.';
  if (p === 'creative') return 'PERSONA: Creative — allow metaphors and non-obvious angles.';
  if (p === 'sage' || p === 'cognitive sage') {
    return 'PERSONA: Cognitive Sage — reveal patterns, cross-domain links, philosophical depth.';
  }
  return 'PERSONA: Structured Expert — clear, specific, curriculum-style.';
}
