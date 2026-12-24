'use server';

import { AIProvider } from '@/ai/client-dispatcher';
import {
  chatWithAssistant,
  ChatWithAssistantInput,
  ChatWithAssistantOutput,
} from '@/ai/flows/chat-with-assistant';
import { summarizeChat } from '@/ai/flows/summarize-chat';
import type {
  SummarizeChatInput,
  SummarizeChatOutput,
} from '@/ai/schemas/summarize-chat-schema';
import { translateMindMap, TranslateMindMapInput } from '@/ai/flows/translate-mind-map';
import { summarizeTopic } from '@/ai/flows/summarize-topic';
import { generateTopicFAQs } from '@/ai/flows/generate-topic-faqs';
import { MindMapData, SingleMindMapData } from '@/types/mind-map';
import { resolveApiKey, type AIActionOptions } from '@/server/ai/resolve-api-key';
import { apiCache, mapToMindMapData, toSafeActionError } from './core';
import { generateMindMapAction } from './generation';

const CREATE_MAP_PATTERN = /^(?:create\s+map|generate\s+map|build\s+map|make\s+map|new\s+map|start\s+map)\s*:\s*(.+)/i;

export async function chatAction(
  input: ChatWithAssistantInput,
  options: AIActionOptions = {}
): Promise<{ response: ChatWithAssistantOutput | null; error: string | null; mindMapData?: MindMapData | null }> {
  try {
    const effectiveApiKey = await resolveApiKey(options);

    const mapMatch = input.question.match(CREATE_MAP_PATTERN);
    if (mapMatch) {
      const topic = mapMatch[1].trim();
      const depth = (input as any).depth || 'medium';
      const persona = input.persona || 'Teacher';
      
      const result = await generateMindMapAction({
        topic,
        depth,
        persona,
        useSearch: true,
      }, options);
      
      if (result.error || !result.data) {
        return { 
          response: { answer: `❌ Failed to create mind map: ${result.error || 'Unknown error'}` }, 
          error: null,
          mindMapData: null 
        };
      }
      
      const subTopicCount = result.data.mode === 'single' ? (result.data as SingleMindMapData).subTopics?.length || 0 : (result.data as any).compareData?.unityNexus?.length || 0;
      const answerText = `🗺️ **Mind Map Created: "${topic}"**\n\nYour mind map has been generated with ${subTopicCount} main topics. Click to view the full interactive map.`;
      
      return { 
        response: { answer: answerText }, 
        error: null,
        mindMapData: result.data 
      };
    }

    // Inject PDF context if requested
    let pdfContext = input.pdfContext;
    if (input.usePdfContext && !pdfContext && (input.sessionId || input.topic)) {
      const { getPdfContext } = await import('@/lib/pdf-context-store');

      // P0 SECURITY: Ensure memory retrieval is scoped by the caller's verified userId
      const currentUserId = options.userId;
      const contextKey = input.sessionId || (currentUserId ? `topic:${input.topic}` : null);
      if (contextKey) {
        pdfContext = getPdfContext(contextKey, currentUserId) || undefined;
      }

      if (!pdfContext && input.sessionId && !input.sessionId.startsWith('session-')) {
        try {
          const { getMindMapAdmin } = await import('@/lib/supabase-server');
          const mapData = await getMindMapAdmin(input.sessionId);
          
          if (mapData && mapData.pdfContext && currentUserId && mapData.user_id === currentUserId) {
            console.log(`🧠 chatAction: Verified ownership and retrieved PDF context for doc ${input.sessionId}`);
            pdfContext = mapData.pdfContext;

            // Also store it back in memory for next time scoped to this user
            const { setPdfContext } = await import('@/lib/pdf-context-store');
            setPdfContext(input.sessionId, pdfContext as any, currentUserId);
          } else if (mapData && mapData.user_id !== currentUserId) {
            console.warn(`🔒 [IDOR Prevention] Unauthorized PDF context access attempt for map ${input.sessionId}`);
          }
        } catch (err) {
          console.warn('⚠️ Failed to fetch PDF context from supabase:', err);
        }
      }
    }

    const result = await chatWithAssistant({
      ...input,
      ...options,
      pdfContext,
      apiKey: effectiveApiKey
    });
    return { 
      response: { 
        answer: result.answer,
        reasoning: result.reasoning,
        thoughtChain: result.thoughtChain 
      }, 
      error: null 
    };
  } catch (error) {
    console.error(error);
    const errorMessage =
      error instanceof Error ? error.message : 'An unknown error occurred.';
    return {
      response: null,
      error: `Failed to get chat response. ${errorMessage}`,
    };
  }
}

