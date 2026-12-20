'use client';

import React from 'react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Button } from '@/components/ui/button';
import { MessageSquare, Trash2 } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { ChatSession, toDate } from '@/types/chat';

export interface ChatHistoryViewProps {
  sessions: ChatSession[];
  onSelectSession: (id: string) => void;
  onDeleteSession: (e: React.MouseEvent, id: string) => void;
}

export function ChatHistoryView({
  sessions,
  onSelectSession,
  onDeleteSession
}: ChatHistoryViewProps) {
  const filteredSessions = sessions.filter(session => session.messages.length > 0);

  return (
    <ScrollArea className="flex-grow p-4">
      <div className="flex flex-col gap-3">
        {filteredSessions.length > 0 ? (
          filteredSessions.map((session) => (
            <div
              key={session.id}
              className="relative group rounded-lg bg-white/5 border border-white/10 backdrop-blur-lg hover:border-purple-400/30 hover:shadow-[0_0_20px_rgba(168,85,247,0.2)] transition-all duration-300"
            >
              <button
                type="button"
                onClick={() => onSelectSession(session.id)}
                className="w-full p-4 pr-11 text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <div className="flex items-start gap-3">
                  <MessageSquare className="h-5 w-5 text-purple-400 mt-0.5 flex-shrink-0" aria-hidden="true" />
                  <div className="flex-grow overflow-hidden">
                    <p className="font-semibold text-white truncate">
                      {session.title || 'Untitled Session'}
                    </p>
                    <p className="truncate text-xs text-muted-foreground mt-1">
                      {session.mapId ? (session.mapTitle || 'Map chat') : 'General chat'}
                      {' · '}
                      {session.createdAt
                        ? formatDistanceToNow(toDate(session.createdAt), { addSuffix: true })
                        : 'Just now'}
                    </p>
                  </div>
                </div>
              </button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Delete ${session.title || 'Untitled Session'}`}
                className="absolute top-2 right-2 h-7 w-7 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                onClick={(e) => onDeleteSession(e, session.id)}
              >
                <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
              </Button>
            </div>
          ))
        ) : (
          <div className="text-center text-muted-foreground p-8">
            <p>No chat history yet.</p>
          </div>
        )}
      </div>
    </ScrollArea>
  );
}
