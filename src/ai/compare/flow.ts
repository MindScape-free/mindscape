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
    }
): Promise<GenerateComparisonMapOutputV2> {
    const { topic1, topic2, additionalTopics, depth = 'low', audience, searchContextA, searchContextB, images, provider, apiKey, model } = input;

    const system = systemPrompt;
    const user = userPromptTemplate(topic1, topic2, depth, searchContextA, searchContextB, audience, additionalTopics);

    const maxAttempts = 3;
    let lastError = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            const result = await generateContent({
                provider: provider || 'pollinations',
                apiKey,
                systemPrompt: system,
                userPrompt: user,
                images,
                schema: CompareMindMapSchema,
                taskType: 'generate-comparison-map',
                options: { model },
            });

            // Ensure topic is present for compatibility
            if (!result.topic) {
                result.topic = result.root?.title || `${topic1} vs ${topic2}`;
            }

            return result;
        } catch (e: any) {
            lastError = e;
            console.error(`❌ Comparison map V2 generation attempt ${attempt} failed:`, e.message);
            if (attempt === maxAttempts) throw e;

            // Exponential backoff: 1s, 2s, 4s...
            const delayMs = Math.pow(2, attempt - 1) * 1000;
            await new Promise(res => setTimeout(res, delayMs));
        }
    }

    throw lastError || new Error('Comparison map generation failed');
}
