import { z } from 'zod';

/**
 * Recursive schema for comparison nodes (used in Unity Nexus).
 */
export const CompareNodeSchema: z.ZodType<any> = z.lazy(() =>
    z.object({
        id: z.string().describe('Unique ID for the node'),
        title: z.string().describe('The name of the point or topic'),
        description: z.string().describe('A detailed informative sentence explaining the comparison/point. DO NOT USE PLACEHOLDERS.'),
        icon: z.string().optional().describe('Lucide-react icon name in kebab-case'),
        children: z.array(z.lazy(() => CompareNodeSchema)).optional().describe('Nested comparison details'),
    })
);

export const ArgumentCardSchema = z.object({
    id: z.string().describe('Unique ID for the argument.'),
    side: z.enum(['pro', 'con', 'counter']).describe('Argument side: pro, con, or counter.'),
    claim: z.string().describe('The argument claim statement.'),
    rebuttal: z.string().optional().describe('Optional rebuttal to this argument.'),
    strength: z.enum(['strong', 'moderate', 'weak']).describe('Argument strength assessment.'),
});

export const DimensionArgumentsSchema = z.object({
    pro: z.array(ArgumentCardSchema).min(1).describe('Arguments in favor.'),
    con: z.array(ArgumentCardSchema).min(1).describe('Arguments against.'),
    counters: z.array(ArgumentCardSchema).optional().describe('Counter-arguments.'),
});

export const ComparisonDimensionSchema = z.object({
    name: z.string().describe('The dimension of comparison (e.g., "Performance").'),
    icon: z.string().describe('Icon name for the dimension (kebab-case).'),
    topicAInsight: z.string().describe('Sharp, informative sentence about Topic A in this dimension.'),
    topicBInsight: z.string().describe('Sharp, informative sentence about Topic B in this dimension.'),
    topicInsights: z.array(z.object({
        topic: z.string().describe('Topic name.'),
        insight: z.string().describe('Insight for this topic in this dimension.'),
    })).optional().describe('Insights for 3+ topics (used when more than 2 topics are compared).'),
    neutralSynthesis: z.string().describe('A neutral bridge or technical synthesis for this dimension.'),
    sources: z.array(z.object({
        claim: z.string().describe('The specific claim or finding.'),
        url: z.string().url().describe('Source URL supporting this claim.'),
        confidence: z.enum(['high', 'medium', 'low']).describe('Confidence level in this source.'),
    })).optional().describe('Optional sources backing claims in this dimension.'),
    arguments: DimensionArgumentsSchema.optional().describe('Structured argument map with pro/con/counter positions for debate-style analysis.'),
});

/**
 * NEW Dimensional Architect Schema.
 */
export const CompareMindMapSchema = z.object({
    mode: z.literal('compare').default('compare'),
    topic: z.string().describe('Main comparison title.'),
    shortTitle: z.string().optional(),
    icon: z.string().optional().default('scale'),

    compareData: z.object({
        root: z.object({
            title: z.string(),
            description: z.string().optional(),
            icon: z.string().optional().default('scale'),
            topicA: z.string().optional().describe('First topic name for comparison.'),
            topicB: z.string().optional().describe('Second topic name for comparison.'),
            topics: z.array(z.string()).optional().describe('All topics being compared (3+ for multi-party). Falls back to [topicA, topicB] if not provided.'),
            audience: z.enum(['executive', 'technical', 'general']).optional().describe('Target audience for tone/depth adjustment: executive (concise, strategic), technical (detailed, precise), general (accessible, balanced).'),
        }),
        unityNexus: z.array(CompareNodeSchema).describe('Genuine shared ideas, or an empty array when there are none.'),
        dimensions: z.array(ComparisonDimensionSchema).min(1).describe('Meaningful criteria with matched insights for each side.'),
        synthesisHorizon: z.object({
            expertVerdict: z.string().describe('Expert stand or professional judgment.'),
            futureEvolution: z.string().describe('Potential convergence or evolution.'),
            nearTerm: z.string().optional().describe('Near-term outlook (1-2 years).'),
            midTerm: z.string().optional().describe('Mid-term outlook (3-5 years).'),
            longTerm: z.string().optional().describe('Long-term outlook (5-10 years).'),
            convergenceProbability: z.number().min(0).max(1).optional().describe('Probability of convergence (0-1).'),
            triggerEvent: z.string().optional().describe('Key event that could trigger convergence or divergence.'),
        }),
        relevantLinks: z.array(
            z.object({
                title: z.string(),
                url: z.string().url(),
                description: z.string().optional().describe('Description of the link.'),
            })
        ).default([]),
        radarScores: z.array(z.object({
            name: z.string().describe('Name of the dimension being rated (e.g., "Performance").'),
            topicAScore: z.number().min(1).max(10).describe('Score for Topic A (1-10).'),
            topicBScore: z.number().min(1).max(10).describe('Score for Topic B (1-10).'),
            topicScores: z.array(z.object({
                topic: z.string().describe('Topic name.'),
                score: z.number().min(1).max(10).describe('Score for this topic (1-10).'),
            })).optional().describe('Scores for 3+ topics (used when more than 2 topics are compared).'),
            rationale: z.string().describe('Brief rationale for the scores.'),
        })).optional().describe('Optional radar chart scores rating each dimension 1-10.'),
        timeline: z.array(z.object({
            year: z.string().describe('The year or time period.'),
            topicAMilestone: z.string().describe('Key milestone for Topic A.'),
            topicBMilestone: z.string().describe('Key milestone for Topic B.'),
            convergencePoint: z.string().optional().describe('Optional convergence point between the two topics.'),
        })).optional().describe('Optional historical timeline of key milestones for both topics.'),
        whatIfScenarios: z.array(z.object({
            question: z.string().describe('The what-if question.'),
            outcome: z.string().describe('The predicted outcome.'),
            probability: z.number().min(0).max(1).describe('Probability of this scenario (0-1).'),
            impactDimension: z.string().describe('Which dimension this scenario impacts most.'),
        })).optional().describe('Optional what-if scenarios exploring alternative futures.'),
    })
});

export type CompareMindMap = z.infer<typeof CompareMindMapSchema>;
export type CompareNode = z.infer<typeof CompareNodeSchema>;

export const GenerateComparisonMapInputSchema = z.object({
    topic1: z.string().describe('The first topic for comparison.'),
    topic2: z.string().describe('The second topic for comparison.'),
    additionalTopics: z.array(z.string()).optional().describe('Additional topics for multi-party comparison (3+ total).'),
    audience: z.enum(['executive', 'technical', 'general']).optional().describe('Target audience for tone/depth adjustment.'),
    targetLang: z
        .string()
        .optional()
        .describe('The target language for the mind map content (e.g., "es").'),
    persona: z
        .string()
        .optional()
        .describe('The AI persona / style to use (e.g., "Teacher", "Concise", "Creative").'),
    depth: z
        .enum(['low', 'medium', 'deep'])
        .default('low')
        .describe('The level of detail/depth for the mind map structure.'),
    apiKey: z.string().optional().describe('Optional custom API key to use for this request.'),
});

export type GenerateComparisonMapInput = z.infer<typeof GenerateComparisonMapInputSchema>;
