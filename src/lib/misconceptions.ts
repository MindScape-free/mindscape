import type { MisconceptionItem } from '@/types/mind-map';

const nonEmptyText = (values: unknown[]) => values.find(value => typeof value === 'string' && value.trim()) as string | undefined;
const comparable = (value: string) => value.toLowerCase().replace(/[\s.!?]+/g, '');

export function normalizeMisconceptions(input: unknown): MisconceptionItem[] {
  if (!Array.isArray(input)) return [];
  const result: MisconceptionItem[] = [];
  const seen = new Set<string>();
  for (const row of input) {
    if (!row || typeof row !== 'object') continue;
    const claim = nonEmptyText([row.claim, row.myth, row.misconception])?.trim();
    const correction = nonEmptyText([row.correction, row.reality, row.truth, row.fact, row.correctedStatement])?.trim();
    if (!claim || !correction || comparable(claim) === comparable(correction) || seen.has(comparable(claim))) continue;
    seen.add(comparable(claim));
    result.push({ claim, correction });
  }
  return result.slice(0, 4);
}
