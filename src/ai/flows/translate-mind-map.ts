
'use server';

import { z } from 'zod';
import { MindMapSchema } from '@/ai/mind-map-schema';
import { generateContent, AIProvider } from '@/ai/client-dispatcher';
import { SYSTEM_GUARANTEES } from '@/ai/prompt-helpers';
import type { MindMapData } from '@/types/mind-map';

export interface TranslateMindMapInput {
  mindMapData: MindMapData | z.infer<typeof MindMapSchema>;
  targetLang: string;
}
export type TranslateMindMapOutput = z.infer<typeof MindMapSchema>;

export async function translateMindMap(
  input: TranslateMindMapInput & { apiKey?: string; provider?: AIProvider; model?: string; strict?: boolean }
): Promise<TranslateMindMapOutput> {
  const { provider, apiKey, model, mindMapData, targetLang, strict } = input;

  const systemPrompt = `${SYSTEM_GUARANTEES}

You are an expert translator for structured JSON mind map data.

TARGET LANGUAGE: ${targetLang}

TRANSLATION RULES:
- Translate ONLY: "topic", "name", "description", "shortTitle", "thought", "insight" fields.
- DO NOT translate: "icon", "mode", "id", "tags", "timestamp", or any key names.
- Preserve structure STRICTLY — do NOT reorder, add, or remove any nodes.
- Maintain the exact same JSON hierarchy and array order.

INPUT:
${JSON.stringify(mindMapData, null, 2)}

Return ONLY the translated JSON object with identical structure.`;

  const userPrompt = `Translate the JSON to ${targetLang}.`;

  return await generateContent({ provider, apiKey, model, systemPrompt, userPrompt, schema: MindMapSchema, strict });
}