export async function summarizeChatAction(
  input: SummarizeChatInput,
  options: { apiKey?: string; provider?: AIProvider } = {}
): Promise<{ summary: SummarizeChatOutput | null; error: string | null }> {
  try {
    const effectiveApiKey = await resolveApiKey(options);
    const result = await summarizeChat({ ...input, ...options, apiKey: effectiveApiKey });
    return { summary: result, error: null };
  } catch (error) {
    console.error(error);
    const errorMessage =
      error instanceof Error ? error.message : 'An unknown error occurred.';
    return {
      summary: null,
      error: `Failed to summarize chat. ${errorMessage}`,
    };
  }
}

export async function translateMindMapAction(
  input: TranslateMindMapInput,
  options: AIActionOptions = {}
): Promise<{ translation: MindMapData | null; error: string | null }> {
  try {
    const effectiveApiKey = await resolveApiKey(options);
    const result = await translateMindMap({ ...input, ...options, apiKey: effectiveApiKey });
    if (!result) return { translation: null, error: 'AI failed to get translation.' };
    const sanitized = await mapToMindMapData(result);
    return { translation: sanitized, error: null };
  } catch (error) {
    console.error(error);
    const errorMessage =
      error instanceof Error ? error.message : 'An unknown error occurred.';
    return {
      translation: null,
      error: `Failed to translate mind map. ${errorMessage}`,
    };
  }
}

export async function summarizeTopicAction(
  input: { mindMapData: MindMapData },
  options: AIActionOptions = {}
): Promise<{ summary: string | null; error: string | null }> {
  try {
    // P0 SECURITY: authenticate before any work (incl. cache reads).
    const [{ requireAuth }, crypto] = await Promise.all([
      import('@/lib/require-auth'),
      import('crypto'),
    ]);
    const [userId, effectiveApiKey] = await Promise.all([
      requireAuth(),
      resolveApiKey(options),
    ]);

    const mapHash = crypto
      .createHash('sha256')
      .update(JSON.stringify(input.mindMapData))
      .digest('hex');
    const lang = options.targetLanguage || 'default';
    const cacheKey = `summary_${userId}_${lang}_${mapHash}`;

    const cached = apiCache.get(cacheKey) as { summary: string } | undefined;
    if (cached) {
      return { summary: cached.summary, error: null };
    }

    const result = await summarizeTopic({ ...input, ...options, apiKey: effectiveApiKey, apiKeys: options.apiKeys, baseUrls: options.baseUrls });

    if (result && result.summary) {
      apiCache.set(cacheKey, { summary: result.summary });
    }

    return { summary: result.summary, error: null };
  } catch (error) {
    console.error('Error in summarizeTopicAction:', error);
    return {
      summary: null,
      error: toSafeActionError(error, 'Failed to generate summary.'),
    };
  }
}

export async function generateTopicFAQsAction(
  input: { topic: string; summary?: string },
  options: AIActionOptions = {}
): Promise<{ data: Array<{ question: string; answer: string }> | null; error: string | null }> {
  try {
    const effectiveApiKey = await resolveApiKey(options);
    const result = await generateTopicFAQs({ ...input, ...options, apiKey: effectiveApiKey });
    return { data: result.faqs, error: null };
  } catch (error: any) {
    console.error('Error in generateTopicFAQsAction:', error?.message);
    return { data: null, error: toSafeActionError(error, 'Failed to generate topic FAQs.') };
  }
}