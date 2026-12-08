'use client';

import { useState } from 'react';
import { 
  Globe, 
  Video, 
  FileText, 
  Sparkles, 
  Paperclip, 
  Plus, 
  ArrowRight,
  Loader2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { detectInputType, SourceType } from '@/lib/detect-source-type';
import { useAIConfig } from '@/contexts/ai-config-context';
import { AI_PROVIDER_META, AI_PROVIDER_ORDER, getProviderMeta } from '@/lib/ai-provider-helpers';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  COMPOSER_CONTROL_CLASS,
  COMPOSER_CTA_CLASS,
  COMPOSER_FIELD_CLASS,
} from '@/components/mind-map/composer-styles';

interface MultiSourceInputProps {
  onAdd: (value: string) => void;
  onAttachFile: () => void;
  onGenerate: () => void;
  isGenerating: boolean;
  canGenerate: boolean;
  sourceCount: number;
}

export function MultiSourceInput({
  onAdd,
  onAttachFile,
  onGenerate,
  isGenerating,
  canGenerate,
}: MultiSourceInputProps) {
  const { config, updateConfig } = useAIConfig();
  const [value, setValue] = useState('');
  const detectedType: SourceType = !value.trim() ? 'text' : detectInputType(value);

  const handleAdd = () => {
    if (!value.trim()) return;
    onAdd(value);
    setValue('');
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    if (isGenerating) return;
    const pasted = event.clipboardData.getData('text/plain').trim();
    // Only auto-add pasted links; plain text pastes stay in the field for editing.
    if (!pasted || detectInputType(pasted) === 'text') return;
    event.preventDefault();
    onAdd(pasted);
  };

  const getIcon = () => {
    if (!value.trim()) return <Sparkles className="h-4 w-4 text-muted-foreground" aria-hidden="true" />;
    switch (detectedType) {
      case 'youtube': return <Video className="h-4 w-4 text-red-400" aria-hidden="true" />;
      case 'website': return <Globe className="h-4 w-4 text-blue-400" aria-hidden="true" />;
      default: return <FileText className="h-4 w-4 text-emerald-400" aria-hidden="true" />;
    }
  };

  const getPlaceholder = () => {
    if (!value.trim()) return "Paste a URL, YouTube link, or type a note...";
    if (detectedType === 'youtube') return "Add YouTube video...";
    if (detectedType === 'website') return "Add website link...";
    return "Add text note...";
  };

  return (
    <div>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2">
          {getIcon()}
        </span>
        <input
          aria-label="Add a URL, YouTube link, or note"
          placeholder={getPlaceholder()}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onPaste={handlePaste}
          className={cn(COMPOSER_FIELD_CLASS, 'pl-9 pr-20')}
          disabled={isGenerating}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleAdd();
          }}
        />
        {value.trim() !== '' && (
          <button
            type="button"
            onClick={handleAdd}
            disabled={isGenerating}
            aria-label="Add this source"
            title="Add this source"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-8 items-center gap-1 rounded-lg border border-primary/30 bg-primary/20 px-2.5 text-[11px] font-semibold text-violet-100 transition-colors hover:bg-primary/30 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add
          </button>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onAttachFile}
          disabled={isGenerating}
          title="Attach a PDF, image, or text file"
          className={COMPOSER_CONTROL_CLASS}
        >
          <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
          Add file
        </button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            {(() => {
              const meta = getProviderMeta(config.provider);
              return (
                <button
                  type="button"
                  className={COMPOSER_CONTROL_CLASS}
                  aria-label={`Active AI provider: ${meta.label}. Click to switch.`}
                  title={`Active provider: ${meta.label}. Click to switch.`}
                >
                  <span className={cn("h-1.5 w-1.5 rounded-full", meta.dotClass)} aria-hidden="true" />
                  {meta.label}
                </button>
              );
            })()}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-44 z-[110]">
            {AI_PROVIDER_ORDER.map((providerId) => {
              const meta = AI_PROVIDER_META[providerId];
              const isActive = config.provider === providerId;
              return (
                <DropdownMenuItem
                  key={providerId}
                  onClick={() => updateConfig({ provider: providerId })}
                  className={cn(
                    "text-xs font-medium gap-2 px-3 py-2.5 cursor-pointer",
                    isActive ? meta.menuActiveClass : "text-muted-foreground"
                  )}
                >
                  <div className={cn("h-1.5 w-1.5 rounded-full", meta.dotClass)} aria-hidden="true" />
                  {meta.label}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="ml-auto flex w-full items-center gap-1.5 sm:w-auto">
          <Button
            type="button"
            aria-label="Generate mind map"
            onClick={onGenerate}
            disabled={isGenerating || !canGenerate}
            className={cn(COMPOSER_CTA_CLASS, "flex-1 sm:flex-none")}
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Generating...</span>
              </>
            ) : (
              <>
                <span>Generate</span>
                <ArrowRight className="h-4 w-4 text-white" aria-hidden="true" />
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
