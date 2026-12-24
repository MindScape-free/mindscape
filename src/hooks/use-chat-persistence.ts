'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useUser } from '@/lib/auth-context';
import { useToast } from '@/hooks/use-toast';
import type { ChatMessage, ChatSession } from '@/types/chat';
import { normalizeSavedChatMessages } from '@/lib/chat-request-history';
import { getSupabaseClient, saveChatSession, getChatSessions, deleteChatSession } from '@/lib/supabase-db';

interface SessionQueue {
  revision: number;
  pending?: ChatSession;
  timer?: ReturnType<typeof setTimeout>;
  inFlight?: Promise<void>;
  isNew?: boolean;
  failed?: boolean;
  deleting?: boolean;
  deleted?: boolean;
}

interface ChatScope {
  userId: string;
  email: string | null;
  client: ReturnType<typeof getSupabaseClient>;
  sessions: ChatSession[];
  activeSessionId: string | null;
  queues: Map<string, SessionQueue>;
  revision: number;
  isLoading: boolean;
  hasLoadError: boolean;
}

const emptySessions: ChatSession[] = [];

function queueFor(scope: ChatScope, id: string) {
  let queue = scope.queues.get(id);
  if (!queue) {
    queue = { revision: 0 };
    scope.queues.set(id, queue);
  }
  return queue;
}

function mapRows(rows: Awaited<ReturnType<typeof getChatSessions>>): ChatSession[] {
  return rows.map(row => ({
    id: row.id,
    mapId: row.map_id,
    mapTitle: row.map_title ?? 'General',
    title: row.title ?? 'Untitled Session',
    messages: Array.isArray(row.messages) ? normalizeSavedChatMessages(row.messages as unknown as ChatMessage[]) : [],
    weakTags: row.weak_tags ?? [],
    quizHistory: Array.isArray(row.quiz_history) ? row.quiz_history as unknown as ChatSession['quizHistory'] : [],
    createdAt: row.created_at ? Date.parse(row.created_at) : 0,
    updatedAt: row.updated_at ? Date.parse(row.updated_at) : 0,
  }));
}

