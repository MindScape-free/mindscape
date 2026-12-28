
import { getVideoId } from '@/utils/youtube/extract-id';
import { fetchTranscriptParts, normalizeTranscript, getVideoMetadata, TranscriptPart } from '@/utils/youtube/transcript';
import { getMapGenerationSignal, reportMapGenerationStage } from '@/lib/map-generation-progress-server';
import { generateContent } from '@/ai/client-dispatcher';
import { tryStreamMindMapJson } from '@/ai/flows/stream-mind-map';
import { AIGeneratedMindMapSchema } from '@/ai/mind-map-schema';
import { MindMapData } from '@/types/mind-map';
import { buildPersonaInstruction, NODE_DESCRIPTION_RULE, SYSTEM_GUARANTEES as BASE_SYSTEM_GUARANTEES } from '@/ai/prompt-helpers';

export interface GenerateYouTubeMindMapInput {
  url: string;
  targetLang?: string;
  persona?: string;
  depth?: 'low' | 'medium' | 'deep';
  sessionId?: string;
  context?: string;
}

export interface GenerateYouTubeMindMapOutput {
  data: MindMapData | null;
  error: string | null;
}

const SYSTEM_GUARANTEES = `${BASE_SYSTEM_GUARANTEES}

GLOBAL RULES:
- ${NODE_DESCRIPTION_RULE}
- Avoid vague words (important, various, many)
- Prefer concrete, specific terms
- Optional fields (thought, insight, tags, timestamp): omit if not adding value — never fabricate`;

export async function generateYouTubeMindMap(
  input: GenerateYouTubeMindMapInput,
  options: { provider?: string; apiKey?: string; model?: string; userId?: string; apiKeys?: Record<string, string>; baseUrls?: Record<string, string> }
): Promise<GenerateYouTubeMindMapOutput> {
  const { url, targetLang = 'en', persona = 'Teacher', depth = 'medium' } = input;

  try {
    const videoId = getVideoId(url);
    if (!videoId) return { data: null, error: 'Invalid YouTube URL' };

    let transcriptParts: TranscriptPart[] = [];
    let metadata = await getVideoMetadata(videoId).catch(() => null);
    getMapGenerationSignal()?.throwIfAborted();

    try {
      reportMapGenerationStage('transcript');
      transcriptParts = await fetchTranscriptParts(videoId);
    } catch (tErr) {
      console.warn(`⚠️ YouTube transcript fetch failed for ${videoId}, using metadata fallback.`);
    }

    getMapGenerationSignal()?.throwIfAborted();
    const fullTranscript = normalizeTranscript(transcriptParts, 120);
    const truncatedTranscript = fullTranscript.length > 25000
      ? fullTranscript.substring(0, 25000) + '\n\n[transcript truncated]'
      : fullTranscript;

    const densityMap: Record<string, string> = {
      low:    `subTopics: 4 | categories: 2 | subCategories: 2–3`,
      medium: `subTopics: 4–5 | categories: 3 | subCategories: 3–4`,
      deep:   `subTopics: 6–7 | categories: 4 | subCategories: 4–5`,
    };
    const density = densityMap[depth] || densityMap.medium;

    const hasTranscript = Boolean(truncatedTranscript.trim());
    const hasMetadata = Boolean(metadata?.title?.trim() || metadata?.description?.trim());
    if (!hasTranscript && !hasMetadata) {
      return {
        data: null,
        error: 'We could not read this video transcript or metadata. Please paste the transcript or notes instead.',
      };
    }

    const videoTitle = metadata?.title || 'YouTube Video';
    const videoCreator = metadata?.author_name || 'YouTube Channel';
    const videoDesc = metadata?.description ? metadata.description.substring(0, 1000) : '';

    const contextSource = `VIDEO CONTENT:
Title: ${videoTitle}
Creator: ${videoCreator}${videoDesc ? `\nDescription: ${videoDesc}` : ''}

CONTENT & TRANSCRIPT:
${hasTranscript ? truncatedTranscript : `Key topics and summary of "${videoTitle}" by ${videoCreator}.${videoDesc ? `\nOverview: ${videoDesc}` : ''}`}`;

    const systemPrompt = `${SYSTEM_GUARANTEES}

You are a professional YouTube Mind Map Generator.

${buildPersonaInstruction(persona)}
LANGUAGE: ${targetLang}
DENSITY: ${density}

TRANSCRIPT RULES:
- Use chapter markers in transcript as primary subTopic names if present.
- Each leaf node (subCategory) MUST have a "description" and optionally a "timestamp" (seconds, integer).

SCHEMA (return ONLY this JSON):
{
  "mode": "single",
  "topic": "Central video topic",
  "shortTitle": "2–4 word title",
  "icon": "lucide-kebab-case",
  "subTopics": [
    {
      "name": "Chapter or Theme Name",
      "icon": "lucide-kebab-case",
      "categories": [
        {
          "name": "Category Name",
          "icon": "lucide-kebab-case",
          "subCategories": [
            {
              "name": "Specific Point",
              "description": "Two short sentences based on the video.",
              "icon": "lucide-kebab-case",
              "timestamp": 0
            }
          ]
        }
      ]
    }
  ]
}

VALIDATION:
1. Root uses "topic" (not "centralTopic")
2. Every object has "icon"
3. Every subTopic has "categories"
4. Every category has "subCategories"
5. subCategories have "description"
6. timestamps are integers (seconds)`;

    const userPrompt = input.context
      ? `Generate a comprehensive mind map for this YouTube video:\n\n${contextSource}\n\nAdditional instructions/focus from the user: "${input.context}"`
      : `Generate a comprehensive mind map for this YouTube video:\n\n${contextSource}`;

    reportMapGenerationStage('drafting');
    const capability = depth === 'deep' ? 'reasoning' : (depth === 'medium' ? 'creative' : 'fast');
    const maxTokens = depth === 'deep' ? 12_000 : depth === 'medium' ? 8_000 : 4_500;
    const streamed = await tryStreamMindMapJson({
      systemPrompt,
      userPrompt,
      schema: AIGeneratedMindMapSchema,
      strict: true,
      maxTokens,
      provider: options.provider as any,
      apiKey: options.apiKey,
      apiKeys: options.apiKeys,
      baseUrls: options.baseUrls,
      model: options.model || undefined,
      capability,
      taskType: 'generate-mind-map-from-youtube',
    });
    const result = streamed || await generateContent({
      provider: options.provider as any,
      apiKey: options.apiKey,
      apiKeys: options.apiKeys,
      baseUrls: options.baseUrls,
      strict: true,
      systemPrompt,
      userPrompt,
      schema: AIGeneratedMindMapSchema,
      taskType: 'generate-mind-map-from-youtube',
      options: { model: options.model || undefined, capability },
    });

    if (!result) return { data: null, error: 'AI returned empty result.' };

    const data = result as MindMapData;
    data.sourceUrl = url;
    data.videoId = videoId;
    data.sourceType = 'youtube';
    data.sourceFileType = 'youtube';
    data.depth = depth;
    data.thumbnailUrl = metadata?.thumbnail_url || (data as any).thumbnailUrl;

    return { data, error: null };
  } catch (error: any) {
    console.error('❌ YouTube MindMap Error:', error);
    if (error.name === 'StructuredOutputError') {
      return { data: null, error: `AI response malformed. Try different depth or persona.` };
    }
    return { data: null, error: error.message || 'Failed to generate mind map from YouTube.' };
  }
}
