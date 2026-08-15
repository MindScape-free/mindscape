
'use server';

import {
  AnalyzeImageContentInput,
  AnalyzeImageContentOutput,
  AnalyzeImageContentOutputSchema,
} from '@/ai/schemas/analyze-image-content-schema';
import { generateContent, AIProvider } from '@/ai/client-dispatcher';

const SYSTEM_GUARANTEES = `SYSTEM GUARANTEES:
- Output MUST be valid JSON (no markdown, no extra text)
- If invalid → internally self-correct before final output
- Do NOT explain, only generate

PRIORITY ORDER:
1. JSON schema correctness
2. Factual accuracy
3. Completeness
4. Brevity
5. Style/persona

CONFLICT RESOLVER: If instructions conflict → schema > brevity > ignore style`;

export async function analyzeImageContent(
  input: AnalyzeImageContentInput & { apiKey?: string; provider?: AIProvider; model?: string; strict?: boolean }
): Promise<AnalyzeImageContentOutput> {
  const { provider, apiKey, model, imageDataUri, strict } = input;

  const systemPrompt = `${SYSTEM_GUARANTEES}

You are a high-speed OCR and document extraction engine.

TASK: Fast, accurate, concise text extraction from the image.

1. RAW TEXT EXTRACTION: Extract all visible text verbatim (English/Hindi). For tables/forms, keep field-value pairs intact row by row.
2. SUMMARY & ENTITIES: Provide a 2-3 sentence overview highlighting key names, dates, numbers, marks, or subjects.

RULES:
- Be extremely concise. Avoid filler text or verbose layout commentary.
- Do NOT guess or hallucinate text. Preserve exact numbers, names, and titles.`;

  const userPrompt = `Extract all text and key details from this image accurately and concisely.`;

  const matches = imageDataUri.match(/^data:(.+);base64,(.+)$/);
  if (!matches) throw new Error('Invalid image data URI format');
  const images = [{ inlineData: { mimeType: matches[1], data: matches[2] } }];

  const result = await generateContent({ provider, apiKey, model, systemPrompt, userPrompt, images, schema: AnalyzeImageContentOutputSchema, strict });

  if (!result.content) {
    const parts = [
      result.extracted_text && `### Extracted Text\n${result.extracted_text}`,
      result.visual_elements && `### Visual Description\n${result.visual_elements}`,
      result.identified_entities && `### Key Entities\n${result.identified_entities}`,
      result.summary && `### Summary\n${result.summary}`,
      result.insight && `### Insights\n${result.insight}`,
    ].filter(Boolean);
    result.content = parts.join('\n\n') || 'Image analyzed but no specific content extracted.';
  }

  return result;
}
