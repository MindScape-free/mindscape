
'use server';

import { generateContent, AIProvider } from '@/ai/client-dispatcher';
import type { ImageConceptIdea } from '@/lib/image-agent-config';

export interface EnhanceImagePromptInput {
    prompt: string;
    style?: string;
    styleHint?: string;
    composition?: string;
    mood?: string;
    colorPalette?: string;
    lighting?: string;
    customInstruction?: string;
    maxPromptWords?: number;
    enableAutoStyleSuggestion?: boolean;
}

export interface IdeateImageConceptsInput {
    nodeName: string;
    nodeDescription?: string;
    target?: 'node' | 'thumbnail';
    style?: string;
    ideationInstruction?: string;
    availableStyles?: string[];
}

export interface IdeateImageConceptsOutput {
    concepts: ImageConceptIdea[];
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
    const maxWords = input.maxPromptWords && input.maxPromptWords >= 25 && input.maxPromptWords <= 120
        ? Math.round(input.maxPromptWords)
        : 65;
    const extraGuidance = input.customInstruction?.trim()
        ? `\nAdditional art direction rules: ${input.customInstruction.trim()}`
        : '';
    const autoStyleNote = (!input.style || input.style === 'none') && input.enableAutoStyleSuggestion !== false
        ? '\nSince style is set to Auto, choose the most fitting visual medium and lighting for this specific subject.'
        : '';
    const systemPrompt = `Rewrite the input as a concise image-generation prompt. Preserve the exact subject and any visual format or style the user explicitly requested.
For an unspecified format, describe one recognizable scene with one focal subject, appropriate surroundings, and one or two concrete details that distinguish it from related topics.
For abstract topics, show a real situation that demonstrates the particular idea. For an explicit diagram request, keep the requested diagram rather than substituting a scene.
Do not add a mind map, infographic, glowing network, technology motif, brand, watermark, or text overlay unless the requested format calls for that visual structure; never add branding or watermarks.
Avoid generic quality keywords, forced lighting, and decorative props unrelated to the topic.${extraGuidance}${autoStyleNote}
Return only the rewritten prompt in at most ${maxWords} words.`;

    const styleCtx = input.style && input.style !== 'none'
        ? `\nStyle: ${input.styleHint || STYLE_MAP[input.style] || input.style}`
        : '';
    const compCtx = input.composition && input.composition !== 'none' ? `\nComposition: ${input.composition} camera angle` : '';
    const moodCtx = input.mood && input.mood !== 'none' ? `\nMood: ${input.mood} atmosphere` : '';
    const colorCtx = input.colorPalette && input.colorPalette !== 'none' ? `\nColor: ${input.colorPalette} palette` : '';
    const lightCtx = input.lighting && input.lighting !== 'none' ? `\nLighting: ${input.lighting}` : '';

    const userPrompt = `Concept: "${input.prompt}"${styleCtx}${compCtx}${moodCtx}${colorCtx}${lightCtx}\n\nCreate a professional-grade prompt.`;

