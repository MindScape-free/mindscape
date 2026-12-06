/**
 * MindScape Learning Telemetry Engine (Phase 4: Learning Events)
 *
 * Implements the append-only factual learning event ledger.
 *
 * Core Invariants:
 * 1. learning_events is an immutable, append-only factual ledger.
 * 2. Ordinary users cannot UPDATE or DELETE individual learning events.
 * 3. Learning events record atomic attempt facts, NOT mutable mastery or FSRS.
 * 4. Chain: Map Node -> (map_concepts) -> Concept -> (concept_id) -> Learning Event.
 * 5. Telemetry logging is decoupled and resilient (never crashes quiz or canvas).
 */

import { SupabaseClient } from '@supabase/supabase-js';
import { isUUIDv4 } from './node-identity';
import { normalizeCanonicalKey } from './concept-engine';
import { Quiz } from '@/ai/schemas/quiz-schema';
import { projectConceptMastery } from './mastery-engine';
import { projectReviewSchedule } from './review-engine';

export type CognitiveTier = 'remember' | 'understand' | 'apply' | 'analyze';

export type LearningEventType =
  | 'quiz_attempt'
  | 'recall_attempt'
  | 'socratic_attempt'
  | 'card_review';

export interface LearningEventInput {
  userId: string;
  conceptId?: string | null;
  mapId?: string | null;
  nodeId?: string | null;
  eventType: string;
  rating: number; // 1 (Again/Failed) to 5 (Mastered), standard rating
  responseTimeMs?: number | null;
  cognitiveTier?: CognitiveTier | string | null;
  metadata?: Record<string, unknown>;
}

export interface LearningEventRecord {
  id: string;
  userId: string;
  conceptId: string | null;
  mapId: string | null;
  nodeId: string | null;
  eventType: string;
  rating: number;
  responseTimeMs: number | null;
  cognitiveTier: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Validates a learning event input against locked ledger invariants.
 */
export function validateLearningEventInput(input: unknown): ValidationResult {
  if (!input || typeof input !== 'object') {
    return { valid: false, error: 'Input must be an object' };
  }

  const evt = input as Partial<LearningEventInput>;

  if (!evt.userId || typeof evt.userId !== 'string' || !evt.userId.trim()) {
    return { valid: false, error: 'userId is required' };
  }

  if (!evt.eventType || typeof evt.eventType !== 'string' || !evt.eventType.trim()) {
    return { valid: false, error: 'eventType must be a non-empty string' };
  }

  if (
    typeof evt.rating !== 'number' ||
    !Number.isInteger(evt.rating) ||
    evt.rating < 1 ||
    evt.rating > 5
  ) {
    return { valid: false, error: 'rating must be an integer between 1 and 5' };
  }

  if (evt.nodeId !== undefined && evt.nodeId !== null) {
    if (typeof evt.nodeId !== 'string' || !isUUIDv4(evt.nodeId)) {
      return { valid: false, error: 'nodeId must be a valid UUIDv4 if provided' };
    }
  }

  if (evt.conceptId !== undefined && evt.conceptId !== null) {
    if (typeof evt.conceptId !== 'string' || !isUUIDv4(evt.conceptId)) {
      return { valid: false, error: 'conceptId must be a valid UUIDv4 if provided' };
    }
  }

  if (evt.mapId !== undefined && evt.mapId !== null) {
    if (typeof evt.mapId !== 'string' || !isUUIDv4(evt.mapId)) {
      return { valid: false, error: 'mapId must be a valid UUIDv4 if provided' };
    }
  }

  if (evt.responseTimeMs !== undefined && evt.responseTimeMs !== null) {
    if (typeof evt.responseTimeMs !== 'number' || evt.responseTimeMs < 0) {
      return { valid: false, error: 'responseTimeMs must be a non-negative number if provided' };
    }
  }

  return { valid: true };
}

/**
 * Appends a single immutable learning event to the telemetry ledger.
 * Returns the persisted record, or null if telemetry fails safely.
 */
export async function recordLearningEvent(
  supabase: SupabaseClient,
  input: LearningEventInput
): Promise<LearningEventRecord | null> {
  const validation = validateLearningEventInput(input);
  if (!validation.valid) {
    throw new Error(`Invalid learning event: ${validation.error}`);
  }

  const payload = {
    user_id: input.userId,
    concept_id: input.conceptId || null,
    map_id: input.mapId || null,
    node_id: input.nodeId || null,
    event_type: input.eventType.trim(),
    rating: input.rating,
    response_time_ms: input.responseTimeMs !== undefined ? input.responseTimeMs : null,
    cognitive_tier: input.cognitiveTier ? String(input.cognitiveTier).trim().toLowerCase() : null,
    metadata: (input.metadata as any) || {}
  };

  const { data, error } = await supabase
    .from('learning_events')
    .insert(payload)
    .select()
    .single();

  if (error) {
    console.error('[learning-events] Failed to record event:', error);
    throw error;
  }

  // Asynchronous best-effort mastery and review schedule projection triggers
  if (data.concept_id) {
    projectConceptMastery(supabase, data.user_id, data.concept_id).catch(() => {});
    projectReviewSchedule(supabase, data.user_id, data.concept_id).catch(() => {});
  }

  return {
    id: data.id,
    userId: data.user_id,
    conceptId: data.concept_id,
    mapId: data.map_id,
    nodeId: data.node_id,
    eventType: data.event_type,
    rating: data.rating,
    responseTimeMs: data.response_time_ms,
    cognitiveTier: data.cognitive_tier,
    metadata: (data.metadata as Record<string, unknown>) || {},
    createdAt: data.created_at
  };
}

/**
 * Appends a batch of immutable learning events (e.g. from a completed quiz)
 * atomically or in a single request.
 */
export async function recordBatchLearningEvents(
  supabase: SupabaseClient,
  inputs: LearningEventInput[]
): Promise<LearningEventRecord[]> {
  if (!inputs || inputs.length === 0) return [];

  // Validate all inputs before insertion
  for (let i = 0; i < inputs.length; i++) {
    const validation = validateLearningEventInput(inputs[i]);
    if (!validation.valid) {
      throw new Error(`Invalid learning event at index ${i}: ${validation.error}`);
    }
  }

  const payloads = inputs.map((input) => ({
    user_id: input.userId,
    concept_id: input.conceptId || null,
    map_id: input.mapId || null,
    node_id: input.nodeId || null,
    event_type: input.eventType.trim(),
    rating: input.rating,
    response_time_ms: input.responseTimeMs !== undefined ? input.responseTimeMs : null,
    cognitive_tier: input.cognitiveTier ? String(input.cognitiveTier).trim().toLowerCase() : null,
    metadata: (input.metadata as any) || {}
  }));

  const { data, error } = await supabase
    .from('learning_events')
    .insert(payloads)
    .select();

  if (error) {
    console.error('[learning-events] Failed to record batch events:', error);
    throw error;
  }

  // Asynchronous best-effort mastery projection for all affected concepts
  const affectedConceptIds = Array.from(
    new Set(
      (data || [])
        .map((row: any) => row.concept_id)
        .filter((cid: any): cid is string => typeof cid === 'string' && cid.length > 0)
    )
  );
  for (const cid of affectedConceptIds) {
    projectConceptMastery(supabase, inputs[0].userId, cid).catch(() => {});
    projectReviewSchedule(supabase, inputs[0].userId, cid).catch(() => {});
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    userId: row.user_id,
    conceptId: row.concept_id,
    mapId: row.map_id,
    nodeId: row.node_id,
    eventType: row.event_type,
    rating: row.rating,
    responseTimeMs: row.response_time_ms,
    cognitiveTier: row.cognitive_tier,
    metadata: (row.metadata as Record<string, unknown>) || {},
    createdAt: row.created_at
  }));
}