export function useChatPersistence() {
  const { user, isUserLoading } = useUser();
  const userId = user?.id;
  const email = user?.email ?? null;
  const { toast } = useToast();
  const scopeRef = useRef<ChatScope | null>(null);
  const refreshRef = useRef<(() => void) | null>(null);
  const [view, setView] = useState<{
    userId: string;
    sessions: ChatSession[];
    activeSessionId: string | null;
    isLoading: boolean;
    isSyncing: boolean;
    hasSaveError: boolean;
    hasLoadError: boolean;
  }>();

  const publish = useCallback((scope: ChatScope) => {
    if (scopeRef.current !== scope) return;
    const queues = [...scope.queues.values()];
    setView({
      userId: scope.userId,
      sessions: scope.sessions,
      activeSessionId: scope.activeSessionId,
      isLoading: scope.isLoading,
      isSyncing: queues.some(queue => queue.inFlight || queue.timer),
      hasSaveError: queues.some(queue => queue.failed),
      hasLoadError: scope.hasLoadError,
    });
  }, []);

  const drain = useCallback(function drain(scope: ChatScope, queue: SessionQueue) {
    if (queue.inFlight || queue.timer || queue.failed || queue.deleting || queue.deleted || !queue.pending) return;
    const snapshot = queue.pending;
    const creating = Boolean(queue.isNew);
    queue.pending = undefined;
    queue.inFlight = Promise.resolve().then(async () => {
      if (queue.deleting || queue.deleted) {
        queue.pending ??= snapshot;
        return;
      }
      await saveChatSession(scope.client, scope.userId, snapshot, creating);
      queue.isNew = false;
      queue.revision = ++scope.revision;
      if (creating && !queue.deleting) {
        void import('@/app/actions').then(({ logAdminActivityAction }) => logAdminActivityAction({
          type: 'CHAT_CREATED', targetId: snapshot.id, targetType: 'chat',
          details: 'Chat session started: ' + snapshot.title,
          performedBy: scope.userId, performedByEmail: scope.email || 'anonymous',
          metadata: { mapId: snapshot.mapId, mapTitle: snapshot.mapTitle },
        })).catch(error => console.error('Failed to log chat creation activity:', error));
      }
    }).catch(error => {
      console.error('Error saving chat session:', error);
      queue.pending ??= snapshot;
      if (!queue.deleting) {
        queue.failed = true;
        if (scopeRef.current === scope) {
          toast({ variant: 'destructive', title: 'Chat changes couldn’t be saved' });
        }
      }
    }).finally(() => {
      queue.inFlight = undefined;
      drain(scope, queue);
      publish(scope);
    });
    publish(scope);
  }, [publish, toast]);

  useEffect(() => {
    if (!userId || isUserLoading) return;
    const scope: ChatScope = {
      userId, email, client: getSupabaseClient(), sessions: [], activeSessionId: null,
      queues: new Map(), revision: 0, isLoading: true, hasLoadError: false,
    };
    scopeRef.current = scope;
    let latestRequest = 0;
    const refresh = async () => {
      if (scopeRef.current !== scope) return;
      const request = ++latestRequest;
      const revision = scope.revision;
      try {
        const rows = await getChatSessions(scope.client, userId);
        if (scopeRef.current !== scope || request !== latestRequest) return;
        // A response can predate a local edit, save acknowledgment, or deletion.
        const remote = new Map(mapRows(rows).map(session => [session.id, session]));
        for (const session of scope.sessions) {
          const queue = scope.queues.get(session.id);
          if (queue && (queue.pending || queue.inFlight || queue.deleting || queue.revision > revision)) {
            remote.set(session.id, session);
          }
        }
        for (const [id, queue] of scope.queues) {
          if (queue.deleted) remote.delete(id);
        }
        scope.sessions = [...remote.values()];
        if (scope.activeSessionId && !remote.has(scope.activeSessionId)) {
          scope.activeSessionId = scope.sessions[0]?.id ?? null;
        }
        scope.hasLoadError = false;
      } catch (error) {
        if (scopeRef.current !== scope || request !== latestRequest) return;
        console.error('Could not load chat sessions:', error);
        scope.hasLoadError = true;
      } finally {
        if (scopeRef.current === scope && request === latestRequest) {
          scope.isLoading = false;
          publish(scope);
        }
      }
    };
    refreshRef.current = () => { void refresh(); };
    void refresh();

    const channel = scope.client
      .channel('chat-sessions-' + userId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_sessions', filter: 'user_id=eq.' + userId }, refresh)
      .subscribe();

    return () => {
      scopeRef.current = null;
      refreshRef.current = null;
      void scope.client.removeChannel(channel);
      // Release the debounce on navigation so edits already queued can finish.
      for (const queue of scope.queues.values()) {
        clearTimeout(queue.timer);
        queue.timer = undefined;
        drain(scope, queue);
      }
    };
  }, [userId, email, isUserLoading, publish, drain]);

  const setActiveSessionId = useCallback((id: string | null) => {
    const scope = scopeRef.current;
    if (!scope || scope.activeSessionId === id) return;
    if (id && !scope.sessions.some(session => session.id === id)) return;
    scope.activeSessionId = id;
    publish(scope);
  }, [publish]);

  const createSession = useCallback(async (topic: string, mapId: string | null = null, mapTitle = 'General') => {
    const scope = scopeRef.current;
    if (!scope) return null;
    const now = Date.now();
    const id = 'session-' + crypto.randomUUID();
    const session: ChatSession = { id, mapId, mapTitle, title: topic, messages: [], weakTags: [], quizHistory: [], createdAt: now, updatedAt: now };
    scope.sessions = [session, ...scope.sessions];
    scope.activeSessionId = id;
    const queue = queueFor(scope, id);
    queue.isNew = true;
    queue.pending = session;
    queue.revision = ++scope.revision;
    drain(scope, queue);
    return id;
  }, [drain]);

  const updateSession = useCallback((sessionId: string, updates: Partial<ChatSession> | ((session: ChatSession) => Partial<ChatSession> | null)) => {
    const scope = scopeRef.current;
    const session = scope?.sessions.find(item => item.id === sessionId);
    if (!scope || !session) return;
    const queue = queueFor(scope, sessionId);
    if (queue.deleting || queue.deleted) return;

    const changes = typeof updates === 'function' ? updates(session) : updates;
    if (!changes) return;
    const updated = { ...session, ...changes, id: sessionId, updatedAt: Date.now() };
    scope.sessions = scope.sessions.map(item => item.id === sessionId ? updated : item);
    queue.pending = updated;
    queue.revision = ++scope.revision;
    queue.failed = false;
    clearTimeout(queue.timer);
    queue.timer = setTimeout(() => {
      queue.timer = undefined;
      drain(scope, queue);
    }, 1000);
    publish(scope);
  }, [drain, publish]);

  const retryFailedSaves = useCallback(() => {
    const scope = scopeRef.current;
    if (!scope) return;
    for (const queue of scope.queues.values()) {
      if (!queue.failed || queue.deleting || queue.deleted) continue;
      queue.failed = false;
      drain(scope, queue);
    }
  }, [drain]);

  const retryLoad = useCallback(() => refreshRef.current?.(), []);

  const deleteSession = useCallback(async (sessionId: string) => {
    const scope = scopeRef.current;
    if (!scope) return;
    const queue = queueFor(scope, sessionId);
    if (queue.deleting || queue.deleted) return;

    queue.deleting = true;
    queue.revision = ++scope.revision;
    clearTimeout(queue.timer);
    queue.timer = undefined;
    publish(scope);
    try {
      // Complete an already-sent write before deleting its row. New writes are blocked.
      await queue.inFlight;
      await deleteChatSession(scope.client, scope.userId, sessionId);
      queue.deleted = true;
      queue.pending = undefined;
      queue.failed = false;
      scope.sessions = scope.sessions.filter(session => session.id !== sessionId);
      if (scope.activeSessionId === sessionId) scope.activeSessionId = scope.sessions[0]?.id ?? null;
    } catch (error) {
      console.error('Error deleting chat session:', error);
      queue.failed = Boolean(queue.pending);
      if (scopeRef.current === scope) {
        toast({ variant: 'destructive', title: 'Could not delete chat', description: 'Try deleting it again from Chat History.' });
      }
    } finally {
      queue.deleting = false;
      queue.revision = ++scope.revision;
      publish(scope);
    }
  }, [publish, toast]);

  const current = view?.userId === userId ? view : undefined;
  return {
    sessions: current?.sessions ?? emptySessions,
    activeSessionId: current?.activeSessionId ?? null,
    setActiveSessionId, createSession, updateSession, deleteSession,
    isLoading: isUserLoading || Boolean(userId && (current?.isLoading ?? true)),
    isSyncing: current?.isSyncing ?? false,
    hasSaveError: current?.hasSaveError ?? false,
    hasLoadError: current?.hasLoadError ?? false,
    retryFailedSaves, retryLoad,
  };
}
