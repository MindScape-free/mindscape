
'use server';

import { getAgentExecution } from '@/server/agents/agent-execution';
import { cleanPDFText } from '@/lib/text-cleaner';
import { chunkText } from '@/lib/text-chunker';
import { extractConceptsParallel } from '@/ai/flows/summarize-chunk';
import { deduplicateConcepts, conceptsToPromptContext, ExtractedConcept } from '@/knowledge-engine/concept-extractor';
import { setPdfContext } from '@/lib/pdf-context-store';
import {
    GenerateMindMapFromTextInput,
    GenerateMindMapFromTextOutput,
    GenerateMindMapFromTextOutputSchema,
} from '@/ai/schemas/generate-mind-map-from-text-schema';
import { reportMapGenerationStage } from '@/lib/map-generation-progress-server';
import { generateContent, AIProvider } from '@/ai/client-dispatcher';
import { tryStreamMindMapJson } from '@/ai/flows/stream-mind-map';
import { analyzeDocument } from '@/knowledge-engine';
import { buildPersonaInstruction, NODE_DESCRIPTION_RULE, SYSTEM_GUARANTEES as BASE_SYSTEM_GUARANTEES } from '@/ai/prompt-helpers';

const DIRECT_GENERATION_THRESHOLD = 8000;
const MAX_GENERATION_RETRIES = 2;

const SYSTEM_GUARANTEES = `${BASE_SYSTEM_GUARANTEES}

GLOBAL RULES:
- ${NODE_DESCRIPTION_RULE}
- Avoid vague words (important, various, many)
- Prefer concrete, specific terms
- "thought": 1–2 sentence structural reasoning only
- Optional fields (thought, insight, tags): omit if not adding value — never fabricate`;

