'use client';

import React from 'react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Button } from '@/components/ui/button';
import { AnimatePresence, motion } from 'framer-motion';
import { Pin, Copy, Send, Loader2 } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { MarkdownRenderer } from './markdown-renderer';
import { EntityAction } from './entity-action-menu';
import { PinnedMessage } from '@/types/chat';
import { Quiz } from '@/ai/schemas/quiz-schema';

export interface PinChatViewProps {
  activeChatPin: PinnedMessage;
  pinChatMessages: { role: 'user' | 'ai'; content: string }[];
  isPinChatLoading: boolean;
  pinChatInput: string;
  setPinChatInput: (val: string) => void;
  onSendPinChat: () => void;
  pinChatTopRef: React.RefObject<HTMLDivElement | null>;
  pinChatEndRef: React.RefObject<HTMLDivElement | null>;
  onTopicClick?: (topic: string) => void;
  onEntityAction?: (action: EntityAction, topic: string) => void;
  onQuizSubmit?: (quiz: Quiz, answers: Record<string, string>) => void;
}

export function PinChatView({
  activeChatPin: _activeChatPin,
  pinChatMessages,
  isPinChatLoading,
  pinChatInput,
  setPinChatInput,
  onSendPinChat,
  pinChatTopRef,
  pinChatEndRef,
  onTopicClick,
  onEntityAction,
  onQuizSubmit
}: PinChatViewProps) {
  const { toast } = useToast();

  return (
    <>
      <ScrollArea className="flex-grow px-4">
        <div className="flex flex-col gap-4 py-4">
          <div ref={pinChatTopRef as any} />
          {/* Pinned origin label */}
          <div className="flex items-center gap-2 px-1">
            <Pin className="h-3 w-3 text-amber-400 fill-amber-400 shrink-0" />
            <span className="text-[10px] font-black uppercase tracking-widest text-amber-400">
              Pinned Conversation
            </span>
            <div className="flex-1 h-[1px] bg-amber-500/20" />
          </div>

          {/* All messages (pinned Q&A + follow-ups) */}
          <div className="flex flex-col gap-6">
            <AnimatePresence initial={false} mode="popLayout">
              {pinChatMessages.map((msg, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 10, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.3, ease: 'easeOut' }}
                  className="flex flex-col gap-3"
                >
                  <div
                    className={cn(
                      'flex items-start',
                      msg.role === 'user' ? 'justify-end' : 'justify-start'
                    )}
                  >
                    <div
                      className={cn(
                        'rounded-3xl max-w-[92%] min-w-0 transition-all duration-300 break-words overflow-wrap-anywhere',
                        msg.role === 'user'
                          ? 'bg-primary text-primary-foreground rounded-br-none'
                          : 'bg-secondary/40 backdrop-blur-sm border border-white/5 rounded-bl-none'
                      )}
                    >
                      <div className="p-4">
                        {msg.role === 'ai' ? (
                          <div className="markdown-container min-w-0 w-full">
                            <MarkdownRenderer
                              content={msg.content}
                              onEntityClick={onTopicClick}
                              onEntityAction={onEntityAction}
                              onQuizSubmit={onQuizSubmit}
                            />
                          </div>
                        ) : (
                          <p className="text-sm leading-relaxed">{msg.content}</p>
                        )}
                      </div>
                      {msg.role === 'ai' && (
                        <div className="flex items-center gap-1 px-3 pb-2 pt-0">
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-6 w-6 text-muted-foreground hover:text-primary"
                                  onClick={() => {
                                    navigator.clipboard.writeText(msg.content);
                                    toast({ title: 'Copied!', description: 'Response copied to clipboard.' });
                                  }}
                                >
                                  <Copy className="h-3 w-3" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Copy</TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        </div>
                      )}
                    </div>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>

            {isPinChatLoading && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                <span>Thinking...</span>
              </div>
            )}
            <div ref={pinChatEndRef as any} />
          </div>
        </div>
      </ScrollArea>

      {/* Pin Chat Input Bar */}
      <div className="p-4 border-t border-white/5 bg-zinc-950/80 backdrop-blur-xl">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSendPinChat();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={pinChatInput}
            onChange={(e) => setPinChatInput(e.target.value)}
            placeholder="Ask a follow-up about this pin..."
            disabled={isPinChatLoading}
            className="flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-primary/50"
          />
          <Button
            type="submit"
            disabled={isPinChatLoading || !pinChatInput.trim()}
            size="icon"
            aria-label="Send message"
            className="h-10 w-10 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 shrink-0"
          >
            {isPinChatLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </Button>
        </form>
      </div>
    </>
  );
}
