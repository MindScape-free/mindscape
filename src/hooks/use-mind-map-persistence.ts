'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { MindMapData } from '@/types/mind-map';
import { useToast } from '@/hooks/use-toast';
import { trackMapCreated, trackStudyTime, trackNodesAdded, trackNestedExpansion } from '@/lib/tracker';
import { Achievement } from '@/lib/achievements';
import { saveMindMap, updateMindMapField, getUserProfile, updateUserField, saveMapSource } from '@/lib/supabase-db';
import { normalizeMindMapNodeIds } from '@/lib/node-identity';
import { mapMindMapRow } from '@/lib/map-mappers';
import type { AIProvider } from '@/ai/client-dispatcher';

interface PersistenceOptions {
  onRemoteUpdate?: (data: MindMapData) => void;
  userApiKey?: string;
  preferredModel?: string;
  provider?: AIProvider;
}

export function useMindMapPersistence(options: PersistenceOptions = {}) {
  const { user, supabase } = useAuth();
  const { toast } = useToast();
  const isSavingRef = useRef(false);
  const saveQueueRef = useRef<{ mapToSave: MindMapData; existingId?: string; isSilent: boolean; retryCount?: number } | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedTopicMapIdRef = useRef<Record<string, string>>({});
  const generatingThumbnailsRef = useRef<Set<string>>(new Set());
  const [aiPersona, setAiPersona] = useState<string>('Teacher');
  const optionsRef = useRef(options);
  useEffect(() => { optionsRef.current = options; });
  const saveMapRef = useRef<((mapToSave: MindMapData, existingId?: string, isSilent?: boolean, retryCount?: number) => Promise<string | undefined>) | null>(null);

  useEffect(() => {
    return () => {
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, []);

  const showAchievementToasts = useCallback((achievements: Achievement[]) => {
    const tierEmoji: Record<string, string> = { bronze: '🥉', silver: '🥈', gold: '🥇', platinum: '💎' };
    for (const a of achievements) {
      toast({ title: `${tierEmoji[a.tier] || '🏆'} Achievement Unlocked!`, description: `${a.name} — ${a.description}`, duration: 6000 });
    }
  }, [toast]);

  // Load user preferences
  useEffect(() => {
    let isCancelled = false;
    if (!user || !supabase) return;
    getUserProfile(supabase, user.id).then(profile => {
      if (isCancelled) return;
      const rawPersona = profile?.preferences?.defaultAIPersona || profile?.preferences?.default_ai_persona;
      if (rawPersona) {
        const lower = String(rawPersona).toLowerCase().trim();
        let normalized = 'Teacher';
        if (lower === 'concise') normalized = 'Concise';
        else if (lower === 'creative') normalized = 'Creative';
        else if (lower === 'sage' || lower.includes('sage')) normalized = 'Sage';
        setAiPersona(normalized);
      }
    }).catch(err => {
      console.warn('Failed to load user preferences:', err);
    });
    return () => { isCancelled = true; };
  }, [user, supabase]);

  const updatePersona = useCallback(async (newPersona: string) => {
    setAiPersona(newPersona);
    if (!user || !supabase) return;
    const { data: profile } = await supabase.from('users').select('preferences').eq('id', user.id).single();
    await updateUserField(supabase, user.id, {
      preferences: { ...(profile?.preferences || {}), defaultAIPersona: newPersona },
    });
  }, [user, supabase]);

  // Real-time sync via Supabase Realtime
  const onRemoteUpdateRef = useRef(options.onRemoteUpdate);
  useEffect(() => { onRemoteUpdateRef.current = options.onRemoteUpdate; }, [options.onRemoteUpdate]);

  const subscribeToMap = useCallback((mapId: string, currentMap: MindMapData | undefined, isIdle: boolean) => {
    if (!user || !supabase || !mapId || !isIdle) return () => {};
    const channel = supabase
      .channel(`mindmap-${mapId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'mindmaps', filter: `id=eq.${mapId}` }, (payload) => {
        const remoteData = payload.new as any;
        // Bug #11: normalize both timestamps to milliseconds before comparing
        const getMillis = (ts: any): number => {
          if (!ts) return 0;
          if (typeof ts === 'number') return ts;
          if (ts instanceof Date) return ts.getTime();
          return new Date(ts).getTime();
        };
        const remoteUpdatedAt = getMillis(remoteData.updated_at);
        const localUpdatedAt = getMillis((currentMap as any)?.updatedAt);
        // 1 s tolerance to suppress same-save echoes
        if (remoteUpdatedAt > localUpdatedAt + 1000 && onRemoteUpdateRef.current) {
          const content = remoteData.content || {};
          const mapped = mapMindMapRow(remoteData) || {};
          onRemoteUpdateRef.current({ ...content, ...mapped, id: mapId } as MindMapData);
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user, supabase]);

  const saveMap = useCallback(async (mapToSave: MindMapData, existingId?: string, isSilent = false, currentRetryCount = 0) => {
    if (!mapToSave || !user || !supabase) return;
    if (mapToSave.mode === 'compare' && !mapToSave.compareData) { console.warn('Refused to save empty comparison map'); return; }
    if (mapToSave.mode !== 'compare' && (!mapToSave.subTopics || mapToSave.subTopics.length === 0)) { console.warn('Refused to save empty mind map'); return; }

    const topicKey = mapToSave.topic?.toLowerCase().trim();
    const cachedMapId = topicKey ? lastSavedTopicMapIdRef.current[topicKey] : undefined;

    // Queue if a save is already in progress — replaces the stale pending save with latest data
    if (isSavingRef.current) {
      saveQueueRef.current = { 
        mapToSave, 
        existingId: existingId || mapToSave.id || cachedMapId, 
        isSilent,
        retryCount: currentRetryCount,
      };
      return;
    }

    isSavingRef.current = true;
    const targetId = existingId || mapToSave.id || cachedMapId || null;
    let finalId: string | undefined;

    try {
      // PHASE 1: Ensure all nodes have valid immutable UUIDv4 IDs before persisting
      const { data: normalizedMap } = normalizeMindMapNodeIds(mapToSave);

      const safeTopic = normalizedMap.topic || 'mind map topic';
      const summary = normalizedMap.summary || `A detailed mind map exploration of ${safeTopic}.`;

      const { 
        subTopics, compareData, nodes, edges, explanations, 
        sourceFileContent, originalPdfFileContent,
        aiPersona: mapAiPersona, nodeCount: mapNodeCount, isSubMap: mapIsSubMap, 
        sourceFileType: mapSourceFileType, isPublic: mapIsPublic, thumbnailUrl: mapThumbnailUrl,
        shortTitle,
        nestedExpansions
      } = normalizedMap as any;

      // Calculate node count
      let nodeCount = 0;
      if (mapToSave.mode === 'compare' && compareData) {
        nodeCount = 1 + (compareData.unityNexus?.length || 0) + (compareData.dimensions?.length || 0);
      } else if (subTopics) {
        nodeCount = 1;
        subTopics.forEach((st: any) => {
          nodeCount++;
          st.categories?.forEach((cat: any) => {
            nodeCount++;
            nodeCount += cat.subCategories?.length || 0;
          });
        });
      }

      const effectiveIsPublic = Boolean(mapIsPublic || mapToSave.isPublic || (mapToSave as any).is_public);

      const metadataToSave: any = {
        topic: safeTopic,
        summary,
        user_id: user.id,
        mode: mapToSave.mode || 'single',
        depth: mapToSave.depth || 'medium',
        ai_persona: mapAiPersona || aiPersona || 'Teacher',
        source_file_type: mapSourceFileType || mapToSave.sourceFileType || null,
        source_url: mapToSave.sourceUrl || null,
        thumbnail_prompt: mapToSave.thumbnailPrompt || '',
        node_count: nodeCount || mapNodeCount || 0,
        is_public: effectiveIsPublic,
        is_sub_map: mapToSave.mode === 'single' ? (mapIsSubMap || mapToSave.isSubMap || false) : false,
        parent_map_id: mapToSave.parentMapId || null,
        pinned_messages: mapToSave.pinnedMessages || [],
        search_sources: mapToSave.searchSources || null,
        search_timestamp: mapToSave.searchTimestamp || null,
      };

      // Only include thumbnail_url if it's actually provided to avoid overwriting background generation
      if (mapThumbnailUrl || mapToSave.thumbnailUrl) {
        metadataToSave.thumbnail_url = mapThumbnailUrl || mapToSave.thumbnailUrl;
      }

      const contentToSave = {
        subTopics: subTopics || [],
        compareData: compareData || null,
        nodes: nodes || [],
        edges: edges || [],
        explanations: explanations || {},
        sourceFileContent: null, // Phase 2: separated to map_sources
        originalPdfFileContent: null, // Phase 2: separated to map_sources
        shortTitle: shortTitle || mapToSave.shortTitle || null,
        nestedExpansions: nestedExpansions || mapToSave.nestedExpansions || [],
      };

      finalId = await saveMindMap(supabase, user.id, targetId, metadataToSave, contentToSave);
      if (topicKey && finalId) {
        lastSavedTopicMapIdRef.current[topicKey] = finalId;
      }

      // Sync updates to public_mindmaps if updating an already-published map
      if (targetId && effectiveIsPublic && finalId) {
        const publicContent: Record<string, any> = {
          subTopics: subTopics || [],
          compareData: compareData || null,
          nodes: nodes || [],
          edges: edges || [],
          explanations: explanations || {},
          shortTitle: shortTitle || mapToSave.shortTitle || null,
          nestedExpansions: nestedExpansions || mapToSave.nestedExpansions || [],
          mode: mapToSave.mode || 'single',
          depth: mapToSave.depth || 'medium',
          ...(metadataToSave.thumbnail_url ? { thumbnailUrl: metadataToSave.thumbnail_url } : {}),
          ...((normalizedMap as any).authorAvatar ? { authorAvatar: (normalizedMap as any).authorAvatar } : {}),
        };
        const { error: pubSyncError } = await supabase
          .from('public_mindmaps')
          .update({
            topic: safeTopic,
            summary,
            content: publicContent,
            updated_at: new Date().toISOString(),
          })
          .eq('id', finalId)
          .eq('original_author_id', user.id);

        if (pubSyncError) {
          console.error('Failed to sync updates to public_mindmaps:', pubSyncError);
        }
      }

      // RULE-NODE-06 & RULE-03: Ensure client state adopts canonical normalized node IDs
      if (onRemoteUpdateRef.current && normalizedMap) {
        onRemoteUpdateRef.current({
          ...normalizedMap,
          id: finalId || targetId || normalizedMap.id,
        });
      }

      // Phase 2: Store raw source content in dedicated map_sources table
      const rawSourcePayload = originalPdfFileContent || sourceFileContent;
      if (rawSourcePayload && finalId) {
        try {
          await saveMapSource(supabase, {
            userId: user.id,
            mapId: finalId,
            sourceType: mapSourceFileType || mapToSave.sourceFileType || 'document',
            sourceTitle: safeTopic,
            sourceUrl: mapToSave.sourceUrl || null,
            rawContent: rawSourcePayload,
            metadata: {
              originalLength: rawSourcePayload.length,
              hasPdf: !!originalPdfFileContent,
            },
          });
        } catch (sourceErr) {
          console.warn('Non-fatal: failed to persist map_sources:', sourceErr);
        }
      }

      // Phase 3: Asynchronous Knowledge Indexing (concepts & map_concepts)
      if (finalId) {
        const mapIdForIndex = finalId;
        const mapDataForIndex = normalizedMap;
        (async () => {
          try {
            const { indexMapKnowledge } = await import('@/lib/concept-engine');
            await indexMapKnowledge(supabase, user.id, mapIdForIndex, mapDataForIndex);
            if (typeof window !== 'undefined') {
              window.dispatchEvent(
                new CustomEvent('mindscape:map-knowledge-indexed', {
                  detail: { mapId: mapIdForIndex },
                })
              );
            }
          } catch (indexErr) {
            console.warn('Non-fatal: failed knowledge indexing pass:', indexErr);
          }
        })();
      }

      // Background thumbnail generation - Only if missing, not already generating, and not a temporary synthesis state
      // Skip for nested/sub-maps — they use icon-based cards instead of images
      const isSynthesizing = (mapToSave as any).subTopics?.some((st: any) => st.name === "Synthesizing...");
      const isSubMap = (mapToSave as any).isSubMap || metadataToSave.is_sub_map || !!(mapToSave as any).parentMapId || !!metadataToSave.parent_map_id;
      
      // ONLY trigger background generation for BRAND NEW root maps (no existingId)
      if (finalId && !existingId && !isSubMap && !mapToSave.thumbnailUrl && !generatingThumbnailsRef.current.has(finalId) && !isSynthesizing) {
        generatingThumbnailsRef.current.add(finalId);
        const currentFinalId = finalId;
        // Don't await — fire and forget async thumbnail generation
        (async () => {
          try {
            console.log(`🖼️ Auto-generating topic-oriented thumbnail for map: ${currentFinalId} (Topic: ${safeTopic})`);
            
            const { enhanceImagePromptAction } = await import('@/app/actions');
            
            // Determine best mood and composition based on topic type for richer enhancement
            const t = safeTopic.toLowerCase();
            let mood = 'dramatic';
            let composition = 'close-up';
            let style = 'cinematic';
            
            if (/\b(nature|forest|ocean|mountain|landscape|sunset|cosmos|space|universe|galaxy|planet|astronomy)\b/i.test(t)) {
              mood = 'golden-hour';
              composition = 'wide-shot';
            } else if (/\b(person|people|leader|scientist|artist|inventor|biography|figure|portrait)\b/i.test(t)) {
              mood = 'dramatic';
              composition = 'close-up';
            } else if (/\b(ai|neural|machine learning|deep learning|algorithm|programming|code|software|data|quantum)\b/i.test(t)) {
              mood = 'neon';
              composition = 'bird-eye';
            } else if (/\b(cell|dna|biology|microscope|molecule|chemistry|genetics|microbiology)\b/i.test(t)) {
              mood = 'mystical';
              composition = 'macro';
            } else if (/\b(history|roman|greek|ancient|medieval|renaissance|war|empire)\b/i.test(t)) {
              mood = 'golden-hour';
              composition = 'wide-shot';
            }
            
            // 1. Enhance the prompt based on the topic
            const currentOptions = optionsRef.current;
            const enhancement = await enhanceImagePromptAction({
              prompt: safeTopic,
              style,
              mood,
              composition
            }, { 
              provider: currentOptions.provider,
              apiKey: currentOptions.userApiKey, 
              userId: user.id 
            });

            const finalPrompt = enhancement.enhancedPrompt?.enhancedPrompt || 
                               `Cinematic educational documentary scene representing "${safeTopic}", detailed richly textured environment with visual elements directly related to the subject, dramatic professional lighting, warm amber and cool teal color grading, foreground subject in sharp focus with beautiful background bokeh, 8k resolution, National Geographic quality photography, no text, no watermarks`;

            // 2. Generate the image
            const response = await fetch('/api/generate-image', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ 
                prompt: finalPrompt, 
                model: 'zimage', 
                width: 512, 
                height: 288, 
                userId: user.id, 
                userApiKey: currentOptions.userApiKey 
              }),
            });
            
            if (response.ok) {
              const data = await response.json();
              if (data.imageUrl) {
                // Save to DB
                await updateMindMapField(supabase, currentFinalId, { thumbnail_url: data.imageUrl }, user.id);

                if (effectiveIsPublic) {
                  const { data: pubRow, error: pubFetchErr } = await supabase
                    .from('public_mindmaps')
                    .select('content')
                    .eq('id', currentFinalId)
                    .eq('original_author_id', user.id)
                    .maybeSingle();
                  if (!pubFetchErr && pubRow) {
                    const existingContent = (pubRow.content as Record<string, any>) || {};
                    const { error: pubThumbErr } = await supabase
                      .from('public_mindmaps')
                      .update({
                        content: { ...existingContent, thumbnailUrl: data.imageUrl },
                        updated_at: new Date().toISOString(),
                      })
                      .eq('id', currentFinalId)
                      .eq('original_author_id', user.id);
                    if (pubThumbErr) {
                      console.error('Failed to sync thumbnail to public_mindmaps:', pubThumbErr);
                    }
                  }
                }

                console.log(`✅ Thumbnail generated and saved for map: ${currentFinalId}`);
                
                // Update locally if callback provided
                if (onRemoteUpdateRef.current) {
                  onRemoteUpdateRef.current({ ...normalizedMap, id: currentFinalId, thumbnailUrl: data.imageUrl } as any);
                }
              } else {
                console.warn(`⚠️ API responded OK but missing imageUrl field`);
              }
            } else {
              const errText = await response.text();
              console.warn(`⚠️ Thumbnail generation API error [${response.status}]:`, errText.substring(0, 200));
            }
          } catch (err) {
            console.error('❌ Background thumbnail generation fatal error:', err);
          } finally {
            // Keep in set for a bit to prevent immediate retry if it failed or was slow
            setTimeout(() => {
              generatingThumbnailsRef.current.delete(currentFinalId);
            }, 60000); // 1m lockout
          }
        })();
      }

      if (!targetId && finalId) {
        // New map — log activity
        try {
          const { logAdminActivityAction } = await import('@/app/actions');
          await logAdminActivityAction({ type: 'MAP_CREATED', targetId: finalId, targetType: 'mindmap', details: `Mindmap created: ${safeTopic}`, performedBy: user.id, performedByEmail: user.email || 'anonymous', metadata: { persona: metadataToSave.ai_persona, nodeCount, mode: mapToSave.mode, isSubMap: metadataToSave.is_sub_map } });
        } catch (e) { console.error('Failed to log map creation:', e); }

        try {
          const mapAchievements = await trackMapCreated(supabase, user.id, { mode: mapToSave.mode, sourceFileType: mapToSave.sourceFileType, nodeCount, aiPersona: mapToSave.aiPersona || aiPersona });
          showAchievementToasts(mapAchievements);
          
          if (nodes?.length > 0) {
            const nodeAchievements = await trackNodesAdded(supabase, user.id, nodes.length);
            showAchievementToasts(nodeAchievements);
          }
          
          if (metadataToSave.is_sub_map) {
            const expansionAchievements = await trackNestedExpansion(supabase, user.id);
            showAchievementToasts(expansionAchievements);
          }
        } catch (trackErr) {
          console.warn('Non-fatal: failed achievement/map tracking:', trackErr);
        }
      }

      if (!isSilent) toast({ title: targetId ? 'Map Updated!' : 'Map Auto-Saved!', description: `Mind map "${safeTopic}" has been ${targetId ? 'updated' : 'saved'}.` });
      return finalId;
    } catch (err: any) {
      console.error('Supabase save failed:', err);
      toast({ variant: 'destructive', title: 'Save Failed', description: err.message || 'An unknown error occurred.' });
    } finally {
      isSavingRef.current = false;
      // Process queued save (latest pending data) after current one completes
      const pending = saveQueueRef.current;
      if (pending) {
        saveQueueRef.current = null;
        const retryCount = pending.retryCount ?? 0;
        if (retryCount < 3) {
          const pendingTopicKey = pending.mapToSave.topic?.toLowerCase().trim();
          const effectiveId = pending.existingId || finalId || pending.mapToSave.id || (pendingTopicKey ? lastSavedTopicMapIdRef.current[pendingTopicKey] : undefined);
          if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
          retryTimerRef.current = setTimeout(() => {
            retryTimerRef.current = null;
            saveMapRef.current?.(pending.mapToSave, effectiveId, pending.isSilent, retryCount + 1);
          }, 500 * Math.pow(2, retryCount));
        } else {
          console.warn('⚠️ Max save retries reached. Abandoning queued save.');
        }
      }
    }
  }, [user, supabase, toast, aiPersona, showAchievementToasts]);

  useEffect(() => {
    saveMapRef.current = saveMap;
  }, [saveMap]);

  // Track study time every 5 minutes (only if user has been active)
  const lastActivityRef = useRef<number>(0);
  useEffect(() => {
    if (!user || !supabase) return;
    lastActivityRef.current = Date.now();
    const onActivity = () => { lastActivityRef.current = Date.now(); };
    window.addEventListener('mousedown', onActivity);
    window.addEventListener('keydown', onActivity);
    window.addEventListener('touchstart', onActivity);
    const intervalId = setInterval(() => {
      const idleMs = Date.now() - lastActivityRef.current;
      if (idleMs < 10 * 60 * 1000) {
        trackStudyTime(supabase, user.id, 5).catch(console.error);
      }
    }, 5 * 60 * 1000);
    return () => {
      clearInterval(intervalId);
      window.removeEventListener('mousedown', onActivity);
      window.removeEventListener('keydown', onActivity);
      window.removeEventListener('touchstart', onActivity);
    };
  }, [user, supabase]);

  const setupAutoSave = useCallback((mindMap: MindMapData | undefined, hasUnsavedChanges: boolean, isSelfReference: boolean, persistFn: (silent: boolean) => void) => {
    if (!user || !mindMap || isSelfReference || !hasUnsavedChanges) return () => {};
    const timer = setTimeout(() => persistFn(true), 3000);
    return () => clearTimeout(timer);
  }, [user]);

  return { aiPersona, updatePersona, subscribeToMap, saveMap, setupAutoSave };
}