export async function generateMindMapFromPdf(
    input: GenerateMindMapFromTextInput & { apiKey?: string; provider?: AIProvider; model?: string; strict?: boolean; apiKeys?: Record<string, string>; baseUrls?: Record<string, string> }
): Promise<GenerateMindMapFromTextOutput> {
    const { provider, apiKey, model, context, targetLang, text, persona, strict, depth = 'low' } = input;

    console.log(`📄 PDF Pipeline: Starting. Raw text length: ${text.length} chars`);

    const cleaned = cleanPDFText(text);
    console.log(`📄 PDF Pipeline: Cleaned text length: ${cleaned.length} chars`);

    let contentForGeneration: string;
    let extractedConceptsContext = '';
    let rawConceptsArray: ExtractedConcept[] = [];

    reportMapGenerationStage('document');
    if (cleaned.length <= 2000) {
        // Short 1-page PDFs fit directly in a single generation pass without a separate concept-extraction round trip
        contentForGeneration = cleaned;
    } else if (cleaned.length <= DIRECT_GENERATION_THRESHOLD) {
        const rawConcepts = await extractConceptsParallel([cleaned], 1, apiKey);
        const concepts = deduplicateConcepts(rawConcepts);
        rawConceptsArray = concepts;
        extractedConceptsContext = conceptsToPromptContext(concepts);
        contentForGeneration = cleaned;
    } else {
        const chunks = chunkText(cleaned, 2000, 200);
        const chunkTexts = chunks.map(c => c.text);
        console.log(`📄 PMG Pipeline: ${chunks.length} chunks. Starting parallel concept extraction...`);
        const rawConcepts = await extractConceptsParallel(chunkTexts, 8, apiKey);
        const concepts = deduplicateConcepts(rawConcepts);
        rawConceptsArray = concepts;
        console.log(`📄 PMG Pipeline: ${rawConcepts.length} raw → ${concepts.length} unique concepts.`);
        if (concepts.length === 0) {
            contentForGeneration = cleaned.substring(0, 12000);
        } else {
            extractedConceptsContext = conceptsToPromptContext(concepts);
            contentForGeneration = cleaned.substring(0, 4000);
        }
    }

    const skeeResult = analyzeDocument(cleaned);
    const hasStructure = skeeResult.structuredContext.length > 0;
    if (hasStructure) console.log(`🧠 SKEE Analysis:`, skeeResult.stats);

    const skeeSections = hasStructure ? skeeResult.stats.sectionsCreated : 0;
    const densityMap: Record<string, string> = {
        low:    `subTopics: ≥${Math.max(4, skeeSections)} | categories: 2–3 | subCategories: 2–3`,
        medium: `subTopics: ≥${Math.max(5, skeeSections)} | categories: 3 | subCategories: 3–4`,
        deep:   `subTopics: ≥${Math.max(6, skeeSections)} | categories: 4 | subCategories: 4–5`,
    };
    const density = densityMap[depth] || densityMap.low;

    const isMultiSource = (rawConceptsArray.length > 0 && cleaned.length > DIRECT_GENERATION_THRESHOLD) || (context?.includes('--- SOURCE:'));

    const skeeSection = hasStructure
        ? `DOCUMENT STRUCTURE (use as primary scaffold — do NOT ignore):
${skeeResult.structuredContext}
- Map subTopics to detected sections above.
- Categories/subCategories reflect key concepts and relationships.

LITERAL EXTRACTION RULES:
- If structured document detected → prioritize literal extraction over abstraction.
- Combine field + value always: "Name: Megha" not just "Name".
- Never output a field label without its value if visible.
- DO NOT use placeholders like "[REDACTED]", "[PRIVACY]", "XXXX" — always use actual text.`
        : `LITERAL EXTRACTION RULES:
- Extract actual values (names, IDs, dates, numbers) — no generic placeholders.
- DO NOT use "[REDACTED]", "[PRIVACY]", "XXXX" — always use actual text found.`;

    const systemPrompt = `${SYSTEM_GUARANTEES}

You are a Document Intelligence Expert converting document content into structured mind maps.

${buildPersonaInstruction(persona)}
LANGUAGE: ${targetLang ? targetLang : 'en'}
DENSITY: ${density}
${context ? `USER CONTEXT: "${context}"` : ''}

DOCUMENT TYPE RULES:
- Academic paper → Abstract, Methodology, Key Findings, Future Work
- Technical manual → Specifications, Installation, Troubleshooting, FAQ
- Business report → Executive Summary, Market Analysis, Risks, Recommendations
- Personal doc (Resume/Invoice) → extract literal field-value pairs

${skeeSection}

SCHEMA (return ONLY this JSON):
{
  "mode": "${isMultiSource ? 'multi' : 'single'}",
  "topic": "Main Topic Title",
  "shortTitle": "2–4 word title",
  "icon": "lucide-kebab-case",
  "subTopics": [
    {
      "name": "Section or Concept Name",
      "icon": "lucide-kebab-case",
      "categories": [
        {
          "name": "Category Name",
          "icon": "lucide-kebab-case",
          "subCategories": [
            {
              "name": "Detail Name",
              "description": "Two short sentences grounded in the document.",
              "icon": "lucide-kebab-case"
            }
          ]
        }
      ]
    }
  ]
}

RULES:
- Field names EXACTLY: topic, shortTitle, icon, subTopics, categories, subCategories, name, description
- NEVER truncate — close all { and [ before stopping`;

    const conceptSection = extractedConceptsContext ? `\n\n${extractedConceptsContext}` : '';
    const userPrompt = `DOCUMENT CONTENT:\n---\n${contentForGeneration}\n---${conceptSection}`;

    let lastError: any = null;
    const attempts = getAgentExecution()?.category === 'mindmap' ? 1 : MAX_GENERATION_RETRIES;
    for (let attempt = 0; attempt < attempts; attempt++) {
        try {
            console.log(`📄 PMG Pipeline: Generation attempt ${attempt + 1}/${attempts}...`);
            const capability = depth === 'deep' ? 'reasoning' : (depth === 'medium' ? 'creative' : 'fast');
            reportMapGenerationStage('drafting');
            const maxTokens = depth === 'deep' ? 12_000 : depth === 'medium' ? 8_000 : 4_500;
            const streamed = attempt === 0
              ? await tryStreamMindMapJson({
                  systemPrompt,
                  userPrompt,
                  schema: GenerateMindMapFromTextOutputSchema,
                  strict: strict ?? true,
                  maxTokens,
                  provider,
                  apiKey,
                  apiKeys: input.apiKeys,
                  baseUrls: input.baseUrls,
                  model,
                  capability,
                  taskType: 'generate-mind-map-from-pdf',
                })
              : null;
            const result = streamed || await generateContent({ apiKeys: input.apiKeys, baseUrls: input.baseUrls,
provider, apiKey, model, systemPrompt, userPrompt,
                schema: GenerateMindMapFromTextOutputSchema,
                strict: strict ?? true,
                taskType: 'generate-mind-map-from-pdf',
                options: { capability },
            });

            let finalResult = result;
            if (result && !result.topic && !result.subTopics) {
                for (const key of ['mindMap', 'mindmap', 'data', 'result', 'output']) {
                    if (result[key]?.topic || result[key]?.subTopics) {
                        finalResult = result[key];
                        break;
                    }
                }
            }

            if (finalResult && (finalResult.subTopics?.length > 0 || finalResult.topic)) {
                console.log(`✅ PMG: Generated on attempt ${attempt + 1}. topic="${finalResult.topic}", subTopics=${finalResult.subTopics?.length ?? 0}`);
                const contextKey = input.sessionId || finalResult.topic || 'default';
                setPdfContext(contextKey, { summary: contentForGeneration, concepts: rawConceptsArray, timestamp: Date.now() });
                return { ...finalResult, pdfContext: { summary: contentForGeneration, concepts: rawConceptsArray, timestamp: Date.now() } };
            }

            lastError = new Error('Generation returned empty structure');
        } catch (err: any) {
            console.warn(`⚠️ PMG attempt ${attempt + 1} failed:`, err.message);
            lastError = err;
        }
        if (attempt < attempts - 1) await new Promise(r => setTimeout(r, 1500));
    }

    throw lastError || new Error('PDF mind map generation failed after all retries.');
}
