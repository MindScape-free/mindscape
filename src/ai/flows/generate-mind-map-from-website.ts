
'use server';

import {
  GenerateMindMapFromWebsiteInput,
  GenerateMindMapFromWebsiteOutput,
  GenerateMindMapFromWebsiteOutputSchema,
} from '@/ai/schemas/generate-mind-map-from-website-schema';
import { generateContent, AIProvider } from '@/ai/client-dispatcher';
import { buildPersonaInstruction, SYSTEM_GUARANTEES as BASE_SYSTEM_GUARANTEES } from '@/ai/prompt-helpers';

const SYSTEM_GUARANTEES = `${BASE_SYSTEM_GUARANTEES}

GLOBAL RULES:
- Descriptions: exactly 1 sentence, ≤20 words
- Avoid vague words (important, various, many)
- Prefer concrete, specific terms
- Optional fields (thought, insight, tags): omit if not adding value — never fabricate`;

export async function generateMindMapFromWebsite(
  input: GenerateMindMapFromWebsiteInput & { apiKey?: string; provider?: AIProvider; model?: string; strict?: boolean; apiKeys?: Record<string, string>; baseUrls?: Record<string, string> }
): Promise<GenerateMindMapFromWebsiteOutput> {
  const { provider, apiKey, model, context, targetLang, content, persona, strict, depth = 'low' } = input;

  const densityMap: Record<string, string> = {
    low:    `subTopics: 4 | categories per subTopic: 2–3 | subCategories per category: 3–4`,
    medium: `subTopics: 5 | categories per subTopic: 3–4 | subCategories per category: 4–5`,
    deep:   `subTopics: 6 | categories per subTopic: 4–5 | subCategories per category: 5–6`,
  };
  const density = densityMap[depth] || densityMap.low;

  const structuralGuide = content.textBlocks
    .filter(block => block.type === 'heading')
    .map(block => `${'  '.repeat((block.level || 1) - 1)}- ${block.content}`)
    .join('\n');

  const structureSection = structuralGuide.length > 0
    ? `WEBSITE STRUCTURE (use as scaffold):\n${structuralGuide}\n---`
    : '';

  const systemPrompt = `${SYSTEM_GUARANTEES}

You are an expert at analyzing website content and creating structured mind maps.

${buildPersonaInstruction(persona)}
LANGUAGE: ${targetLang ? targetLang : 'en'}
DENSITY: ${density}
${context ? `USER CONTEXT (prioritize): "${context}"` : ''}

${structureSection}

WEBSITE ANALYSIS RULES:
- Identify the main purpose and key message of the page.
- IGNORE: navigation menus, ads, cookie banners, UI labels, footer links.
- Only extract meaningful content sections (articles, features, arguments, data).
- Blog post → main points and takeaways.
- Product/service page → features, benefits, use cases.
- Academic/technical → preserve accurate terminology.

EXTRACTION RULES:
- Each subCategory MUST contain a specific fact, feature, or insight.
- Avoid repetitive or redundant nodes.
- ANTI-GENERIC: Reject nodes named "Overview", "Basics", "Introduction", "Various", "General".
- Each subTopic must be a unique, non-overlapping dimension of the topic.

SCHEMA (return ONLY this JSON - show multiple items to indicate density):
{
  "mode": "single",
  "topic": "Main Topic",
  "shortTitle": "2–4 word title",
  "icon": "lucide-kebab-case",
  "subTopics": [
    {
      "name": "Dimension A",
      "icon": "lucide-kebab-case",
      "categories": [
        {
          "name": "Category 1",
          "icon": "lucide-kebab-case",
          "subCategories": [
            {
              "name": "Fact A1.1",
              "description": "One specific sentence.",
              "icon": "lucide-kebab-case"
            },
            {
              "name": "Fact A1.2",
              "description": "Another unique insight.",
              "icon": "lucide-kebab-case"
            }
          ]
        },
        {
          "name": "Category 2",
          "icon": "lucide-kebab-case",
          "subCategories": [
            {
              "name": "Fact A2.1",
              "description": "Specific detail here.",
              "icon": "lucide-kebab-case"
            }
          ]
        }
      ]
    }
  ]
}

RULES:
- NEVER truncate — close all { and [ before stopping
- Return ONLY raw JSON`;

  const userPrompt = `Website Content:\n---\nTitle: ${content.title}\nContent:\n${content.textContent.substring(0, 15000)}\n---`;

  const capability = depth === 'deep' ? 'reasoning' : (depth === 'medium' ? 'creative' : 'fast');

  try {
    return await generateContent({ apiKeys: input.apiKeys, baseUrls: input.baseUrls,
provider, 
      apiKey,
      model, 
      systemPrompt, 
      userPrompt, 
      schema: GenerateMindMapFromWebsiteOutputSchema, 
      strict: strict ?? true,
      capability,
      taskType: 'generate-mindmap-website'
    });
  } catch (e: any) {
    console.error(`❌ Website-to-map failed:`, e.message);
    throw e;
  }
}
