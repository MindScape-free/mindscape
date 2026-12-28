'use client';

import React from 'react';
import Image from 'next/image';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  FileDigit,
  FileText,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  Send,
  Square,
  X
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { CHAT_ANSWER_LENGTHS, CHAT_ANSWER_LENGTH_OPTIONS, type ChatAnswerLength } from '@/lib/chat-answer-length';
import type { AIProvider } from '@/ai/client-dispatcher';
import { AI_PROVIDER_META, AI_PROVIDER_ORDER, getProviderMeta } from '@/lib/ai-provider-helpers';

export interface Attachment {
  type: 'text' | 'pdf' | 'image';
  name: string;
  content: string;
}

export interface ChatComposerProps {
  input: string;
  setInput: (val: string) => void;
  isLoading: boolean;
  isBlocked?: boolean;
  isStreaming?: boolean;
  onStop?: () => void;
  attachments: Attachment[];
  removeAttachment: (index: number) => void;
  isProcessingFiles: boolean;
  isScrapingUrl: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  handleFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleSend: () => void;
  answerLength: ChatAnswerLength;
  onAnswerLengthChange: (length: ChatAnswerLength) => void;
  provider: AIProvider;
  onUpdateProvider: (cfg: { provider: AIProvider }) => void;
  sourceFileType?: 'text' | 'pdf' | 'image' | null;
  hasMindMapData: boolean;
  usePdfContext: boolean;
  setUsePdfContext: (val: boolean) => void;
}

