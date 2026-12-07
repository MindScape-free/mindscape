import { ExtractedConcept } from "@/knowledge-engine/concept-extractor";

export interface PdfContext {
    summary: string;
    concepts: ExtractedConcept[];
    timestamp: number;
}

// Using a global map to persist across hot reloads if possible in some environments,
// though Next.js server actions are usually stateless.
const pdfContextStore = new Map<string, PdfContext>();
const MAX_PDF_CONTEXT_ENTRIES = 200;

/**
 * Saves PDF context for a session scoped by authenticated user ID.
 * RULE-11: Cross-user context leakage is strictly prohibited.
 */
export function setPdfContext(sessionId: string, context: PdfContext, userId?: string) {
    if (!sessionId) return;
    clearOldContext();
    const scopedKey = userId ? `user:${userId}:${sessionId}` : `session:${sessionId}`;
    console.log(`🧠 PDF Store: Saving context for key ${scopedKey}`);
    pdfContextStore.set(scopedKey, {
        ...context,
        timestamp: Date.now()
    });
    while (pdfContextStore.size > MAX_PDF_CONTEXT_ENTRIES) {
        const oldestKey = pdfContextStore.keys().next().value;
        if (!oldestKey) break;
        pdfContextStore.delete(oldestKey);
    }
}

/**
 * Retrieves PDF context for a session scoped by authenticated user ID.
 * RULE-11: Must verify user ownership or session isolation.
 */
export function getPdfContext(sessionId: string, userId?: string): PdfContext | undefined {
    if (!sessionId) return undefined;
    if (userId) {
        const userScoped = pdfContextStore.get(`user:${userId}:${sessionId}`);
        if (userScoped) return userScoped;
    }
    return pdfContextStore.get(`session:${sessionId}`);
}

/**
 * Clears old context (optional cleanup).
 */
function clearOldContext(maxAgeMs: number = 1000 * 60 * 60) { // 1 hour default
    const now = Date.now();
    for (const [id, ctx] of pdfContextStore.entries()) {
        if (now - ctx.timestamp > maxAgeMs) {
            pdfContextStore.delete(id);
        }
    }
}