    const ENHANCE_PROMPT_TIMEOUT_MS = 10_000;
    const controller = new AbortController();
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
            timeout: ENHANCE_PROMPT_TIMEOUT_MS,
            signal: controller.signal,
        });
        const timeoutPromise = new Promise<never>((_, reject) => {
            timeoutId = setTimeout(
                () => {
                    controller.abort();
                    reject(new Error(`enhanceImagePrompt timed out after ${ENHANCE_PROMPT_TIMEOUT_MS}ms`));
                },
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

function buildFallbackConcepts(input: IdeateImageConceptsInput): ImageConceptIdea[] {
    const topic = input.nodeName.trim() || 'the topic';
    const desc = input.nodeDescription?.trim();
    const detail = desc ? ` incorporating ${desc.slice(0, 120)}` : '';
    const styleSuffix = input.style && input.style !== 'none' ? `, ${input.style}` : '';
    return [
        {
            title: 'Focused Scene',
            approach: 'Literal Scene',
            prompt: `A clear, real-world scene illustrating ${topic}${detail}, single focal subject, natural framing, no text or watermarks${styleSuffix}.`,
        },
        {
            title: 'Visual Metaphor',
            approach: 'Visual Metaphor',
            prompt: `A memorable visual metaphor representing ${topic}${detail}, clean composition with balanced negative space, no lettering or logos${styleSuffix}.`,
        },
        {
            title: 'Clean Illustration',
            approach: 'Clean Diagram',
            prompt: `A crisp editorial visual model of ${topic}${detail}, distinct geometric forms, soft directional lighting, no superimposed words${styleSuffix}.`,
        },
    ];
}

export async function ideateImageConcepts(
    input: IdeateImageConceptsInput & { apiKey?: string; provider?: AIProvider; model?: string }
): Promise<IdeateImageConceptsOutput> {
    const customIdeation = input.ideationInstruction?.trim()
        ? `\nAdditional creative direction: ${input.ideationInstruction.trim()}`
        : '';
    const stylesNote = input.availableStyles?.length
        ? `\nAvailable studio styles: ${input.availableStyles.join(', ')}`
        : '';
    const systemPrompt = `You are a visual art director. Given a topic and context, propose 3 distinct image-generation prompt concepts:
1. "Literal Scene": a grounded, recognizable real-world scene.
2. "Visual Metaphor": an imaginative symbolic representation.
3. "Clean Diagram": a clean visual/editorial illustration without text labels.
Never include logos, watermarks, or text overlays. Each prompt must be 20 to 45 words.${customIdeation}${stylesNote}
Return strict JSON: {"concepts":[{"title":"...","approach":"Literal Scene|Visual Metaphor|Clean Diagram","prompt":"..."}]}`;

    const userPrompt = `Target: ${input.target === 'thumbnail' ? 'Mind map cover thumbnail' : 'Mind map node illustration'}
Topic: ${input.nodeName}
Context: ${input.nodeDescription || 'None'}
Style preference: ${input.style && input.style !== 'none' ? input.style : 'Auto'}`;

    const IDEATE_TIMEOUT_MS = 10_000;
    const controller = new AbortController();
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
        const result = await Promise.race([
            generateContent({
                provider: input.provider,
                apiKey: input.apiKey,
                model: input.model,
                capability: 'fast',
                taskType: 'enhance-image-prompt',
                systemPrompt,
                userPrompt,
                timeout: IDEATE_TIMEOUT_MS,
                signal: controller.signal,
            }),
            new Promise<never>((_, reject) => {
                timeoutId = setTimeout(() => {
                    controller.abort();
                    reject(new Error('ideateImageConcepts timed out'));
                }, IDEATE_TIMEOUT_MS);
            }),
        ]);

        const raw = typeof result === 'string' ? JSON.parse(result) : result;
        const list = Array.isArray(raw?.concepts) ? raw.concepts : [];
        const valid = list
            .filter((item: unknown): item is ImageConceptIdea =>
                Boolean(item && typeof item === 'object' && typeof (item as ImageConceptIdea).prompt === 'string')
            )
            .slice(0, 3)
            .map((item: ImageConceptIdea, idx: number) => ({
                title: String(item.title || `Concept ${idx + 1}`).slice(0, 60),
                approach: (['Literal Scene', 'Visual Metaphor', 'Clean Diagram'].includes(item.approach)
                    ? item.approach
                    : (['Literal Scene', 'Visual Metaphor', 'Clean Diagram'][idx] as ImageConceptIdea['approach'])),
                prompt: String(item.prompt).trim().slice(0, 400),
            }));
        return { concepts: valid.length > 0 ? valid : buildFallbackConcepts(input) };
    } catch {
        return { concepts: buildFallbackConcepts(input) };
    } finally {
        if (timeoutId !== undefined) clearTimeout(timeoutId);
    }
}