export function ChatComposer({
  input,
  setInput,
  isLoading,
  isBlocked = false,
  isStreaming = false,
  onStop,
  attachments,
  removeAttachment,
  isProcessingFiles,
  isScrapingUrl,
  fileInputRef,
  handleFileSelect,
  handleSend,
  answerLength,
  onAnswerLengthChange,
  provider,
  onUpdateProvider,
  sourceFileType,
  hasMindMapData,
  usePdfContext,
  setUsePdfContext
}: ChatComposerProps) {
  const currentLength = CHAT_ANSWER_LENGTH_OPTIONS[answerLength];
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const resetTextareaHeight = React.useCallback(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = '44px';
    }
  }, []);

  React.useEffect(() => {
    if (!input) {
      resetTextareaHeight();
    }
  }, [input, resetTextareaHeight]);

  const isBusy = isLoading || isStreaming || isBlocked;
  const canSend = !isBusy && !isProcessingFiles && !isScrapingUrl && (input.trim() !== '' || attachments.length > 0);
  return (
    <div className="shrink-0 px-2.5 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:p-3 border-t border-white/[0.08] bg-popover">
      {isProcessingFiles && <p role="status" className="mb-2 text-xs text-muted-foreground">Preparing attachments…</p>}
      {/* File Attachments & Scraping Chips */}
      {(attachments.length > 0 || isScrapingUrl) && (
        <div className="flex flex-wrap gap-2 mb-3">
          <AnimatePresence>
            {attachments.map((file, idx) => (
              <motion.div
                key={idx}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                className="relative group flex items-center gap-2 p-1.5 pr-3 bg-white/5 border border-white/10 rounded-xl"
              >
                <div className="w-7 h-7 rounded-lg bg-zinc-500/20 flex items-center justify-center text-zinc-400 shadow-inner overflow-hidden">
                  {file.type === 'image' && file.content ? (
                    <Image
                      src={file.content}
                      alt={file.name}
                      width={28}
                      height={28}
                      unoptimized
                      className="w-full h-full object-cover"
                    />
                  ) : file.type === 'image' ? (
                    <ImageIcon className="w-3.5 h-3.5" />
                  ) : file.type === 'pdf' ? (
                    <FileDigit className="w-3.5 h-3.5" />
                  ) : (
                    <FileText className="w-3.5 h-3.5" />
                  )}
                </div>
                <span className="text-[10px] font-bold text-zinc-300 max-w-[80px] truncate leading-none">
                  {file.name}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => removeAttachment(idx)}
                  className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center opacity-100 sm:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-all hover:scale-110 shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="w-3 h-3" />
                </button>
              </motion.div>
            ))}

            {isScrapingUrl && (
              <motion.div
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                className="flex items-center gap-2 p-1.5 pr-3 bg-zinc-500/10 border border-zinc-500/20 rounded-xl animate-pulse shadow-inner"
              >
                <div className="w-7 h-7 rounded-lg bg-zinc-500/20 flex items-center justify-center text-zinc-400">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                </div>
                <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">
                  Scraping Link...
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!canSend) return;
          handleSend();
          resetTextareaHeight();
        }}
        className="flex items-end gap-1.5 sm:gap-2"
      >
        <div className="relative min-w-0 flex-1">
          <div className="relative rounded-2xl border border-white/[0.1] bg-zinc-900/70 backdrop-blur-md shadow-lg shadow-black/20 transition-colors focus-within:border-violet-400/50 focus-within:ring-2 focus-within:ring-violet-500/15">
            <div className="flex min-w-0 items-center gap-1.5 px-2">
              {/* Provider Selector on the Left */}
              <div className="flex shrink-0 items-center">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    {(() => {
                      const meta = getProviderMeta(provider);
                      return (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className={cn(
                            'h-8 px-2.5 rounded-lg text-xs font-semibold gap-1.5 transition-colors border border-white/10 shadow-none select-none',
                            meta.badgeClass
                          )}
                          title={`Active Provider: ${meta.label}. Click to switch.`}
                        >
                          <div className={cn('w-1.5 h-1.5 rounded-full animate-pulse', meta.dotClass)} />
                          <span>{meta.shortCode}</span>
                        </Button>
                      );
                    })()}
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-40 z-[210]">
                    {AI_PROVIDER_ORDER.map((providerId) => {
                      const meta = AI_PROVIDER_META[providerId];
                      const isActive = provider === providerId;
                      return (
                        <DropdownMenuItem
                          key={providerId}
                          onClick={() => onUpdateProvider({ provider: providerId })}
                          className={cn(
                            'text-xs font-bold font-orbitron uppercase tracking-wider gap-2 px-3 py-2 cursor-pointer',
                            isActive ? meta.menuActiveClass : 'text-zinc-400'
                          )}
                        >
                          <div className={cn('w-1.5 h-1.5 rounded-full', meta.dotClass)} />
                          {meta.label}
                        </DropdownMenuItem>
                      );
                    })}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              <input
                type="file"
                ref={fileInputRef as any}
                onChange={handleFileSelect}
                multiple
                aria-label="Attach files"
                className="hidden"
                accept=".pdf,.txt,image/*"
              />
              <textarea
                ref={textareaRef}
                id="chat-input"
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  e.target.style.height = '44px';
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    if (canSend) {
                      handleSend();
                      resetTextareaHeight();
                    }
                  }
                }}
                placeholder="Ask a question..."
                disabled={isBusy}
                rows={1}
                aria-label="Ask a question"
                className="block min-w-0 flex-1 resize-none overflow-y-auto bg-transparent min-h-[44px] max-h-[120px] px-1 py-2.5 text-base sm:text-sm text-zinc-100 placeholder:text-zinc-400/70 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                style={{ lineHeight: '1.5' }}
              />
              <div className="flex shrink-0 items-center gap-0.5">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="ghost" size="sm"
                      aria-label={'Answer length: ' + currentLength.label}
                      title={currentLength.description}
                      className="h-8 gap-0.5 whitespace-nowrap rounded-lg px-2 text-xs font-medium text-violet-200 hover:bg-violet-500/15 hover:text-violet-100">
                      {currentLength.label}
                      <ChevronDown aria-hidden="true" className="size-3 opacity-70" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent side="top" align="end" className="z-[210] w-52">
                    <DropdownMenuRadioGroup aria-label="Answer length" value={answerLength}>
                      {CHAT_ANSWER_LENGTHS.map(length => (
                        <DropdownMenuRadioItem key={length} value={length} onSelect={() => onAnswerLengthChange(length)} className="min-h-10 cursor-pointer">
                          <span className="flex flex-col">
                            <span className="text-sm font-medium">{CHAT_ANSWER_LENGTH_OPTIONS[length].label}</span>
                            <span className="text-xs text-muted-foreground">{CHAT_ANSWER_LENGTH_OPTIONS[length].description}</span>
                          </span>
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
                {/* Source File Toggle inside Input Bar */}
                {(sourceFileType === 'pdf' || sourceFileType === 'image') && hasMindMapData && (
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          aria-label={sourceFileType === 'pdf' ? 'Use PDF context' : 'Use image context'}
                          aria-pressed={usePdfContext}
                          onClick={() => setUsePdfContext(!usePdfContext)}
                          variant="ghost"
                          size="sm"
                          className={cn(
                            'h-8 w-8 rounded-lg p-0 shadow-none transition-colors',
                            usePdfContext
                              ? 'bg-violet-500/20 text-violet-200 hover:bg-violet-500/30'
                              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/10'
                          )}
                        >
                          {sourceFileType === 'pdf' ? (
                            <FileDigit className="w-4 h-4" />
                          ) : (
                            <ImageIcon className="w-4 h-4" />
                          )}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="top">
                        Toggle {sourceFileType === 'pdf' ? 'PDF' : 'Image'} Context
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                )}

                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Attach file"
                        className={cn(
                          'h-8 w-8 rounded-lg transition-colors text-zinc-400 hover:text-zinc-100 hover:bg-white/10 shadow-none',
                          isProcessingFiles && 'animate-pulse'
                        )}
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isBusy || isProcessingFiles}
                      >
                        {isProcessingFiles ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Paperclip className="h-4 w-4" />
                        )}
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top">Attach File</TooltipContent>
                  </Tooltip>
                </TooltipProvider>

              </div>
            </div>
          </div>
        </div>
        {isStreaming && onStop ? (
          <Button
            type="button"
            onClick={onStop}
            aria-label="Stop generating"
            className="h-11 w-11 rounded-2xl shadow-lg transition-all hover:scale-105 active:scale-95 bg-red-600/90 hover:bg-red-600 text-white flex-shrink-0"
          >
            <Square className="h-4 w-4 fill-current" />
          </Button>
        ) : (
          <Button
            type="submit"
            aria-label="Send message"
            disabled={!canSend}
            className="h-11 w-11 rounded-2xl shadow-lg transition-all hover:scale-105 active:scale-95 bg-primary text-white flex-shrink-0"
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </Button>
        )}
      </form>
    </div>
  );
}
