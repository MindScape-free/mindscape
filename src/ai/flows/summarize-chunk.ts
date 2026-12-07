'use server';

import { extractConcepts, ExtractedConcept } from '@/knowledge-engine/concept-extractor';

export async function extractConceptsParallel(
    chunks: string[],
    concurrency: number = 8,
    apiKey?: string
): Promise<ExtractedConcept[]> {
    console.log(`🔬 PMG: Extracting concepts from ${chunks.length} chunks (concurrency: ${concurrency})...`);
    const startTime = Date.now();

    let active = 0;
    const queue: (() => void)[] = [];
    const acquire = (): Promise<void> => {
        if (active < concurrency) { active++; return Promise.resolve(); }
        return new Promise<void>(resolve => queue.push(resolve));
    };
    const release = () => {
        active--;
        if (queue.length > 0) { active++; queue.shift()!(); }
    };

    const results = await Promise.allSettled(
        chunks.map(async (chunk, idx) => {
            await acquire();
            try {
                return await extractConcepts(chunk, { apiKey, attempt: 0 });
            } catch (err: any) {
                console.warn(`⚠️ Chunk ${idx + 1} concept extraction failed: ${err.message}`);
                return [] as ExtractedConcept[];
            } finally {
                release();
            }
        })
    );

    const allConcepts: ExtractedConcept[] = [];
    let successCount = 0;
    for (const result of results) {
        if (result.status === 'fulfilled' && result.value.length > 0) { allConcepts.push(...result.value); successCount++; }
    }

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`🔬 PMG: ${allConcepts.length} concepts from ${successCount}/${chunks.length} chunks in ${elapsed}s`);
    return allConcepts;
}
