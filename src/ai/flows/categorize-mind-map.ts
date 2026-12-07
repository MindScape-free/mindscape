
'use server';

import { z } from 'zod';
import { generateContent, AIProvider } from '@/ai/client-dispatcher';
import { COMPACT_SYSTEM_GUARANTEES } from '@/ai/prompt-helpers';

export interface CategorizeMindMapInput {
    topic: string;
    summary?: string;
}

const CategorizeMindMapOutputSchema = z.object({
    categories: z.array(z.string()),
});
export type CategorizeMindMapOutput = z.infer<typeof CategorizeMindMapOutputSchema>;

export async function categorizeMindMap(
    input: CategorizeMindMapInput & { apiKey?: string; provider?: AIProvider; model?: string }
): Promise<CategorizeMindMapOutput> {
    const { topic, summary, provider, apiKey, model } = input;

    const systemPrompt = `${COMPACT_SYSTEM_GUARANTEES}

You are an expert content categorizer.`;

    const userPrompt = `Categorize this mind map into 3–5 broad, relevant categories.

Topic: "${topic}"
${summary ? `Summary: "${summary}"` : ''}

RULES:
- Each category must be a distinct domain — no overlapping categories.
- Use broad, well-known domains: Technology, Science, Education, Health, Business, History, Arts, Philosophy, Self-Improvement, Marketing, Engineering, Nature, Law, Finance, Psychology.
- Do NOT use subcategories of each other (e.g., not both "Technology" and "Software Engineering").

Return ONLY: { "categories": ["Cat1", "Cat2", "Cat3"] }`;

    return await generateContent({
        provider,
        apiKey,
        model,
        capability: 'creative',
        systemPrompt,
        userPrompt,
        schema: CategorizeMindMapOutputSchema,
    });
}
