
'use server';

import { z } from 'zod';
import { generateContent, AIProvider } from '@/ai/client-dispatcher';
import { MindMapData } from '@/types/mind-map';
import { SYSTEM_GUARANTEES } from '@/ai/prompt-helpers';

const SummarizeTopicOutputSchema = z.object({
    summary: z.string(),
});

export async function summarizeTopic(
    input: { mindMapData: MindMapData; apiKey?: string; provider?: AIProvider; model?: string; apiKeys?: Record<string, string>; baseUrls?: Record<string, string> }
): Promise<z.infer<typeof SummarizeTopicOutputSchema>> {
    const { provider, apiKey, model, mindMapData } = input;
    const topic = mindMapData.topic;
    const isCompare = mindMapData.mode === 'compare';

    let summaryContext = '';
    if (isCompare) {
        const cd = mindMapData.compareData;
        summaryContext = `TOPIC A vs B: ${topic}
SHARED CORE: ${JSON.stringify(cd.unityNexus.map((n: any) => n.title))}
DIMENSIONS: ${JSON.stringify(cd.dimensions)}
EXPERT VERDICT: ${cd.synthesisHorizon.expertVerdict}
FUTURE EVOLUTION: ${cd.synthesisHorizon.futureEvolution}`;
    } else {
        summaryContext = JSON.stringify(mindMapData).substring(0, 20000);
    }

    const systemPrompt = isCompare
        ? `${SYSTEM_GUARANTEES}

You are a Strategic Analyst and Comparative Synthesizer.

TASK: Summarize the comparison data for "${topic}" in 2–3 paragraphs.

FOCUS ON:
1. Why this comparison is significant (specific, not generic).
2. Unity Nexus (shared core) vs primary dimensional differences.
3. Expert Verdict and Future Evolution trajectory.

RULES:
- Avoid generic summaries like "Both topics are important in their fields."
- Use specific terms, named concepts, and concrete distinctions.
- DO NOT include URLs, links, or references.
- Style: professional executive summary.

Return ONLY: { "summary": "text" }`
        : `${SYSTEM_GUARANTEES}

You are an expert educational synthesizer.

TASK: Summarize the mind map for "${topic}" in 2–3 paragraphs.

FOCUS ON:
1. The hierarchical structure and how branches relate.
2. Key insights and non-obvious connections between concepts.
3. Relationships between subTopics — what ties them together.

RULES:
- Avoid generic summaries like "This mind map covers various aspects of ${topic}."
- Use specific node names and concrete insights from the map data.
- DO NOT include URLs, links, or references.

Return ONLY: { "summary": "text" }`;

    const userPrompt = isCompare
        ? `Strategic synthesis for "${topic}":\n\n${summaryContext}`
        : `Summarize mind map for "${topic}":\n\n${summaryContext}`;

    try {
        const result = await generateContent({
          provider,
          apiKey,
          apiKeys: input.apiKeys,
          baseUrls: input.baseUrls,
          model,
          strict: true,
          capability: 'fast',
          systemPrompt,
          userPrompt,
          schema: SummarizeTopicOutputSchema,
          taskType: 'summarize-topic',
        });
        if (!result?.summary) return { summary: `A structured exploration of ${topic} covering its core dimensions and key relationships.` };
        return result;
    } catch (e: any) {
        console.error('❌ Summarization failed:', e.message);
        return { summary: `A deep dive into ${topic}, revealing its intricate structure and essential insights.` };
    }
}
