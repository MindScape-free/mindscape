'use server';

import { NODE_DESCRIPTION_RULE } from '@/ai/prompt-helpers';

import crypto from 'crypto';
import { AIProvider } from '@/ai/client-dispatcher';
import {
  explainMindMapNode,
  ExplainMindMapNodeInput,
  ExplainMindMapNodeOutput,
} from '@/ai/flows/explain-mind-map-node';
import { explainWithExample, ExplainWithExampleInput, ExplainWithExampleOutput } from '@/ai/flows/explain-with-example';
import { generateRelatedQuestions } from '@/ai/flows/generate-related-questions';
import type { RelatedQuestionsInput } from '@/ai/flows/generate-related-questions';
import { RelatedQuestionsOutput } from '@/ai/schemas/related-questions-schema';
import { generateQuizFlow, GenerateQuizInput } from '@/ai/flows/generate-quiz';
import { Quiz } from '@/ai/schemas/quiz-schema';
import { SubCategory } from '@/types/mind-map';
import { resolveApiKey, type AIActionOptions } from '@/server/ai/resolve-api-key';
import { apiCache, toSafeActionError } from './core';
import {
  enhanceImagePrompt,
  ideateImageConcepts,
  EnhanceImagePromptInput,
  EnhanceImagePromptOutput,
  IdeateImageConceptsInput,
  IdeateImageConceptsOutput,
} from '@/ai/flows/enhance-image-prompt';
import { getImageAgentConfig } from '@/server/images/image-agent-settings';

export async function explainNodeAction(
  input: ExplainMindMapNodeInput & { usePdfContext?: boolean; pdfContext?: string },
  options: AIActionOptions = {}
): Promise<{ explanation: ExplainMindMapNodeOutput | null; error: string | null }> {
  try {
    // P0 SECURITY: authenticate before any work (incl. cache reads) so
    // anonymous callers cannot consume server resources or leak cached data.
    const effectiveApiKey = await resolveApiKey(options);

    const cacheKey = `explain_${input.usePdfContext ? (options.userId || 'anon') : 'global'}_${input.subCategoryName}_${input.mainTopic}_${input.explanationMode}_${input.usePdfContext ? 'aware' : 'simple'}`;
    const cached = apiCache.get(cacheKey) as ExplainMindMapNodeOutput | undefined;
    if (cached) {
      console.log(`⚡ Returning cached ${input.explanationMode} explanation for: ${input.subCategoryName}`);
      return { explanation: cached, error: null };
    }

    let pdfContext = input.pdfContext;
    if (input.usePdfContext && !pdfContext && input.mainTopic && options.userId) {
      const { getPdfContext } = await import('@/lib/pdf-context-store');
      const ctx = getPdfContext(`topic:${input.mainTopic}`, options.userId) || getPdfContext(input.mainTopic, options.userId);
      pdfContext = ctx ? JSON.stringify(ctx) : undefined;
    }

    const result = await explainMindMapNode({ ...input, ...options, apiKey: effectiveApiKey, pdfContext });

    if (result) {
      apiCache.set(cacheKey, result);
    }

    return { explanation: result, error: null };
  } catch (error) {
    console.error(error);
    return {
      explanation: null,
      error: toSafeActionError(error, 'Failed to get explanation.'),
    };
  }
}

export async function explainWithExampleAction(
  input: ExplainWithExampleInput & { usePdfContext?: boolean; pdfContext?: string },
  options: AIActionOptions = {}
): Promise<{ example: ExplainWithExampleOutput | null; error: string | null }> {
  try {
    // P0 SECURITY: authenticate before any work (incl. cache reads).
    const effectiveApiKey = await resolveApiKey(options);

    const cacheKey = `example_${input.usePdfContext ? (options.userId || 'anon') : 'global'}_${input.topicName}_${input.mainTopic}_${input.explanationMode}_${input.usePdfContext ? 'aware' : 'simple'}`;
    const cached = apiCache.get(cacheKey) as ExplainWithExampleOutput | undefined;
    if (cached) {
      console.log(`⚡ Returning cached ${input.explanationMode} example for: ${input.topicName}`);
      return { example: cached, error: null };
    }

    let pdfContext = input.pdfContext;
    if (input.usePdfContext && !pdfContext && input.mainTopic && options.userId) {
      const { getPdfContext } = await import('@/lib/pdf-context-store');
      const uid = options.userId;
      const ctx = getPdfContext(`topic:${input.mainTopic}`, uid) || getPdfContext(input.mainTopic, uid);
      pdfContext = ctx ? JSON.stringify(ctx) : undefined;
    }

    const result = await explainWithExample({ ...input, ...options, apiKey: effectiveApiKey, pdfContext });

    if (result) {
      apiCache.set(cacheKey, result);
    }

    return { example: result, error: null };
  } catch (error) {
    console.error('Error in explainWithExampleAction:', error);
    return {
      example: null,
      error: toSafeActionError(error, 'Failed to get example.'),
    };
  }
}

