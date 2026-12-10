import type { ChatMessage } from '@/types/chat';

export type PracticeLevel = 'Sub-topic' | 'Category' | 'Concept';

type PracticeNode = {
  name: string;
  thought?: string;
  description?: string;
  insight?: string;
  categories?: readonly { name: string }[];
  subCategories?: readonly { name: string }[];
};

export type PracticeScope = {
  level: PracticeLevel;
  topic: string;
  ancestors: string[];
  notes?: string;
  childTopics: string[];
};

const clean = (value: string, limit: number) => value.replace(/\s+/g, ' ').trim().slice(0, limit);

export function buildPracticeScope(level: PracticeLevel, node: PracticeNode, ancestors: readonly string[]): PracticeScope {
  const children = level === 'Sub-topic' ? node.categories : level === 'Category' ? node.subCategories : [];
  const notes = node.description || node.thought || node.insight;
  return {
    level,
    topic: clean(node.name, 240),
    ancestors: ancestors.slice(-6).map(name => clean(name, 240)).filter(Boolean),
    notes: notes ? clean(notes, 1200) : undefined,
    childTopics: (children ?? []).slice(0, 10).map(child => clean(child.name, 160)).filter(Boolean),
  };
}

export const QA_ANSWER_OPTIONS = [
  { id: 'short', label: 'Short', hint: '2–3 sentences', instruction: 'Give a short answer in 2 to 3 sentences. Lead with the direct answer and include only essential context.' },
  { id: 'standard', label: 'Standard', hint: 'Brief explanation', instruction: 'Give a standard-length answer in about 1 to 2 short paragraphs. Explain the main reasoning and include one simple example when helpful.' },
  { id: 'detailed', label: 'Detailed', hint: 'Steps and examples', instruction: 'Give a detailed answer. Explain how and why, add relevant steps or examples, and use short headings when useful. Stay focused on the selected node.' },
] as const;

export type QAAnswerDepth = typeof QA_ANSWER_OPTIONS[number]['id'];
export const DEFAULT_QA_ANSWER_DEPTH: QAAnswerDepth = 'standard';

export function practiceQuestionForChat(scope: PracticeScope, question: string, depth: QAAnswerDepth = DEFAULT_QA_ANSWER_DEPTH): string {
  const context = scope.ancestors.length ? ' Parent topics are context only: ' + scope.ancestors.join(' > ') + '.' : '';
  const answer = QA_ANSWER_OPTIONS.find(option => option.id === depth)?.instruction ?? QA_ANSWER_OPTIONS[1].instruction;
  return 'Answer this question about the selected ' + scope.level.toLowerCase() +
    ' ' + JSON.stringify(scope.topic) + ' only. Do not turn it into a review of the whole map.' + context + '\n\n' + answer + '\n\n' + question;
}

export function buildNodeQAChatMessage(scope: PracticeScope, question: string, depth: QAAnswerDepth) {
  return { content: question, modelPrompt: practiceQuestionForChat(scope, question, depth) };
}

/** Read older Q&A turns cleanly without mutating stored conversations. */
export function normalizeLegacyNodeQA(message: ChatMessage): ChatMessage {
  if (message.role !== 'user' || message.type !== 'text' || message.modelPrompt || typeof message.content !== 'string') return message;
  const [scope, ...parts] = message.content.split('\n\n');
  if (!/^(?:Answer this question|Help me work through this practice question) about the selected (?:sub-topic|category|concept) "(?:[^"\\]|\\.)+" only\. Do not turn it into a review of the whole map\.(?: Parent topics are context only: .+\.)?$/.test(scope)) return message;
  if (QA_ANSWER_OPTIONS.some(option => option.instruction === parts[0])) parts.shift();
  const question = parts.join('\n\n').trim();
  return question ? { ...message, content: question, modelPrompt: message.content } : message;
}
