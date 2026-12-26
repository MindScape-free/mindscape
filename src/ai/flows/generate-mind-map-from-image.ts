
'use server';

import { getAgentExecution } from '@/server/agents/agent-execution';
import { AIGeneratedMindMapSchema, AIGeneratedMindMap } from '@/ai/mind-map-schema';
import { reportMapGenerationStage } from '@/lib/map-generation-progress-server';
import { generateContent, AIProvider } from '@/ai/client-dispatcher';
import { tryStreamMindMapJson } from '@/ai/flows/stream-mind-map';
import { buildPersonaInstruction, NODE_DESCRIPTION_RULE, SYSTEM_GUARANTEES as BASE_SYSTEM_GUARANTEES } from '@/ai/prompt-helpers';

interface GenerateMindMapFromImageInput {
  imageDataUri: string;
  targetLang?: string;
  persona?: string;
  depth?: 'low' | 'medium' | 'deep' | 'auto';
  apiKey?: string;
  sessionId?: string;
  context?: string;
}
export type GenerateMindMapFromImageOutput = AIGeneratedMindMap;

const SYSTEM_GUARANTEES = `${BASE_SYSTEM_GUARANTEES}

GLOBAL RULES:
- ${NODE_DESCRIPTION_RULE}
- Avoid vague words (important, various, many)
- Prefer concrete, specific terms
- Optional fields (thought, insight, tags): omit if not adding value — never fabricate`;

export async function generateMindMapFromImage(
  input: GenerateMindMapFromImageInput & { apiKey?: string; provider?: AIProvider; model?: string; strict?: boolean; apiKeys?: Record<string, string>; baseUrls?: Record<string, string> }
): Promise<GenerateMindMapFromImageOutput> {
  const { provider, apiKey, model, strict, depth = 'low' } = input;

  const densityMap: Record<string, string> = {
    low:    `subTopics: ≥4 | categories: ≥2 | subCategories: ≥3`,
    medium: `subTopics: ≥6 | categories: ≥4 | subCategories: ≥6`,
    deep:   `subTopics: ≥8 | categories: ≥6 | subCategories: ≥9`,
    auto:   `subTopics: ≥4 | categories: ≥2 | subCategories: ≥3`,
  };
  const density = densityMap[depth] || densityMap.low;

  const systemPrompt = `${SYSTEM_GUARANTEES}

You are an expert image analyst and mind map generator.

${buildPersonaInstruction(input.persona)}
LANGUAGE: ${input.targetLang ? input.targetLang : 'en'}
DENSITY: ${density}

ENTITY EXTRACTION RULES (CRITICAL):
- If image is an ID, invoice, receipt, form, or MARKSHEET → PRIMARY GOAL is exact data extraction.
- TABLES: Transform each row into a Category. Each column value should be a SubCategory. State the value and any visible label or unit; never infer missing context.
- BILINGUAL CONTENT: Extract both Hindi and English text if present.
- Combine field + value always: "Name: Megha" not just "Name".
- Never output a field label without its value if visible.
- PERSPECTIVE/TILT: Mentally flatten tilted documents; read row-by-row even if the image is slanted.
- DO NOT use placeholders like "[REDACTED]", "[PRIVACY]", "XXXX" — always use actual text.
- If OCR confidence is low for a specific cell → skip that cell, but keep the row structure if possible.

SCHEMA (return ONLY this JSON):
{
  "mode": "single",
  "topic": "Main topic from image content",
  "shortTitle": "2–4 word title (no 'Mind Map')",
  "icon": "lucide-kebab-case",
  "subTopics": [
    {
      "name": "Specific Section (e.g., 'Student Details' or 'Marks Table')",
      "icon": "lucide-kebab-case",
      "categories": [
        {
          "name": "Category Name (e.g., 'Subject: Hindi')",
          "icon": "lucide-kebab-case",
          "subCategories": [
            {
              "name": "Detail Name (e.g., 'Theory Marks')",
              "description": "State the visible value, then add its label, unit, or visible context when available.",
              "icon": "lucide-kebab-case",
              "tags": ["tag1"]
            }
          ]
        }
      ]
    }
  ]
}

RULES:
- NEVER truncate — close all { and [ before stopping
- If the image is a table, ENSURE all rows are captured as Categories.
- Return ONLY raw JSON`;

  const userPrompt = input.context
    ? `Analyze this image and generate the mind map JSON. Additional instructions/focus from the user: "${input.context}"`
    : `Analyze this image and generate the mind map JSON.`;

  const matches = input.imageDataUri.match(/^data:(.+);base64,(.+)$/);
  let images: { inlineData: { mimeType: string; data: string } }[] | undefined;
  if (matches) images = [{ inlineData: { mimeType: matches[1], data: matches[2] } }];

  const attempts = getAgentExecution()?.category === 'mindmap' ? 1 : 2;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      reportMapGenerationStage('drafting');
      const streamed = attempt === 1
        ? await tryStreamMindMapJson({
            systemPrompt,
            userPrompt,
            images,
            schema: AIGeneratedMindMapSchema,
            strict: strict ?? true,
            maxTokens: 6_000,
            provider,
            apiKey,
            apiKeys: input.apiKeys,
            baseUrls: input.baseUrls,
            model,
            taskType: 'generate-mind-map-from-image',
          })
        : null;
      if (streamed) return streamed;
      return await generateContent({ apiKeys: input.apiKeys, baseUrls: input.baseUrls,
provider, apiKey, model, systemPrompt, userPrompt, images, schema: AIGeneratedMindMapSchema, strict: strict ?? true, taskType: 'generate-mind-map-from-image' });
    } catch (e: any) {
      console.error(`❌ Image-to-map attempt ${attempt} failed:`, e.message);
      if (attempt === attempts) throw e;
      await new Promise(r => setTimeout(r, 1000));
    }
  }
  throw new Error('Image-to-map generation failed');
}
