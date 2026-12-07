'use client';

import { useState, useRef, useEffect } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Pin, Bot, User, Send, Loader2, Brain } from 'lucide-react';
import { cn, formatText } from '@/lib/utils';
import { PinnedMessage } from '@/types/chat';
import { chatAction } from '@/app/actions';
import { MindMapData } from '@/types/mind-map';
import { CreateMindmapDialog } from './CreateMindmapDialog';
import { useAIConfig } from '@/contexts/ai-config-context';
import { resolveActiveProviderApiKey } from '@/lib/ai-provider-helpers';
import { useUser } from '@/lib/auth-context';
import { motion, AnimatePresence } from 'framer-motion';

interface EphemeralMessage {
  role: 'user' | 'ai';
  content: string;
}

interface PinnedMessageChatDialogProps {
  pin: PinnedMessage | null;
  onClose: () => void;
  currentMap?: MindMapData | null;
  onMindMapGenerated?: (mapData: MindMapData) => void;
}

export function PinnedMessageChatDialog({ pin, onClose, onMindMapGenerated }: PinnedMessageChatDialogProps) {
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<EphemeralMessage[]>([]);
  const [prevPinId, setPrevPinId] = useState(pin?.id);
  const [isLoading, setIsLoading] = useState(false);
  const [createMindmapOpen, setCreateMindmapOpen] = useState(false);
  const [createMindmapContent, setCreateMindmapContent] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const { config } = useAIConfig();
  const { user } = useUser();

  if (pin?.id !== prevPinId) {
    setPrevPinId(pin?.id);
    setMessages([]);
    setInput('');
  }

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const handleSend = async (messageToSend?: string) => {
    const content = (messageToSend || input).trim();
    if (!content || isLoading || !pin) return;

    setInput('');
    const userMsg: EphemeralMessage = { role: 'user', content };
    setMessages(prev => [...prev, userMsg]);
    setIsLoading(true);

    // Build history from ephemeral messages + pinned context
    const history: { role: 'user' | 'assistant'; content: string }[] = [];

    // Inject pinned context as the first exchange
    if (pin.question) {
      history.push({ role: 'user', content: pin.question.content });
    }
    if (pin.response) {
      history.push({ role: 'assistant', content: pin.response.content });
    } else if (pin.soloMessage) {
      history.push({ role: 'assistant', content: pin.soloMessage.content });
    }

    // Add ephemeral conversation so far
    messages.forEach(m => {
      history.push({ role: m.role === 'ai' ? 'assistant' : 'user', content: m.content });
    });

    const providerOptions = {
      provider: config.provider,
      apiKey: resolveActiveProviderApiKey(config),
      model: config.textModel || config.pollinationsModel,
      userId: user?.id,
    };

    const { response, error } = await chatAction(
      {
        question: content,
        topic: pin.question?.content?.substring(0, 100) || 'Pinned Message',
        history,
        persona: 'Teacher',
      },
      providerOptions
    );

    setIsLoading(false);

    const aiContent = error ? (() => {
      const lower = error.toLowerCase();
      const isAuthError =
        lower.includes('unauthorized') ||
        lower.includes('401') ||
        lower.includes('authentication failed') ||
        lower.includes('authentication required') ||
        lower.includes('invalid or expired') ||
        lower.includes('authorization header') ||
        lower.includes('api key required') ||
        lower.includes('api key');

      if (isAuthError) {
        return `**🔒 Session Expired** — Your login session has expired or you need to re-authenticate.\n\nPlease **sign out and sign back in** to continue using the AI assistant.\n\n> Details: ${error}`;
      }
      return `Sorry, I encountered an error: ${error}`;
    })() : response?.answer || 'No response received.';

    setMessages(prev => [...prev, { role: 'ai', content: aiContent }]);
  };

  if (!pin) return null;

  const pinnedQuestion = pin.question?.content;
  const pinnedResponse = pin.response?.content || pin.soloMessage?.content;

  return (
    <Dialog open={!!pin} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col rounded-3xl p-0 shadow-2xl">
        <DialogHeader className="px-6 py-4 border-b border-white/10 shrink-0">
          <DialogDescription className="sr-only">
            Chat about the pinned message: {pinnedQuestion}
          </DialogDescription>
          <DialogTitle className="flex items-center gap-3 text-base font-bold font-orbitron">
            <div className="w-8 h-8 rounded-lg bg-amber-500/20 flex items-center justify-center">
              <Pin className="h-4 w-4 text-amber-400 fill-amber-400" />
            </div>
            <span className="text-white truncate">
              {pinnedQuestion?.substring(0, 60)}{(pinnedQuestion?.length || 0) > 60 ? '...' : ''}
            </span>
          </DialogTitle>
        </DialogHeader>

        <ScrollArea className="flex-1 px-6 py-4">
          <div className="flex flex-col gap-4">
            {/* Pinned context bubble */}
            <div className="bg-amber-500/5 border border-amber-500/20 rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2 mb-1">
                <Pin className="h-3 w-3 text-amber-400 fill-amber-400" />
                <span className="text-[10px] font-black uppercase tracking-widest text-amber-400">Pinned Context</span>
              </div>
              {pinnedQuestion && (
                <div className="flex items-start gap-2">
                  <div className="w-5 h-5 rounded-md bg-blue-500/20 flex items-center justify-center shrink-0 mt-0.5">
                    <User className="h-3 w-3 text-blue-400" />
                  </div>
                  <p className="text-xs text-zinc-300 leading-relaxed">{pinnedQuestion}</p>
                </div>
              )}
              {pinnedResponse && (
                <div className="flex items-start gap-2">
                  <div className="w-5 h-5 rounded-md bg-primary/20 flex items-center justify-center shrink-0 mt-0.5">
                    <Bot className="h-3 w-3 text-primary" />
                  </div>
                  <p className="text-xs text-zinc-400 leading-relaxed line-clamp-3">{pinnedResponse}</p>
                </div>
              )}
              <button
                onClick={() => {
                  const content = pinnedResponse || pinnedQuestion || '';
                  setCreateMindmapContent(content);
                  setCreateMindmapOpen(true);
                }}
                className="flex items-center gap-2 w-full mt-3 p-2 rounded-lg bg-primary/10 border border-primary/20 hover:bg-primary/20 transition-colors"
              >
                <Brain className="h-4 w-4 text-primary" />
                <span className="text-xs font-medium text-primary">Create Mind Map</span>
              </button>
            </div>

            {/* Ephemeral messages */}
            <AnimatePresence initial={false}>
              {messages.map((msg, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  className={cn('flex items-start gap-3', msg.role === 'user' ? 'justify-end' : 'justify-start')}
                >
                  {msg.role === 'ai' && (
                    <Avatar className="h-7 w-7 border shrink-0">
                      <AvatarFallback className="bg-primary text-primary-foreground">
                        <Bot className="h-4 w-4" />
                      </AvatarFallback>
                    </Avatar>
                  )}
                  <div
                    className={cn(
                      'rounded-2xl px-4 py-3 max-w-[80%] text-sm leading-relaxed',
                      msg.role === 'user'
                        ? 'bg-primary text-primary-foreground rounded-br-none'
                        : 'bg-secondary/40 border border-white/5 rounded-bl-none'
                    )}
                  >
                    {msg.role === 'ai' ? (
                      <span dangerouslySetInnerHTML={{ __html: formatText(msg.content) }} />
                    ) : (
                      msg.content
                    )}
                  </div>
                  {msg.role === 'user' && (
                    <Avatar className="h-7 w-7 border shrink-0">
                      <AvatarFallback className="bg-secondary">
                        <User className="h-4 w-4 text-muted-foreground" />
                      </AvatarFallback>
                    </Avatar>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>

            {isLoading && (
              <div className="flex items-start gap-3">
                <Avatar className="h-7 w-7 border shrink-0">
                  <AvatarFallback className="bg-primary text-primary-foreground">
                    <Bot className="h-4 w-4" />
                  </AvatarFallback>
                </Avatar>
                <div className="bg-secondary/40 border border-white/5 rounded-2xl rounded-bl-none px-4 py-3">
                  <div className="flex items-center gap-1">
                    <span className="w-1.5 h-1.5 bg-primary/60 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-1.5 h-1.5 bg-primary/60 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="w-1.5 h-1.5 bg-primary/60 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                  </div>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </ScrollArea>

        <div className="px-6 pb-5 pt-3 border-t border-white/10 shrink-0">
          <form
            onSubmit={(e) => { e.preventDefault(); handleSend(); }}
            className="flex items-center gap-2"
          >
            <textarea
              autoFocus
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = '48px';
                e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px';
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (!isLoading && input.trim() !== '') {
                    handleSend();
                    e.currentTarget.style.height = '48px';
                  }
                }
              }}
              placeholder="Ask a follow-up question..."
              disabled={isLoading}
              rows={1}
              className="flex w-full resize-none bg-white/5 border border-white/10 focus:border-primary/50 min-h-[48px] max-h-[120px] rounded-2xl px-3 py-3 text-sm transition-all focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 overflow-y-auto block disabled:cursor-not-allowed disabled:opacity-50"
              style={{ lineHeight: '1.5' }}
            />
            <Button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="h-10 w-10 rounded-2xl bg-primary text-white flex-shrink-0"
            >
              {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </form>
        </div>
      </DialogContent>

      <CreateMindmapDialog
        open={createMindmapOpen}
        onOpenChange={setCreateMindmapOpen}
        content={createMindmapContent}
        onMindmapCreated={(mapData) => {
          if (onMindMapGenerated) {
            onMindMapGenerated(mapData);
          }
        }}
      />
    </Dialog>
  );
}