/**
 * Fetches learning events for an authenticated user.
 * Read-only query for telemetry analysis and future derived mastery projections.
 */
export async function getLearningEventsForUser(
  supabase: SupabaseClient,
  userId: string,
  options?: {
    conceptId?: string;
    mapId?: string;
    eventType?: string;
    limit?: number;
  }
): Promise<LearningEventRecord[]> {
  let query = supabase
    .from('learning_events')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (options?.conceptId) {
    query = query.eq('concept_id', options.conceptId);
  }
  if (options?.mapId) {
    query = query.eq('map_id', options.mapId);
  }
  if (options?.eventType) {
    query = query.eq('event_type', options.eventType);
  }
  if (options?.limit && options.limit > 0) {
    query = query.limit(options.limit);
  }

  const { data, error } = await query;
  if (error) {
    console.error('[learning-events] Failed to fetch learning events:', error);
    throw error;
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    userId: row.user_id,
    conceptId: row.concept_id,
    mapId: row.map_id,
    nodeId: row.node_id,
    eventType: row.event_type,
    rating: row.rating,
    responseTimeMs: row.response_time_ms,
    cognitiveTier: row.cognitive_tier,
    metadata: (row.metadata as Record<string, unknown>) || {},
    createdAt: row.created_at
  }));
}

/**
 * Asynchronously logs quiz attempt events into learning_events.
 * Decoupled from UI rendering, resolving existing concept_ids when available.
 * Never throws uncaught errors.
 */
export async function logQuizAttemptEvents(
  supabase: SupabaseClient,
  userId: string,
  mapId: string | null,
  quiz: Quiz,
  answers: Record<string, string>,
  responseTimeMs?: number | null
): Promise<void> {
  if (!userId || !quiz?.questions?.length) return;

  try {
    // Attempt to resolve existing concepts for question conceptTags
    const uniqueTags = Array.from(new Set(quiz.questions.map((q) => q.conceptTag).filter(Boolean)));
    const tagToConceptId: Record<string, string> = {};

    if (uniqueTags.length > 0) {
      const canonicalKeys = uniqueTags.map((t) => normalizeCanonicalKey(t)).filter(Boolean);
      if (canonicalKeys.length > 0) {
        const { data: concepts } = await supabase
          .from('concepts')
          .select('id, canonical_key')
          .in('canonical_key', canonicalKeys);

        if (concepts) {
          for (const c of concepts) {
            tagToConceptId[c.canonical_key] = c.id;
          }
        }
      }
    }

    const inputs: LearningEventInput[] = quiz.questions.map((q) => {
      const isCorrect = answers[q.id] === q.correctOptionId;
      const canonicalKey = normalizeCanonicalKey(q.conceptTag || '');
      const conceptId = tagToConceptId[canonicalKey] || null;

      return {
        userId,
        mapId: isUUIDv4(mapId) ? mapId : null,
        conceptId: conceptId || null,
        eventType: 'quiz_attempt',
        rating: isCorrect ? 3 : 1,
        responseTimeMs: responseTimeMs !== undefined ? responseTimeMs : null,
        cognitiveTier: 'remember',
        metadata: {
          questionId: q.id,
          conceptTag: q.conceptTag,
          selectedOption: answers[q.id] || null,
          correctOption: q.correctOptionId,
          isCorrect
        }
      };
    });

    await recordBatchLearningEvents(supabase, inputs);
  } catch (err) {
    console.error('[learning-events] Failed to log quiz attempt events:', err);
  }
}

