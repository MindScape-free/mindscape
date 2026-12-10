
'use server';

import { generateContent, AIProvider } from '@/ai/client-dispatcher';

export interface EnhanceImagePromptInput {
    prompt: string;
    style?: string;
    composition?: string;
    mood?: string;
    colorPalette?: string;
    lighting?: string;
}

export interface EnhanceImagePromptOutput {
    enhancedPrompt: string;
}

const STYLE_MAP: Record<string, string> = {
    'cinematic':    'movie-like lighting, dramatic shadows, anamorphic lens flares, high-budget film aesthetic',
    '3d-render':    'Unreal Engine 5, Octane render, ray-tracing, intricate PBR materials',
    'anime':        'Studio Ghibli aesthetic, vibrant cel-shading, emotional atmospheric lighting',
    'minimalist':   'clean lines, negative space, soft neutral colors, high-end design magazine aesthetic',
    'cyberpunk':    'neon noir lighting, rainy streets, holographic interfaces, pink/blue color palette',
    'watercolor':   'soft bleeding edges, textured paper, vibrant washes, organic color blending',
    'pencil':       'fine graphite lines, cross-hatching, realistic shading, hand-drawn sketch on paper',
    'polaroid':     'vintage film grain, washed-out colors, soft focus, nostalgic 90s polaroid look',
    'pop-art':      'bold halftone patterns, vibrant saturated colors, thick black outlines, Warhol-inspired',
    'oil-painting': 'rich impasto textures, visible brushstrokes, classic canvas, masterwork aesthetic',
    'pixel-art':    'sharp 16-bit sprites, limited color palette, clean grid alignment, retro gaming',
};

export async function enhanceImagePrompt(
    input: EnhanceImagePromptInput & { apiKey?: string; provider?: AIProvider; strict?: boolean; model?: string }
): Promise<EnhanceImagePromptOutput> {
    const systemPrompt = `Rewrite the input as a concise image-generation prompt. Preserve the exact subject and any visual format or style the user explicitly requested.
For an unspecified format, describe one recognizable scene with one focal subject, appropriate surroundings, and one or two concrete details that distinguish it from related topics.
For abstract topics, show a real situation that demonstrates the particular idea. For an explicit diagram request, keep the requested diagram rather than substituting a scene.
Do not add a mind map, infographic, glowing network, technology motif, brand, watermark, or text overlay unless the requested format calls for that visual structure; never add branding or watermarks.
Avoid generic quality keywords, forced lighting, and decorative props unrelated to the topic.
Return only the rewritten prompt in at most 65 words.`;

    const styleCtx = input.style && input.style !== 'none' ? `\nStyle: ${STYLE_MAP[input.style] || input.style}` : '';
    const compCtx = input.composition && input.composition !== 'none' ? `\nComposition: ${input.composition} camera angle` : '';
    const moodCtx = input.mood && input.mood !== 'none' ? `\nMood: ${input.mood} atmosphere` : '';
    const colorCtx = input.colorPalette && input.colorPalette !== 'none' ? `\nColor: ${input.colorPalette} palette` : '';
    const lightCtx = input.lighting && input.lighting !== 'none' ? `\nLighting: ${input.lighting}` : '';

    const userPrompt = `Concept: "${input.prompt}"${styleCtx}${compCtx}${moodCtx}${colorCtx}${lightCtx}\n\nCreate a professional-grade prompt.`;

    const ENHANCE_PROMPT_TIMEOUT_MS = 10_000;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
        const generationPromise = generateContent({
            provider: input.provider,
            apiKey: input.apiKey,
            model: input.model,
            capability: 'fast',
            taskType: 'enhance-image-prompt',
            systemPrompt,
            userPrompt,
        });
        const timeoutPromise = new Promise<never>((_, reject) => {
            timeoutId = setTimeout(
                () => reject(new Error(`enhanceImagePrompt timed out after ${ENHANCE_PROMPT_TIMEOUT_MS}ms`)),
                ENHANCE_PROMPT_TIMEOUT_MS
            );
        });
        const result = await Promise.race([generationPromise, timeoutPromise]);
        const enhanced = typeof result === 'string' ? result : (result.enhancedPrompt || result.prompt || JSON.stringify(result));
        return { enhancedPrompt: enhanced };
    } catch (e) {
        console.error('❌ Prompt enhancement failed, using original:', e);
        return { enhancedPrompt: input.prompt };
    } finally {
        if (timeoutId !== undefined) clearTimeout(timeoutId);
    }
}
