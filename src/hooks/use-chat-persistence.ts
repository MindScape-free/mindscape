'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useUser } from '@/lib/auth-context';
import { ChatSession } from '@/types/chat';
import { normalizeLegacyNodeQA } from '@/lib/practice-scope';
import { getSupabaseClient, saveChatSession, getChatSessions, deleteChatSession } from '@/lib/supabase-db';

export function useChatPersistence() {
  const { user, isUserLoading } = useUser();
  const userRef = useRef(user);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const sessionsRef = useRef<ChatSession[]>([]);

  // Keep refs in sync without violating rules of hooks
  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => { sessionsRef.current = sessions; }, [sessions]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (isUserLoading) return;
    if (!user) {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const id = setTimeout(() => {
        setSessions([]);
        setIsLoading(false);
      }, 0);
      return () => clearTimeout(id);
    }

    let isCancelled = false;
    const supabase = getSupabaseClient();
    const mapRows = (data: any[]): ChatSession[] =>
      data.map(row => ({
        id: row.id,
        mapId: row.map_id,
        mapTitle: row.map_title,
        title: row.title,
        messages: Array.isArray(row.messages) ? row.messages.map(normalizeLegacyNodeQA) : [],
        weakTags: row.weak_tags || [],
        quizHistory: row.quiz_history || [],
        createdAt: new Date(row.created_at).getTime(),
        updatedAt: new Date(row.updated_at).getTime(),
      }));

    getChatSessions(supabase, user.id).then(data => {
      if (isCancelled) return;
      setSessions(mapRows(data));
      setIsLoading(false);
    }).catch(() => {
      if (!isCancelled) setIsLoading(false);
    });

    // Realtime subscription
    const channel = supabase
      .channel(`chat-sessions-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_sessions', filter: `user_id=eq.${user.id}` }, () => {
        getChatSessions(supabase, user.id)
          .then(data => {
            if (!isCancelled) setSessions(mapRows(data));
          })
          .catch(err => console.warn('Realtime chat sessions refresh failed:', err));
      })
      .subscribe();

    return () => {
      isCancelled = true;
      supabase.removeChannel(channel);
    };
  }, [user, isUserLoading]);

  const saveSession = useCallback((session: ChatSession) => {
    const uid = userRef.current?.id;
    if (!uid) return;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    setIsSyncing(true);
    
    // Capture session snapshot at call time, not at debounce fire time
    const sessionSnapshot = { ...session };
    
    debounceTimerRef.current = setTimeout(async () => {
      try {
        const supabase = getSupabaseClient();
        await saveChatSession(supabase, uid, sessionSnapshot);
      } catch (error) {
        console.error('Error saving chat session:', error);
      } finally {
        setIsSyncing(false);
      }
    }, 1000);
  }, []);

  const createSession = useCallback(async (topic: string, mapId: string | null = null, mapTitle = 'General') => {
    if (!user) return null;
    const newId = `session-${Date.now()}`;
    const newSession: ChatSession = { id: newId, mapId, mapTitle, title: topic, messages: [], weakTags: [], quizHistory: [], createdAt: Date.now(), updatedAt: Date.now() };
    setSessions(prev => [newSession, ...prev]);
    setActiveSessionId(newId);
    try {
      const supabase = getSupabaseClient();
      await saveChatSession(supabase, user.id, newSession);
      try {
        const { logAdminActivityAction } = await import('@/app/actions');
        await logAdminActivityAction({ type: 'CHAT_CREATED', targetId: newId, targetType: 'chat', details: `Chat session started: ${topic}`, performedBy: user.id, performedByEmail: user.email || 'anonymous', metadata: { mapId, mapTitle } });
      } catch (e) { console.error('Failed to log chat creation activity:', e); }
    } catch (error) { console.error('Error creating session:', error); }
    return newId;
  }, [user]);

  const updateSession = useCallback((sessionId: string, updates: Partial<ChatSession>) => {
    const existing = sessionsRef.current.find(s => s.id === sessionId);
    const updatedForSave = existing ? { ...existing, ...updates, updatedAt: Date.now() } : null;
    setSessions(prev => prev.map(s => {
      if (s.id !== sessionId) return s;
      return updatedForSave ?? { ...s, ...updates, updatedAt: Date.now() };
    }));
    if (updatedForSave) {
      saveSession(updatedForSave);
    }
  }, [saveSession]);

  const deleteSession = useCallback(async (sessionId: string) => {
    if (!user) return;
    try {
      const supabase = getSupabaseClient();
      await deleteChatSession(supabase, user.id, sessionId);
      setSessions(prev => prev.filter(s => s.id !== sessionId));
    } catch (error) { console.error('Error deleting chat session:', error); }
  }, [user]);

  return { sessions, activeSessionId, setActiveSessionId, saveSession, updateSession, createSession, deleteSession, isLoading, isSyncing };
}
