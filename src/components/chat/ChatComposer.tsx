'use client';

import React from 'react';
import Image from 'next/image';
import { AnimatePresence, motion } from 'framer-motion';
import {
  FileDigit,
  FileText,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  Send,
  X
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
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
  attachments: Attachment[];
  removeAttachment: (index: number) => void;
  isProcessingFiles: boolean;
  isScrapingUrl: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  handleFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleSend: () => void;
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
  attachments,
  removeAttachment,
  isProcessingFiles,
  isScrapingUrl,
  fileInputRef,
  handleFileSelect,
  handleSend,
  provider,
  onUpdateProvider,
  sourceFileType,
  hasMindMapData,
  usePdfContext,
  setUsePdfContext
}: ChatComposerProps) {
  return (
    <div className="p-4 border-t border-white/5 bg-zinc-950/80 backdrop-blur-xl">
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
                  className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-all hover:scale-110 shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          handleSend();
        }}
        className="flex items-end gap-2"
      >
        <div className="relative flex-grow group">
          <div className="relative rounded-2xl bg-zinc-900/60 backdrop-blur-3xl shadow-2xl overflow-hidden transition-all duration-300">
            <div className="absolute top-0 inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-primary/40 to-transparent" />

            <div className="relative">
              {/* Provider Selector on the Left */}
              <div className="absolute left-2.5 top-1/2 -translate-y-1/2 z-10 flex items-center">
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
                            'h-7 px-2 rounded-lg text-xs font-bold gap-1.5 transition-all border border-white/5 shadow-none select-none',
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
                  <DropdownMenuContent align="start" className="w-40 z-[110]">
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
                className="hidden"
                accept=".pdf,.txt,image/*"
              />
              <textarea
                autoFocus
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  e.target.style.height = '48px';
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    if (!isLoading && (input.trim() !== '' || attachments.length > 0)) {
                      handleSend();
                      e.currentTarget.style.height = '48px';
                    }
                  }
                }}
                placeholder="Ask a question..."
                disabled={isLoading}
                rows={1}
                className="flex w-full resize-none bg-transparent border border-white/10 focus:border-primary/50 min-h-[48px] max-h-[120px] rounded-2xl pl-16 pr-[140px] py-3 text-sm transition-all placeholder:text-zinc-600 focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 overflow-y-auto block disabled:cursor-not-allowed disabled:opacity-50"
                style={{ lineHeight: '1.5' }}
              />
              <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                {/* Source File Toggle inside Input Bar */}
                {(sourceFileType === 'pdf' || sourceFileType === 'image') && hasMindMapData && (
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          onClick={() => setUsePdfContext(!usePdfContext)}
                          variant="ghost"
                          size="sm"
                          className={cn(
                            'h-8 px-2.5 rounded-full transition-all text-xs font-bold gap-1.5 shadow-none mr-1 font-sans',
                            usePdfContext
                              ? 'bg-zinc-500/20 text-zinc-200 hover:bg-zinc-500/30'
                              : 'text-muted-foreground hover:text-foreground hover:bg-white/10'
                          )}
                        >
                          {sourceFileType === 'pdf' ? (
                            <FileDigit className="w-4 h-4" />
                          ) : (
                            <ImageIcon className="w-4 h-4" />
                          )}
                          <span className="hidden sm:inline">
                            {usePdfContext ? 'Aware' : 'Standard'}
                          </span>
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
                        className={cn(
                          'h-8 w-8 rounded-full transition-all text-muted-foreground hover:text-foreground hover:bg-white/10 shadow-none',
                          isProcessingFiles && 'animate-pulse'
                        )}
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isLoading || isProcessingFiles}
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
        <Button
          type="submit"
          disabled={isLoading || (input.trim() === '' && attachments.length === 0)}
          className="h-11 w-11 rounded-2xl shadow-lg transition-all hover:scale-105 active:scale-95 bg-primary text-white flex-shrink-0"
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
        </Button>
      </form>
    </div>
  );
}