export async function generateRelatedQuestionsAction(
  input: RelatedQuestionsInput & { usePdfContext?: boolean; pdfContext?: string },
  options: AIActionOptions = {}
): Promise<{ data: RelatedQuestionsOutput | null; error: string | null }> {
  try {
    const effectiveApiKey = await resolveApiKey(options);

    let pdfContext = input.pdfContext;
    if (input.usePdfContext && !pdfContext && input.topic && options.userId) {
      const { getPdfContext } = await import('@/lib/pdf-context-store');
      const ctx = getPdfContext(`topic:${input.topic}`, options.userId) || getPdfContext(input.topic, options.userId);
      pdfContext = ctx ? JSON.stringify(ctx) : undefined;
    }

    const result = await generateRelatedQuestions({ ...input, ...options, apiKey: effectiveApiKey, pdfContext });
    return { data: result, error: null };
  } catch (error) {
    console.error('Error in generateRelatedQuestionsAction:', error);
    return {
      data: null,
      error: toSafeActionError(error, 'Failed to generate related questions.'),
    };
  }
}

export async function generateQuizAction(
  input: GenerateQuizInput & { usePdfContext?: boolean; pdfContext?: string },
  options: { apiKey?: string; provider?: AIProvider } = {}
): Promise<{ data: Quiz | null; error: string | null }> {
  try {
    const effectiveApiKey = await resolveApiKey(options);

    let pdfContext = input.pdfContext;
    if (input.usePdfContext && !pdfContext && input.topic && (options as AIActionOptions).userId) {
      const { getPdfContext } = await import('@/lib/pdf-context-store');
      const uid = (options as AIActionOptions).userId;
      const ctx = getPdfContext(`topic:${input.topic}`, uid) || getPdfContext(input.topic, uid);
      pdfContext = ctx ? JSON.stringify(ctx) : undefined;
    }

    const result = await generateQuizFlow({ ...input, ...options, apiKey: effectiveApiKey, pdfContext });
    return { data: result, error: null };
  } catch (error) {
    console.error('Error in generateQuizAction:', error);
    return {
      data: null,
      error: toSafeActionError(error, 'Failed to generate quiz.'),
    };
  }
}

export async function generateQuizDepthNodesAction(
  input: {
    mainTopic: string;
    sectionName: string;
    existingNodes: string[];
    quizScore: number;
    persona?: string;
  },
  options: AIActionOptions = {}
): Promise<{ data: SubCategory[] | null; error: string | null }> {
  try {
    const effectiveApiKey = await resolveApiKey(options);
    const existingList = input.existingNodes.slice(0, 20).join(', ');

    const { generateContent } = await import('@/ai/client-dispatcher');
    const { z } = await import('zod');

    const NodeArraySchema = z.array(z.object({
      name: z.string().min(1),
      description: z.string().min(1),
      icon: z.string().optional(),
    })).min(1).max(5);

    const systemPrompt = `Output ONLY a valid JSON array of objects. No markdown, no explanation.`;
    const userPrompt = `You are expanding an existing mind map section.
Topic: "${input.mainTopic}"
Section: "${input.sectionName}"
User quiz score on this section: ${input.quizScore}%
Existing nodes (DO NOT duplicate any of these): ${existingList || 'none'}

Generate 3-5 NEW sub-categories that:
- Do NOT duplicate any existing node name
- Focus on concepts a user scoring ${input.quizScore}% likely misunderstood or needs reinforcement on
- Are concrete, specific, and actionable
- ${NODE_DESCRIPTION_RULE}

Return ONLY a JSON array:
[{"name":"Specific Concept","description":"Two short sentences: the key idea and a concrete detail.","icon":"lucide-kebab-case"}]`;

    const result = await generateContent({
      provider: options.provider as any,
      apiKey: effectiveApiKey,
      systemPrompt,
      userPrompt,
      schema: NodeArraySchema,
      options: { capability: 'fast' },
    });

    const nodes: SubCategory[] = (Array.isArray(result) ? result : []).map((n: any) => ({
      name: (n.name || '').trim().replace(/[:.!?]$/, ''),
      description: n.description || '',
      icon: n.icon || 'lightbulb',
      tags: [],
      id: crypto.randomUUID(),
      isExpanded: false,
      source: 'quiz' as const,
      quizScore: input.quizScore,
    })).filter((n: SubCategory) => n.name.length > 0);

    return { data: nodes, error: null };
  } catch (error) {
    console.error('Error in generateQuizDepthNodesAction:', error);
    return { data: null, error: toSafeActionError(error, 'Failed to generate quiz depth nodes.') };
  }
}

