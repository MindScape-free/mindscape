'use server';

import { CompareMindMapSchema } from './schema';
import { systemPrompt, userPromptTemplate } from './prompt';
import { generateContent, AIProvider } from '@/ai/client-dispatcher';
import { z } from 'zod';
import { SearchContext } from '@/ai/search/search-schema';

export type GenerateComparisonMapOutputV2 = z.infer<typeof CompareMindMapSchema>;

/**
 * Generates a comparison mind map using the refined schema and prompt.
 * Optionally uses search contexts for both topics to ground the comparison in current facts.
 */
export async function generateComparisonMapV2(
    input: {
        sourceA?: string;
        sourceB?: string;
        imageSides?: ('A' | 'B')[];
        topic1: string;
        topic2: string;
        additionalTopics?: string[];
        targetLang?: string;
        persona?: string;
        depth?: 'low' | 'medium' | 'deep';
        audience?: 'executive' | 'technical' | 'general';
        searchContextA?: SearchContext | null;
        searchContextB?: SearchContext | null;
        images?: { inlineData: { mimeType: string; data: string } }[];
        provider?: AIProvider;
        apiKey?: string;
        model?: string;
        apiKeys?: Record<string, string>;
        baseUrls?: Record<string, string>;
    }
): Promise<GenerateComparisonMapOutputV2> {
    const { topic1, topic2, additionalTopics, depth = 'low', audience, searchContextA, searchContextB, images, provider, apiKey, model } = input;

    const userPrompt = userPromptTemplate(topic1, topic2, depth, searchContextA, searchContextB, audience, additionalTopics, input);
    // The provider orchestrator owns transport retry, fallback, and structured output repair.
    const result = await generateContent({
        provider, apiKey, systemPrompt, userPrompt, images, schema: CompareMindMapSchema,
        apiKeys: input.apiKeys, baseUrls: input.baseUrls, strict: true,
        taskType: 'generate-comparison-map', options: { model },
    }) as GenerateComparisonMapOutputV2;
    const root = result.compareData.root;
    const allowedSources = new Set([...(searchContextA?.sources ?? []), ...(searchContextB?.sources ?? [])]
        .map(source => source.url).filter(url => /^https?:\/\//i.test(url)));
    return {
        ...result, topic: result.topic || root.title || (topic1 + ' vs ' + topic2),
        compareData: {
            ...result.compareData,
            root: { ...root, topicA: topic1, topicB: topic2, topics: [topic1, topic2, ...(additionalTopics || [])] },
            dimensions: result.compareData.dimensions.map(dimension => ({
                ...dimension, sources: dimension.sources?.filter(source => allowedSources.has(source.url)),
            })),
            relevantLinks: (result.compareData.relevantLinks ?? []).filter(link => allowedSources.has(link.url)),
        },
    };
}
