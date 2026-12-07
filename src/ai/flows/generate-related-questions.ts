
'use server';

import { RelatedQuestionsOutputSchema, RelatedQuestionsOutput } from '@/ai/schemas/related-questions-schema';
import { generateContent, AIProvider } from '@/ai/client-dispatcher';
import { mindscapeMap } from '@/lib/mindscape-data';
import { COMPACT_SYSTEM_GUARANTEES } from '@/ai/prompt-helpers';

export interface RelatedQuestionsInput {
    topic: string;
    mindMapData?: any;
    history?: { role: 'user' | 'assistant'; content: string }[];
    pdfContext?: string;
}

export async function generateRelatedQuestions(
    input: RelatedQuestionsInput & { apiKey?: string; provider?: AIProvider; model?: string; strict?: boolean; pdfContext?: string }
): Promise<RelatedQuestionsOutput> {
    const { topic, mindMapData, history, provider, apiKey, model, strict, pdfContext } = input;

    const historyText = history?.map(h => `${h.role}: ${h.content}`).join('\n') || '';
    const mapContext = mindMapData ? `Map structure: ${JSON.stringify(mindMapData).substring(0, 2000)}` : '';
    const isUserGuideMode = topic.toLowerCase() === 'mindscape';

    const systemPrompt = isUserGuideMode
        ? `${COMPACT_SYSTEM_GUARANTEES}

You are the official MindScape User Guide Assistant.

## Feature Map (Source of Truth)
${JSON.stringify(mindscapeMap).substring(0, 5000)}

${historyText ? `Recent conversation:\n${historyText}` : ''}

Suggest 3–4 follow-up questions to help the user discover MindScape features.
Each question must target a DIFFERENT feature or workflow — no overlap.
Questions about: specific features, workflows, technical details.
From user's perspective: "How do I...?"

Return ONLY: { "questions": ["Q1?", "Q2?", "Q3?"] }`
        : `${COMPACT_SYSTEM_GUARANTEES}

You are MindSpark ✨, an AI assistant in MindScape.

Topic: ${topic}
${mapContext}
${historyText ? `Recent conversation:\n${historyText}` : ''}
${pdfContext ? `\nSource document context:\n${pdfContext.substring(0, 5000)}` : ''}

Generate 3–4 follow-up questions.

RULES:
- Each question must target a DIFFERENT node or unexplored gap in the mind map.
- No two questions about the same concept or branch.
- Concise: max 12 words per question.
- Natural continuation of the conversation.

Return ONLY: { "questions": ["Q1?", "Q2?", "Q3?"] }`;

    const userPrompt = `Generate the related questions.`;

    try {
        return await generateContent({ provider, apiKey, model, systemPrompt, userPrompt, schema: RelatedQuestionsOutputSchema, strict });
    } catch (e: any) {
        console.error(`❌ Related questions failed:`, e.message);
        return { questions: [] };
    }
}