export async function enrichNodeAction(
  input: { nodeName: string; nodeDescription: string; mainTopic: string },
  options: AIActionOptions = {}
): Promise<{ data: any | null; error: string | null }> {
  try {
    const effectiveApiKey = await resolveApiKey(options);

    const cacheKey = `enrich_${input.nodeName}_${input.mainTopic}`;
    const cached = apiCache.get(cacheKey);
    if (cached) {
      console.log(`⚡ Returning cached enrichment for: ${input.nodeName}`);
      return { data: cached, error: null };
    }

    const { enrichNodeExplanation } = await import('@/ai/flows/enrich-node-explanation');
    const result = await enrichNodeExplanation({
      ...input,
      apiKey: effectiveApiKey,
      provider: options.provider,
    });

    // Cache for 2 hours
    apiCache.set(cacheKey, result, 2 * 60 * 60 * 1000);

    return { data: result, error: null };
  } catch (error) {
    console.error('Error in enrichNodeAction:', error);
    return {
      data: null,
      error: toSafeActionError(error, 'Failed to enrich node.'),
    };
  }
}

export async function enhanceImagePromptAction(
  input: EnhanceImagePromptInput,
  options: AIActionOptions = {}
): Promise<{
  enhancedPrompt: EnhanceImagePromptOutput | null;
  error: string | null;
}> {
  try {
    const [effectiveApiKey, { config }] = await Promise.all([
      resolveApiKey(options),
      getImageAgentConfig(),
    ]);
    const matchedStyle = config.styles.find(s => s.value === input.style);
    const result = await enhanceImagePrompt({
      ...input,
      ...options,
      styleHint: input.styleHint ?? matchedStyle?.promptHint,
      customInstruction: input.customInstruction ?? config.customInstruction,
      maxPromptWords: input.maxPromptWords ?? config.maxPromptWords,
      enableAutoStyleSuggestion: input.enableAutoStyleSuggestion ?? config.enableAutoStyleSuggestion,
      apiKey: effectiveApiKey,
    });
    return { enhancedPrompt: result, error: null };
  } catch (error) {
    console.error('Error in enhanceImagePromptAction:', error);
    return {
      enhancedPrompt: null,
      error: toSafeActionError(error, 'Failed to enhance prompt.'),
    };
  }
}

export async function ideateImageConceptsAction(
  input: IdeateImageConceptsInput,
  options: AIActionOptions = {}
): Promise<{
  concepts: IdeateImageConceptsOutput['concepts'];
  error: string | null;
}> {
  try {
    const [effectiveApiKey, { config }] = await Promise.all([
      resolveApiKey(options),
      getImageAgentConfig(),
    ]);
    const result = await ideateImageConcepts({
      ...input,
      ...options,
      ideationInstruction: input.ideationInstruction ?? config.ideationInstruction,
      availableStyles: input.availableStyles ?? config.styles.filter(s => s.value !== 'none').map(s => s.label),
      apiKey: effectiveApiKey,
    });
    return { concepts: result.concepts, error: null };
  } catch (error) {
    console.error('Error in ideateImageConceptsAction:', error);
    return {
      concepts: [],
      error: toSafeActionError(error, 'Failed to suggest visual concepts.'),
    };
  }
}
